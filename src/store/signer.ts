import algosdk, { Transaction, type EncodedMultisig } from "algosdk";
import { ledgerPath, withLedger } from "@/scripts/ledger";
import { trackPending } from "@/scripts/trackPending";
import WalletConnect from "@walletconnect/client";
import UniversalProvider from "universal-provider-with-algorand";

// @walletconnect/client (v1) depends on its own @walletconnect/types@1.8.0,
// which isn't hoisted to (and is incompatible with) the top-level
// @walletconnect/types@2.x this project depends on for WalletConnect v2 - so
// its option/session types are derived structurally off WalletConnect's own
// constructor rather than imported by package name.
type WcV1ConnectorOptions = ConstructorParameters<typeof WalletConnect>[0];
type WcV1Session = NonNullable<WcV1ConnectorOptions["session"]>;
import type { ActionTree, MutationTree } from "vuex";
import type { RootState } from "./index";
import type { SignAllReturn } from "../scripts/signing/complexSigning";
import { hdSignTransactionBytes } from "../scripts/encoding/hdWallet";
import { falconSignTransaction } from "../scripts/encoding/falcon";
import { assertLiquidChallenge } from "../scripts/liquid/guards";
import { pickSigningEnv } from "../scripts/signingEnv";
import { toKeyBytes } from "../scripts/walletPersist";
import { assertSameWalletSession, currentWalletSession } from "../scripts/walletSession";
import {
  Arc60Error,
  computeArc60Digest,
  domainMatchesSessionOrigin,
  signArc60DigestWithHd,
  signArc60DigestWithSk,
  validateAuthenticatorDataDomain,
} from "../scripts/encoding/arc60";

const missingAccountMessage =
  "The from address is not in the list of accounts.";
const missingRekeyMessage =
  "The rekeyed signator address from is not in the list of accounts.";
const envErrorMessage =
  "Environment is not properly configured. Please switch to another network and select your network again.";

type PrivateAccount = RootState["wallet"]["privateAccounts"][number];

type SignedTxnInput = Uint8Array | Buffer | Record<string, unknown>;

interface SignTransactionPayload {
  from: string;
  signator?: string;
  tx: Transaction;
  /** Network verified by the wallet (Biatec Direct); wins over the transaction's own genesis ID. */
  env?: string;
}

interface ToSignPayload {
  tx: Record<string, unknown>;
}

interface ToSignArrayPayload {
  txs: unknown[];
  /**
   * Where `/signAll` offers to return to afterwards (see signAllReturnLabelKey). Always applied
   * - omitted means "nowhere" - so a previous flow's target can never show up for this one.
   */
  returnTo?: SignAllReturn;
  /**
   * Already signed counterparts (e.g. Deflex logic-sig transactions) of entries in `txs`; they
   * are marked as signed up front so `/signAll` only asks for the user's own signatures.
   */
  presigned?: Uint8Array[];
}

interface SetSignedPayload {
  signed: SignedTxnInput;
}

interface SignByPayload {
  from: string;
  tx: Transaction;
  /** Network the rekey chain is resolved on; defaults to the selected one (AW-2026-088). */
  env?: string;
}

interface MultisigPayload {
  msigTx: Uint8Array;
  signator: string;
  txn?: Transaction;
}

interface SignArc60DataPayload {
  from: string;
  data: Uint8Array;
  authenticatorData: Uint8Array;
  domain: string;
  /** The requesting WalletConnect session's real peer origin (session.peer.metadata.url), not DApp-supplied - see AW-2026-044. */
  sessionOrigin: string | undefined;
  /** Addresses approved for the WalletConnect session the request arrived on - see AW-2026-046. */
  approvedAccounts: string[];
  /**
   * Network (genesis ID / env id) whose rekey mappings apply, when the request names one that is
   * not necessarily the wallet's selected network (Biatec Direct). Defaults to the selected env.
   */
  env?: string;
}

export interface SignerState {
  signed: Record<string, Uint8Array>;
  toSign: Record<string, unknown> | undefined;
  toSignArray: unknown[];
  returnTo: string;
  returnToSignAll: string;
  /** App path `/signAll` returns to for `returnToSignAll` ("" = use the flow's default). */
  returnToSignAllPath: string;
  /** Ids of Ledger signature requests currently waiting for the user to confirm on the device. */
  ledgerPendingIds: number[];
  /** Bumped on logout so a request that outlives its session cannot raise the notice afterwards. */
  ledgerEpoch: number;
}

const toSignedBytes = (signed: SignedTxnInput): Uint8Array => {
  if (signed instanceof Uint8Array) {
    return signed;
  }
  return algosdk.encodeObj(signed as Record<string, unknown>);
};

const ensureEnv = (rootState: RootState): string => {
  if (!rootState.config.env) {
    throw new Error(envErrorMessage);
  }
  return rootState.config.env;
};

// Rekey mappings are per-network (an account can be rekeyed to a different
// signer on each chain), so which mapping applies must follow the network the
// transaction itself was built for, not whatever network happens to be
// selected in the UI right now. A tx keeps its embedded genesisID even after
// the user switches the app's active network, so resolving via
// rootState.config.env here would pick the wrong rekeyed signer (and produce
// a signature that's invalid for the network the tx actually targets) any
// time the two differ - e.g. a tx built while on the wrong network, or an
// externally supplied (WalletConnect/pasted) tx for a network other than the
// one currently selected. Falls back to the selected network only when the
// tx has no genesisID at all.
const resolveTxEnv = (
  rootState: RootState,
  tx: Transaction,
  verifiedEnv?: string,
): string => {
  const genesisId = (tx as unknown as { genesisID?: string })?.genesisID;
  const env = pickSigningEnv({
    verifiedEnv,
    txGenesisId: typeof genesisId === "string" ? genesisId : undefined,
    walletEnv: rootState.config.env,
  });
  if (!env) {
    throw new Error(envErrorMessage);
  }
  return env;
};

const ensureAccount = (
  rootState: RootState,
  address: string,
  missingMessage: string = missingAccountMessage,
): PrivateAccount => {
  const account = rootState.wallet.privateAccounts.find(
    (item) => item.addr === address,
  );
  if (!account) {
    throw new Error(missingMessage);
  }
  return account;
};

const resolveEnvRekey = (
  rootState: RootState,
  account: PrivateAccount,
  env: string,
  originalAddress: string,
): PrivateAccount => {
  const envRekey = account.data?.[env]?.rekeyedTo;
  if (typeof envRekey === "string" && envRekey !== originalAddress) {
    return ensureAccount(rootState, envRekey, missingRekeyMessage);
  }
  return account;
};

// Raw wire-format decode of a (possibly partially-signed) multisig
// transaction blob. algosdk.decodeObj() only returns `unknown` (it's a raw
// msgpack decode, not routed through any of algosdk's own Encoded*/Transaction
// classes), so this is the actual shape of what comes back: the multisig
// envelope (msig) is a real algosdk type, while `txn` stays in its raw
// wire-encoded field-name form (re-encoded/decoded into a proper
// algosdk.Transaction only where needed, via encodeObj + decodeUnsignedTransaction).
interface DecodedMultisigTxn {
  txn: Record<string, unknown>;
  msig: EncodedMultisig;
  sig?: Uint8Array;
}

const decodeMultisigTxn = (msigTx: Uint8Array) =>
  algosdk.decodeObj(msigTx) as DecodedMultisigTxn;

/** Put `sig` into the subsignature slot of `signator`; throws when it is not a signator. */
const attachMultisigSubsig = (
  signedTxn: DecodedMultisigTxn,
  signator: string,
  sig: Uint8Array | undefined,
) => {
  let found = false;
  signedTxn.msig.subsig.forEach((subsig, index: number) => {
    if (algosdk.encodeAddress(subsig.pk) === signator) {
      found = true;
      signedTxn.msig.subsig[index].s = sig;
    }
  });
  if (!found) {
    throw new Error(`Multisig key is missing for address ${signator}`);
  }
};

// Mirrors the historical `error?.response ? error.response : error?.message
// ?? String(error)` shape used by every signing action's catch block, but
// works from `unknown` (the type TS actually gives caught errors) instead of
// `any`. `response` is read off dynamically since it comes from arbitrary
// signing-transport errors (WalletConnect/Ledger/network) with no shared
// error type in this codebase.
const describeSignerError = (error: unknown): string => {
  if (error && typeof error === "object") {
    const withDetails = error as { response?: unknown; message?: unknown };
    if (withDetails.response !== undefined) {
      return typeof withDetails.response === "string"
        ? withDetails.response
        : JSON.stringify(withDetails.response);
    }
    if (typeof withDetails.message === "string") {
      return withDetails.message;
    }
  }
  return String(error);
};

// Seeded from the clock so ids stay unique across hot reloads of this module.
let ledgerRequestCounter = Date.now();

const state = (): SignerState => ({
  signed: {},
  toSign: undefined,
  toSignArray: [],
  returnTo: "",
  returnToSignAll: "",
  returnToSignAllPath: "",
  ledgerPendingIds: [],
  ledgerEpoch: 0,
});

const mutations: MutationTree<SignerState> = {
  ledgerPendingStart(currentState, id: number) {
    currentState.ledgerPendingIds.push(id);
  },
  // Ending by id (not a bare counter) keeps a stale request that outlives a
  // logout reset from clearing a newer request's notice.
  ledgerPendingEnd(currentState, id: number) {
    currentState.ledgerPendingIds = currentState.ledgerPendingIds.filter(
      (item) => item !== id,
    );
  },
  // Wallet logout/delete: never leave the notice up for a session that is gone.
  ledgerPendingReset(currentState) {
    currentState.ledgerPendingIds = [];
    currentState.ledgerEpoch += 1;
  },
  setSigned(currentState, signed: SignedTxnInput) {
    const bytes = toSignedBytes(signed);
    const tx = algosdk.decodeSignedTransaction(bytes);
    const txId = tx.txn.txID();
    currentState.signed[txId] = bytes;
  },
  // A dApp request that was rejected or answered must not leave its signatures behind, or an
  // identical request later shows up pre-approved ("Signed", Sign button gone) (AW-2026-104).
  forgetSigned(currentState, txIds: string[]) {
    for (const txId of txIds) {
      delete currentState.signed[txId];
    }
  },
  toSign(currentState, tx: Record<string, unknown>) {
    currentState.toSign = tx;
  },
  toSignArray(currentState, txs: unknown[]) {
    currentState.toSignArray = txs;
  },
  returnTo(currentState, returnTo: string) {
    currentState.returnTo = returnTo;
  },
  returnToSignAll(currentState, returnToSignAll: string) {
    currentState.returnToSignAll = returnToSignAll;
  },

  returnToSignAllPath(currentState, path: string) {
    currentState.returnToSignAllPath = path;
  },

  clearToSign(currentState) {
    currentState.toSign = undefined;
  },

  // Invoked on a confirmed network switch (see config/setEnv) so that a
  // signature produced while on one network can never linger and be mistaken
  // for "already signed" once the user has moved to another network.
  clearSignedCache(currentState) {
    currentState.returnToSignAll = "";
    currentState.returnToSignAllPath = "";
    currentState.signed = {};
    currentState.toSign = undefined;
    currentState.toSignArray = [];
  },
};

const actions: ActionTree<SignerState, RootState> = {
  async forgetSigned({ commit }, { txIds }: { txIds: string[] }) {
    commit("forgetSigned", txIds);
  },
  async clearToSign({ commit }) {
    commit("clearToSign");
  },
  async signTransaction(
    { dispatch, rootState },
    payload: SignTransactionPayload,
  ): Promise<undefined | Uint8Array<ArrayBufferLike>> {
    try {
      const env = resolveTxEnv(rootState, payload.tx, payload.env);
      const baseAccount = ensureAccount(rootState, payload.from);
      const signerAccount = resolveEnvRekey(
        rootState,
        baseAccount,
        env,
        payload.from,
      );
      if (signerAccount.type === "ledger") {
        return await dispatch("signByLedger", {
          from: signerAccount.addr,
          tx: payload.tx,
        });
      }
      if (signerAccount.type === "wc" && signerAccount.ver === "2") {
        return await dispatch("signByWC2", {
          from: signerAccount.addr,
          tx: payload.tx,
        });
      }
      if (signerAccount.type === "wc") {
        return await dispatch("signByWC1", {
          from: signerAccount.addr,
          tx: payload.tx,
        });
      }
      if (signerAccount.type === "hd") {
        return await dispatch("signByHd", {
          from: signerAccount.addr,
          tx: payload.tx,
        });
      }
      if (signerAccount.type === "falcon1024") {
        return await dispatch("signByFalcon", {
          from: signerAccount.addr,
          tx: payload.tx,
        });
      }
      if (signerAccount.params) {
        if (!payload.signator) {
          throw new Error("Missing signator for multisig transaction.");
        }
        const msigTx = algosdk.createMultisigTransaction(
          payload.tx,
          signerAccount.params,
        );
        return await dispatch("signMultisig", {
          msigTx,
          signator: payload.signator,
        });
      }
      if (signerAccount.sk) {
        return await dispatch("signBySk", {
          from: payload.from,
          tx: payload.tx,
          // The key must be the one resolved for the transaction's network above, not the one
          // the rekey chain of the selected network leads to (AW-2026-088).
          env,
        });
      }
    } catch (error: unknown) {
      console.error("error", error, dispatch);
      const msg = describeSignerError(error);
      dispatch("toast/openError", msg, {
        root: true,
      });
    }
    return undefined;
  },
  async toSign({ commit }, payload: ToSignPayload) {
    commit("toSign", payload.tx);
  },
  // The one entry point for handing a group to `/signAll`: it also (re)sets where the page
  // returns to and records the pre-signed parts, so no state of an earlier flow leaks in.
  async toSignArray({ commit }, payload: ToSignArrayPayload) {
    // Anything that can throw (an undecodable pre-signed blob) goes first, so a failed hand-off
    // leaves the queue and its return target as they were.
    for (const signed of payload.presigned ?? []) {
      commit("setSigned", signed);
    }
    commit("toSignArray", payload.txs);
    commit("returnToSignAll", payload.returnTo?.key ?? "");
    commit("returnToSignAllPath", payload.returnTo?.path ?? "");
  },
  async returnTo({ commit }, returnTo: string) {
    commit("returnTo", returnTo);
  },
  async returnToSignAll({ commit }, returnToSignAll: string) {
    commit("returnToSignAll", returnToSignAll);
  },
  async setSigned({ commit }, payload: SetSignedPayload) {
    commit("setSigned", payload.signed);
  },
  getSignerType(
    { dispatch, rootState },
    {
      from,
      tx,
      env: verifiedEnv,
      silent,
    }: { from: string; tx?: Transaction; env?: string; silent?: boolean },
  ): "ledger" | "msig" | "sk" | "hd" | "falcon1024" | "?" {
    try {
      const env = tx
        ? resolveTxEnv(rootState, tx, verifiedEnv)
        : (verifiedEnv ?? ensureEnv(rootState));
      const baseAccount = ensureAccount(rootState, from);
      const resolvedAccount = resolveEnvRekey(
        rootState,
        baseAccount,
        env,
        from,
      );
      if (resolvedAccount.type === "ledger") {
        return "ledger";
      }
      if (resolvedAccount.type === "hd") {
        return "hd";
      }
      if (resolvedAccount.type === "falcon1024") {
        return "falcon1024";
      }
      if (resolvedAccount.params) {
        return "msig";
      }
      if (resolvedAccount.sk) {
        return "sk";
      }
      return "?";
    } catch (error: unknown) {
      console.error("error", error, dispatch);
      // `silent`: a capability lookup (does the account sign in place?) is not a user action, so
      // an unresolvable signer must not raise a toast per lookup - the caller shows it once.
      if (!silent) {
        dispatch("toast/openError", describeSignerError(error), {
          root: true,
        });
      }
      return "?";
    }
  },
  async signByLedger(
    { commit, rootState },
    payload: SignByPayload,
  ): Promise<Uint8Array<ArrayBufferLike>> {
    const session = currentWalletSession();
    const fromAccount = ensureAccount(rootState, payload.from);
    const slot = fromAccount.slot ?? 0;
    const epoch = rootState.signer.ledgerEpoch;
    // The global "confirm on your Ledger" notice (LedgerSigningNotice) is shown
    // only once the device is open and `sign` is actually waiting on the user -
    // not while the browser USB chooser is up.
    // Allocated when the request actually starts, so ids grow in start order.
    let pendingId = 0;
    const { signature } = await withLedger((algo) =>
      trackPending(
        () => {
          if (rootState.signer.ledgerEpoch !== epoch) {
            // The wallet was closed while the transport was opening: never
            // prompt the device for a session that no longer exists.
            throw new Error("Wallet was closed while waiting for the Ledger");
          }
          pendingId = ++ledgerRequestCounter;
          commit("ledgerPendingStart", pendingId);
        },
        () => {
          if (pendingId) commit("ledgerPendingEnd", pendingId);
        },
        () =>
          algo.sign(
            ledgerPath(slot),
            Buffer.from(payload.tx.toByte()).toString("hex"),
          ),
      ),
    );
    if (rootState.signer.ledgerEpoch !== epoch) {
      // The wallet was closed while the device was waiting: drop the signature.
      throw new Error("Wallet was closed while waiting for the Ledger");
    }
    if (!signature) {
      throw new Error("Ledger signature missing");
    }
    const sigBytes = new Uint8Array(signature).slice(0, 64);
    const signedResult = payload.tx.attachSignature(payload.from, sigBytes) as
      | Uint8Array
      | Record<string, unknown>;
    const signedBytes = toSignedBytes(signedResult);
    assertSameWalletSession(session);
    commit("setSigned", signedBytes);
    return signedBytes;
  },
  async signByWC1(
    { commit, rootState },
    payload: SignByPayload,
  ): Promise<Uint8Array<ArrayBufferLike>> {
    const session = currentWalletSession();
    const fromAccount = ensureAccount(rootState, payload.from);
    const connector = new WalletConnect({
      // WalletAccount["session"] is kept as `unknown` (see src/store/wallet.ts)
      // since WC-specific session typing is owned by a separate, concurrent
      // change; this is the shape WalletConnect v1 itself expects it to be.
      session: fromAccount.session as WcV1Session | undefined,
      // Note: the connector options' real storage-override key is "storage",
      // not "sessionStorage" - this mismatched key is pre-existing behavior
      // (effectively a no-op) preserved as-is; renaming it would change
      // runtime behavior, which is out of scope for a types-only pass.
      sessionStorage: {
        getSession: () => null,
      },
    } as WcV1ConnectorOptions & { sessionStorage: { getSession: () => null } });
    const request = {
      method: "algo_signTxn",
      params: [
        [
          {
            txn: Buffer.from(
              algosdk.encodeUnsignedTransaction(payload.tx),
            ).toString("base64"),
            authAddr: payload.from,
          },
        ],
      ],
    };
    const response = await connector.sendCustomRequest(request);
    const signedBytes = new Uint8Array(Buffer.from(response[0], "base64"));
    assertSameWalletSession(session);
    commit("setSigned", signedBytes);
    return signedBytes;
  },
  async signByWC2(
    { dispatch, commit },
    payload: SignByPayload,
  ): Promise<Uint8Array<ArrayBufferLike>> {
    const session = currentWalletSession();
    // wcClient's own "init" action returns exactly this type (see
    // src/store/wcClient.ts's UniversalProviderInstance), but vuex's
    // dispatch() return type isn't tied to the action name, so it still
    // needs an explicit assertion here.
    const provider = (await dispatch("wcClient/init", null, {
      root: true,
    })) as UniversalProvider;
    const currentChain = await dispatch("publicData/getCurrentChainId", null, {
      root: true,
    });
    const request = {
      method: "algo_signTxn",
      params: [
        [
          {
            txn: Buffer.from(
              algosdk.encodeUnsignedTransaction(payload.tx),
            ).toString("base64"),
            authAddr: payload.from,
          },
        ],
      ],
    };
    const response = (await provider.request(
      request,
      `algorand:${currentChain}`,
    )) as string[];
    if (!response) {
      throw new Error("Transaction has not been signed");
    }
    const signedBytes = new Uint8Array(Buffer.from(response[0], "base64"));
    assertSameWalletSession(session);
    commit("setSigned", signedBytes);
    return signedBytes;
  },
  async signByHd(
    { commit, rootState },
    payload: SignByPayload,
  ): Promise<Uint8Array<ArrayBufferLike>> {
    const session = currentWalletSession();
    const fromAccount = ensureAccount(rootState, payload.from);
    if (!fromAccount.hdRootAddr) {
      throw new Error("HD wallet root account address was not found");
    }
    const rootAccount = ensureAccount(rootState, fromAccount.hdRootAddr);
    if (!rootAccount.hdMnemonic) {
      throw new Error("HD wallet master mnemonic was not found");
    }
    const sig = await hdSignTransactionBytes(
      rootAccount.hdMnemonic,
      fromAccount.hdAccountIndex ?? 0,
      0,
      payload.tx.bytesToSign(),
    );
    const signedResult = payload.tx.attachSignature(payload.from, sig) as
      | Uint8Array
      | Record<string, unknown>;
    const signedBytes = toSignedBytes(signedResult);
    assertSameWalletSession(session);
    commit("setSigned", signedBytes);
    return signedBytes;
  },
  async signByFalcon(
    { commit, rootState },
    payload: SignByPayload,
  ): Promise<Uint8Array<ArrayBufferLike>> {
    const session = currentWalletSession();
    const fromAccount = ensureAccount(rootState, payload.from);
    const rawPublicKey = fromAccount.falconPublicKey;
    const rawPrivateKey = fromAccount.falconPrivateKey;
    if (!rawPublicKey || !rawPrivateKey) {
      throw new Error("Falcon key material was not found for this account");
    }
    const publicKey = toKeyBytes(rawPublicKey);
    const privateKey = toKeyBytes(rawPrivateKey);
    const signedBytes = await falconSignTransaction(payload.tx, {
      publicKey,
      privateKey,
    });
    assertSameWalletSession(session);
    commit("setSigned", signedBytes);
    return signedBytes;
  },
  async signBySk(
    { dispatch, commit },
    payload: SignByPayload,
  ): Promise<Uint8Array<ArrayBufferLike>> {
    const session = currentWalletSession();
    const sk: Uint8Array | null = await dispatch(
      "wallet/getSK",
      { addr: payload.from, env: payload.env },
      { root: true },
    );
    if (!sk) {
      throw new Error("Private key not found");
    }
    const signedBytes = payload.tx.signTxn(sk);
    assertSameWalletSession(session);
    commit("setSigned", signedBytes);
    return signedBytes;
  },
  // ARC-60 arbitrary data signing (AUTH scope). Only sk and hd account types
  // are supported: ledger/msig/wc signers have no defined ARC-60 signing
  // path, and msig combination doesn't make sense for a single auth
  // signature. Domain-binding validation runs here (not just in the caller)
  // so it can never be skipped regardless of call site.
  async signArc60Data(
    { dispatch, rootState },
    payload: SignArc60DataPayload,
  ): Promise<Uint8Array> {
    const domainValid = await validateAuthenticatorDataDomain(
      payload.authenticatorData,
      payload.domain,
    );
    if (!domainValid) {
      throw new Arc60Error(
        "ERROR_FAILED_DOMAIN_AUTH",
        "authenticatorData does not match the requesting domain.",
      );
    }
    // AW-2026-044: the check above is self-referential (both halves come
    // from the same DApp request) and cannot be trusted on its own - cross
    // check the claimed domain against the actual WalletConnect session peer.
    if (!domainMatchesSessionOrigin(payload.domain, payload.sessionOrigin)) {
      throw new Arc60Error(
        "ERROR_FAILED_DOMAIN_AUTH",
        "Requested domain does not match the connected DApp's origin.",
      );
    }
    // AW-2026-046: don't let a session approved for one account request a
    // signature from an account it was never granted.
    if (!payload.approvedAccounts.includes(payload.from)) {
      throw new Arc60Error(
        "ERROR_UNAUTHORIZED_SIGNER",
        "The requested signer account is not part of this WalletConnect session.",
      );
    }
    const digest = await computeArc60Digest(
      payload.data,
      payload.authenticatorData,
    );
    const baseAccount = ensureAccount(rootState, payload.from);
    const env = payload.env ?? ensureEnv(rootState);
    const signerAccount = resolveEnvRekey(rootState, baseAccount, env, payload.from);
    if (signerAccount.type === "hd") {
      if (!signerAccount.hdRootAddr) {
        throw new Error("HD wallet root account address was not found");
      }
      const rootAccount = ensureAccount(rootState, signerAccount.hdRootAddr);
      if (!rootAccount.hdMnemonic) {
        throw new Error("HD wallet master mnemonic was not found");
      }
      return await signArc60DigestWithHd(
        rootAccount.hdMnemonic,
        signerAccount.hdAccountIndex ?? 0,
        digest,
      );
    }
    if (signerAccount.sk) {
      const sk: Uint8Array | null = await dispatch(
        "wallet/getSK",
        // The network of the request, so a rekey on the selected one picks no other key.
        { addr: signerAccount.addr, env },
        { root: true },
      );
      if (!sk) {
        throw new Error("Private key not found");
      }
      return signArc60DigestWithSk(digest, sk);
    }
    throw new Error(
      `Arbitrary data signing is not supported for account ${signerAccount.addr}`,
    );
  },
  /**
   * Sign a Liquid Auth passkey challenge with the account's Algorand key (raw ed25519
   * signature over the challenge bytes, as verified by the Liquid Auth service's
   * "liquid" extension). Resolves rekeys the same way as signArc60Data. Only accounts whose
   * signing key lives in this wallet (sk / HD) can be linked via Liquid Auth.
   */
  async signLiquidChallenge(
    { dispatch, rootState },
    payload: { from: string; challenge: Uint8Array },
  ): Promise<Uint8Array> {
    // AW-2026-049: this is a raw ed25519 signature over service-supplied bytes. Refuse
    // anything that is not a short nonce, so it can never double as a transaction/LogicSig
    // signature (those start with "TX"/"MX"/"Program"... and are far longer).
    assertLiquidChallenge(payload.challenge);
    const baseAccount = ensureAccount(rootState, payload.from);
    const env = ensureEnv(rootState);
    const signerAccount = resolveEnvRekey(rootState, baseAccount, env, payload.from);
    if (signerAccount.type === "hd") {
      if (!signerAccount.hdRootAddr) {
        throw new Error("HD wallet root account address was not found");
      }
      const rootAccount = ensureAccount(rootState, signerAccount.hdRootAddr);
      if (!rootAccount.hdMnemonic) {
        throw new Error("HD wallet master mnemonic was not found");
      }
      // signArc60DigestWithHd is a raw ed25519 signature over the given bytes
      // (encoding NONE), which is exactly what the Liquid extension expects.
      return await signArc60DigestWithHd(
        rootAccount.hdMnemonic,
        signerAccount.hdAccountIndex ?? 0,
        payload.challenge,
      );
    }
    if (signerAccount.sk) {
      const sk: Uint8Array | null = await dispatch(
        "wallet/getSK",
        { addr: signerAccount.addr },
        { root: true },
      );
      if (!sk) {
        throw new Error("Private key not found");
      }
      return signArc60DigestWithSk(payload.challenge, sk);
    }
    throw new Error(
      `Liquid Auth is not supported for account ${signerAccount.addr} (${signerAccount.type ?? "unknown"} account)`,
    );
  },
  async createMultisigTransaction(
    { rootState },
    { txn }: { txn: algosdk.Transaction },
  ) {
    if (!txn || !txn.sender?.publicKey) {
      throw new Error("Transaction object is not correct");
    }
    const env = resolveTxEnv(rootState, txn);
    const from = algosdk.encodeAddress(txn.sender.publicKey);
    const baseAccount = ensureAccount(rootState, from);
    const signerAccount = resolveEnvRekey(rootState, baseAccount, env, from);
    if (!signerAccount.params) {
      throw new Error(`Address is not multisig: ${signerAccount.addr}`);
    }
    return algosdk.createMultisigTransaction(txn, signerAccount.params);
  },
  async signMultisig(
    { dispatch, rootState },
    payload: MultisigPayload,
  ): Promise<Uint8Array<ArrayBufferLike>> {
    const signatorAccount = ensureAccount(rootState, payload.signator);
    if (signatorAccount.type === "ledger") {
      return await dispatch("signMultisigByLedger", payload);
    }
    if (signatorAccount.type === "wc") {
      return await dispatch("signMultisigByWC", payload);
    }
    if (signatorAccount.type === "hd") {
      return await dispatch("signMultisigByHd", payload);
    }
    if (signatorAccount.sk) {
      return await dispatch("signMultisigBySk", payload);
    }
    throw new Error(`Signator account ${payload.signator} not supported`);
  },
  async signMultisigBySk(
    { commit, rootState },
    payload: MultisigPayload,
  ): Promise<Uint8Array<ArrayBufferLike>> {
    const session = currentWalletSession();
    if (!payload.txn) {
      throw new Error("Txn cannot be empty");
    }
    const signatorAccount = ensureAccount(rootState, payload.signator);
    const signedTxn = decodeMultisigTxn(payload.msigTx);
    const rawSk = signatorAccount.sk;
    if (!rawSk) {
      throw new Error("Secret key not found for signator");
    }
    const skBytes =
      rawSk instanceof Uint8Array
        ? rawSk
        : new Uint8Array(
            Buffer.from(Object.values(rawSk as Record<string, number>)),
          );
    const sigInnerTx = algosdk.signTransaction(payload.txn, skBytes);
    const sigInnerTxObj = algosdk.decodeSignedTransaction(sigInnerTx.blob);
    attachMultisigSubsig(signedTxn, payload.signator, sigInnerTxObj.sig);
    const ret = algosdk.encodeObj(signedTxn);
    assertSameWalletSession(session);
    commit("setSigned", ret);
    return ret;
  },
  /** An HD (ARC-52) account as one of the multisig signators: derive its key and add its subsignature. */
  async signMultisigByHd(
    { commit, rootState },
    payload: MultisigPayload,
  ): Promise<Uint8Array<ArrayBufferLike>> {
    const session = currentWalletSession();
    const signedTxn = decodeMultisigTxn(payload.msigTx);
    const txn = algosdk.decodeUnsignedTransaction(
      algosdk.encodeObj(signedTxn.txn),
    );
    const signatorAccount = ensureAccount(rootState, payload.signator);
    if (!signatorAccount.hdRootAddr) {
      throw new Error("HD wallet root account address was not found");
    }
    const rootAccount = ensureAccount(rootState, signatorAccount.hdRootAddr);
    if (!rootAccount.hdMnemonic) {
      throw new Error("HD wallet master mnemonic was not found");
    }
    const sig = await hdSignTransactionBytes(
      rootAccount.hdMnemonic,
      signatorAccount.hdAccountIndex ?? 0,
      0,
      txn.bytesToSign(),
    );
    attachMultisigSubsig(signedTxn, payload.signator, sig);
    const ret = algosdk.encodeObj(signedTxn);
    assertSameWalletSession(session);
    commit("setSigned", ret);
    return ret;
  },
  async signMultisigByLedger(
    { dispatch, commit },
    payload: MultisigPayload,
  ): Promise<Uint8Array<ArrayBufferLike>> {
    const session = currentWalletSession();
    const signedTxn = decodeMultisigTxn(payload.msigTx);
    const txn = algosdk.decodeUnsignedTransaction(
      algosdk.encodeObj(signedTxn.txn),
    );
    const sigInnerTx = await dispatch("signByLedger", {
      from: payload.signator,
      tx: txn,
    });
    const sigInnerTxObj = algosdk.decodeSignedTransaction(sigInnerTx);
    attachMultisigSubsig(signedTxn, payload.signator, sigInnerTxObj.sig);
    const ret = algosdk.encodeObj(signedTxn);
    assertSameWalletSession(session);
    commit("setSigned", ret);
    return ret;
  },
  async signMultisigByWC(
    { dispatch, commit, rootState },
    payload: MultisigPayload,
  ): Promise<Uint8Array<ArrayBufferLike>> {
    const session = currentWalletSession();
    const signedTxn = decodeMultisigTxn(payload.msigTx);
    const txn = algosdk.decodeUnsignedTransaction(
      algosdk.encodeObj(signedTxn.txn),
    );
    const signatorAccount = ensureAccount(rootState, payload.signator);
    let sigInnerTx: Uint8Array;
    if (signatorAccount.ver === "2") {
      sigInnerTx = await dispatch("signByWC2", {
        from: payload.signator,
        tx: txn,
      });
    } else {
      sigInnerTx = await dispatch("signByWC1", {
        from: payload.signator,
        tx: txn,
      });
    }
    const sigInnerTxObj = algosdk.decodeSignedTransaction(sigInnerTx);
    attachMultisigSubsig(signedTxn, payload.signator, sigInnerTxObj.sig);
    const ret = algosdk.encodeObj(signedTxn);
    assertSameWalletSession(session);
    commit("setSigned", ret);
    return ret;
  },
};

export default {
  namespaced: true,
  state,
  mutations,
  actions,
};
