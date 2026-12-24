import type { ActionTree } from "vuex";
import algosdk from "algosdk";
import { checkNodeGenesisHash } from "@/scripts/dappRequestChecks";
import type { RootState } from "./index";
import {
  MAX_AUTO_FEE_MICROALGOS,
  resolveRequiredFee,
  type FeeEstimate,
} from "../scripts/fees";
import { checkSuggestedRounds } from "../scripts/nodeRounds";
import {
  buildAssetOptOutTxn,
  isAssetNotFoundError,
  type OptOutResult,
  confirmAssetCreator,
  resolveOptOutCloseTo,
} from "../scripts/assets/optOut";
import {
  toManagedAsset,
  type AssetHolding,
  type ManagedAsset,
} from "../scripts/assets/management";

export interface AlgodState {}

/**
 * A failed broadcast whose outcome is unknown: no HTTP answer at all (timeout, dropped
 * connection) or a gateway error (5xx) that can come after the node queued the transaction.
 * Every other answer (4xx, e.g. 429 rate limited) means the node did not take it.
 */
// A catch clause only ever yields an untyped value, so it has to be narrowed here.
const isUncertainSendError = (error: unknown): boolean => {
  const status = (error as { response?: { status?: number } })?.response
    ?.status;
  return status === undefined || status >= 500;
};

interface AlgodConfig {
  algod: string;
  algodToken: string;
}

type PaymentAccount = string | { addr: string; sk?: Uint8Array };

type PaymentAmount = number | bigint;

type OptionalNote = Uint8Array | undefined;

export interface PreparePaymentPayload {
  payTo: string;
  payFrom: PaymentAccount;
  amount: PaymentAmount;
  noteEnc?: OptionalNote;
  fee?: number | bigint;
  asset?: number | string | bigint;
  reKeyTo?: string;
}

export interface PaymentPayload extends PreparePaymentPayload {}

interface AssetDefinition {
  addr: string;
  note?: string;
  totalIssuance: number | string | bigint;
  decimals: number;
  defaultFrozen: boolean;
  manager?: string;
  reserve?: string;
  freeze?: string;
  clawback?: string;
  unitName?: string;
  assetName?: string;
  assetURL?: string;
  assetMetadataHash?: string;
}

interface AssetPayload {
  asset: AssetDefinition;
}

interface SendRawTransactionPayload {
  signedTxn: Uint8Array | Buffer;
}

interface WaitForConfirmationPayload {
  txId: string;
  timeout: number;
}

interface GetApplicationPayload {
  appIndex: bigint | number;
}

export interface ApplicationPrograms {
  approvalProgram: Uint8Array;
  clearStateProgram: Uint8Array;
}

// getApplicationPrograms is called once per app-call transaction that needs
// ARC-56 decoding (Arc56CallDetails.vue, Arc56RequestSummary.vue,
// TransactionGroupSimulation.vue), and the same app is often referenced by
// several transactions in one request/group, or by both the summary and
// detail views for the same transaction at once - this dedupes those
// genuinely concurrent callers onto a single in-flight request. Keyed by
// algod endpoint (not just appIndex), since the same numeric app ID can
// exist independently on different networks. Entries are removed as soon as
// the request settles (see the `finally` below), not kept as a long-lived
// cache: this value feeds an ARC-56 trust/publisher signal, and an app's
// approval program can legitimately change mid-session via an update
// transaction, so a later, separate caller must always get a fresh fetch.
const applicationProgramsCache = new Map<
  string,
  Promise<ApplicationPrograms | undefined>
>();

const state = (): AlgodState => ({});

const getAlgodConfig = (rootState: RootState): AlgodConfig => {
  const { algod, algodToken } = rootState.config as Partial<AlgodConfig>;
  if (!algod || !algodToken) {
    throw new Error("Algod configuration is missing.");
  }
  return { algod, algodToken };
};

const createAlgodClient = (rootState: RootState): algosdk.Algodv2 => {
  const { algod, algodToken } = getAlgodConfig(rootState);
  const url = new URL(algod);
  return new algosdk.Algodv2(algodToken, algod, url.port);
};

// AlgorandPublicData's genesis-list.json publishes CAIP10 as a CAIP-2
// chain-reference: the genesis hash, base64url-encoded (RFC 4648 §5, "-"/"_"
// instead of "+"/"/", no "=" padding) and truncated to 32 chars, since CAIP-2
// references are restricted to `[-a-zA-Z0-9]{1,32}`. e.g. for voimain-v1.0,
// genesisHash "r20fSQI8gWe/kFZziNonSPCXLwcQmH/nxROvnnueWOk=" (standard
// base64) is published as CAIP10 "r20fSQI8gWe_kFZziNonSPCXLwcQmH_n" - same
// bytes, different alphabet. Must convert with the same alphabet before
// comparing, or every genesis hash whose relevant prefix contains a "+"/"/"
// (as this one does) always fails the check even when it's exactly correct.
const bytesToBase64Url = (bytes: Uint8Array): string =>
  Buffer.from(bytes)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const base64UrlToBase64 = (input: string): string => {
  const standard = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = standard.length % 4;
  return pad ? standard + "=".repeat(4 - pad) : standard;
};

// Cross-checks the suggested params returned by the configured node against
// the network the user believes they are on (audit finding AW-2026-005) —
// a malicious/compromised node must not be able to have the wallet sign a
// transaction that is valid on a different network than the one shown in
// the UI. Mirrors the guard Sign.vue applies to externally supplied txns.
// Real networks suggest 0 per byte; 10 x ~250 bytes is still only 0.0025 ALGO.
const MAX_NODE_PER_BYTE_FEE = 10n;
const MAX_NODE_MIN_FEE = 10_000n;
const INDEXER_ROUND_TIMEOUT_MS = 3000;
const INDEXER_ROUND_CACHE_MS = 60_000;
const INDEXER_MAX_AGE_MS = 10 * 60_000;
const indexerRounds = new Map<string, { round: bigint | undefined; at: number }>();

/**
 * The indexer's latest round, a second opinion on the round the node reports (AW-2026-135).
 * `undefined` when it cannot be asked (offline, slow, no indexer): the check is then skipped, so
 * a broken indexer does not stop payments. Kept for a minute, also when it failed.
 */
const getIndexerRound = async (
  rootState: RootState,
): Promise<bigint | undefined> => {
  const { env, indexer, indexerToken } = rootState.config;
  // A custom network's node and indexer are entered by hand and may not belong together.
  if (!indexer || env === "custom") return undefined;
  const cached = indexerRounds.get(indexer);
  if (cached && Date.now() - cached.at < INDEXER_ROUND_CACHE_MS) {
    return cached.round;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let round: bigint | undefined;
  try {
    const client = new algosdk.Indexer(indexerToken, indexer, new URL(indexer).port);
    const health = await Promise.race([
      client.makeHealthCheck().do(),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), INDEXER_ROUND_TIMEOUT_MS);
      }),
    ]);
    if (health?.round) round = BigInt(health.round);
  } catch (error) {
    console.error("Could not read the indexer's round", error);
  } finally {
    clearTimeout(timer);
  }
  indexerRounds.set(indexer, { round, at: Date.now() });
  return round;
};

/**
 * Whether the indexer's latest round was made in the last minutes. One that stopped syncing still
 * answers with its old round, and must not make a healthy node look like it runs ahead.
 */
const isIndexerCurrent = async (
  rootState: RootState,
  round: bigint,
): Promise<boolean> => {
  const { indexer, indexerToken } = rootState.config;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const client = new algosdk.Indexer(indexerToken, indexer, new URL(indexer).port);
    const block = await Promise.race([
      client.lookupBlock(round).headerOnly(true).do(),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), INDEXER_ROUND_TIMEOUT_MS);
      }),
    ]);
    return !!block && Date.now() - block.timestamp * 1000 < INDEXER_MAX_AGE_MS;
  } catch (error) {
    console.error("Could not read the indexer's latest block", error);
    return false;
  } finally {
    clearTimeout(timer);
  }
};

/** The indexer round to check suggested parameters with, or `undefined` when it is no reference. */
const getReferenceRound = async (
  rootState: RootState,
  request: Promise<algosdk.SuggestedParams>,
): Promise<bigint | undefined> => {
  const [params, round] = await Promise.all([request, getIndexerRound(rootState)]);
  if (round === undefined) return undefined;
  // The extra request is only made when the rounds disagree.
  if (checkSuggestedRounds(params.firstValid, params.lastValid, round) !== "future") return round;
  return (await isIndexerCurrent(rootState, round)) ? round : undefined;
};

const assertParamsMatchNetwork = (
  rootState: RootState,
  params: algosdk.SuggestedParams,
  indexerRound?: bigint,
): void => {
  // A node must not be able to turn a signature into a large fee payment (AW-2026-053):
  // suggested params carry a per-byte fee (normally 0) and a minimum fee (normally 1000).
  if (BigInt(params.fee ?? 0) > MAX_NODE_PER_BYTE_FEE || BigInt(params.minFee ?? 0) > MAX_NODE_MIN_FEE) {
    throw new Error(
      "The configured node suggested an abnormally high fee. Refusing to build the transaction.",
    );
  }
  const rounds = checkSuggestedRounds(params.firstValid, params.lastValid, indexerRound);
  if (rounds) {
    throw new Error(
      rounds === "future"
        ? `The configured node reports round ${params.firstValid}, far ahead of the indexer (${indexerRound}). The transaction would only become valid later. Refusing to build it.`
        : "The configured node suggested an invalid range of rounds. Refusing to build the transaction.",
    );
  }
  const env = rootState.config.env;
  // "custom" is a UI placeholder, not a genesis id — the user has manually
  // configured their own node endpoints, so there is no selected network to
  // cross-check the node's genesis against.
  if (!env || env === "custom") return;
  const genesisId = params.genesisID;
  if (genesisId && genesisId !== env) {
    throw new Error(
      `The configured node returned genesis id "${genesisId}" which does not match the selected network "${env}". Refusing to build the transaction.`,
    );
  }
  // The built-in hash table needs no network request, so this holds even before the remote
  // genesis list below has been fetched (AW-2026-086).
  if (checkNodeGenesisHash(env, params.genesisHash) === "mismatch") {
    throw new Error(
      `The configured node returned a genesis hash that does not match the selected network "${env}". Refusing to build the transaction.`,
    );
  }
  const knownNetwork = rootState.publicData?.genesisList?.find(
    (network) => network.network === env,
  );
  const caip10 = knownNetwork?.CAIP10;
  if (typeof caip10 === "string" && caip10 && params.genesisHash) {
    const hashB64Url = bytesToBase64Url(params.genesisHash);
    if (!hashB64Url.startsWith(caip10)) {
      const receivedHex = Buffer.from(params.genesisHash).toString("hex");
      const expectedHex = Buffer.from(
        base64UrlToBase64(caip10),
        "base64",
      ).toString("hex");
      throw new Error(
        `The configured node returned a genesis hash that does not match the selected network "${env}". Expected (from CAIP10) hex: ${expectedHex}. Received (from node) hex: ${receivedHex}. Refusing to build the transaction.`,
      );
    }
  }
};

// The client handed to code that lets a library build transactions (generated ARC-200 / scheduler
// clients, algokit): such code fetches the suggested params itself, so the same node-parameter
// checks as every self-built transaction are applied to whatever `getTransactionParams().do()`
// returns (AW-2026-123). The fetched object is the one the library then uses.
const createCheckedAlgodClient = (rootState: RootState): algosdk.Algodv2 => {
  const client = createAlgodClient(rootState);
  const original = client.getTransactionParams.bind(client);
  client.getTransactionParams = () => {
    const request = original();
    const run = request.do.bind(request);
    request.do = async (...args: Parameters<typeof run>) => {
      const request = run(...args);
      const indexerRound = await getReferenceRound(rootState, request);
      const params = await request;
      assertParamsMatchNetwork(rootState, params, indexerRound);
      return params;
    };
    return request;
  };
  return client;
};

const resolveSenderAddress = (account: PaymentAccount): string => {
  return typeof account === "string" ? account : account.addr;
};

// Whether the effective signer for the given address is a Falcon-1024
// (post-quantum) account — either directly, or via a rekey to one. Matters
// for fees: a Falcon signature adds 2,000,000 usage (see scripts/fees.ts),
// which simulate cannot see when run with allowEmptySignatures.
const isFalcon1024Signer = (
  rootState: RootState,
  senderAddr: string,
): boolean => {
  const accounts = rootState.wallet.privateAccounts;
  const account = accounts.find((a) => a.addr === senderAddr);
  if (!account) return false;
  if (account.type === "falcon1024") return true;
  const env = rootState.config.env;
  const rekeyedTo = env ? account.data?.[env]?.rekeyedTo : undefined;
  if (!rekeyedTo) return false;
  return accounts.some(
    (a) => a.addr === rekeyedTo && a.type === "falcon1024",
  );
};

const normalizeAssetId = (
  asset?: number | string | bigint,
): number | undefined => {
  if (asset === undefined) {
    return undefined;
  }
  const parsed = Number(asset);
  return Number.isNaN(parsed) ? undefined : parsed;
};

const buildAssetCreateTransaction = (
  asset: AssetDefinition,
  params: algosdk.SuggestedParams,
): algosdk.Transaction => {
  if (!asset.manager) {
    asset.manager = asset.addr;
  }
  const enc = new TextEncoder();
  const noteEnc = enc.encode(asset.note ?? "");
  const issueBase = BigInt(asset.totalIssuance);
  const issuePower = BigInt(Math.pow(10, asset.decimals));
  const issueBigInt = issueBase * issuePower;
  const metadataHash = new Uint8Array(
    Buffer.from(asset.assetMetadataHash ?? "", "base64"),
  );

  return algosdk.makeAssetCreateTxnWithSuggestedParamsFromObject({
    sender: asset.addr,
    note: noteEnc,
    total: issueBigInt,
    decimals: Number(asset.decimals),
    defaultFrozen: asset.defaultFrozen,
    manager: asset.manager,
    reserve: asset.reserve ?? undefined,
    freeze: asset.freeze ?? undefined,
    clawback: asset.clawback ?? undefined,
    unitName: asset.unitName,
    assetName: asset.assetName,
    assetURL: asset.assetURL,
    assetMetadataHash: metadataHash,
    suggestedParams: params,
  });
};

const actions: ActionTree<AlgodState, RootState> = {
  async getAlgod({ rootState }) {
    return createCheckedAlgodClient(rootState);
  },
  /**
   * Suggested params from the node, refused (by throwing) when the node reports another
   * network or an abnormal fee (AW-2026-053). For callers that sign what they build and
   * handle a rejected dispatch. Returns a fresh object on every call, so callers may adjust
   * it (fee, flatFee) without affecting anyone else.
   */
  async getCheckedTransactionParams({
    rootState,
  }): Promise<algosdk.SuggestedParams> {
    const algodClient = createCheckedAlgodClient(rootState);
    const params = await algodClient.getTransactionParams().do();
    return params;
  },
  async preparePayment(
    { dispatch, rootState },
    payload: PreparePaymentPayload,
  ) {
    try {
      const algodClient = createCheckedAlgodClient(rootState);
      const fromAcct = resolveSenderAddress(payload.payFrom);
      const params = await algodClient.getTransactionParams().do();

      if (payload.fee !== undefined) {
        params.fee = BigInt(payload.fee);
        params.flatFee = true;
      }

      const assetId = normalizeAssetId(payload.asset);
      if (assetId !== undefined) {
        return algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
          sender: fromAcct,
          receiver: payload.payTo,
          assetIndex: assetId,
          amount: payload.amount,
          note: payload.noteEnc,
          suggestedParams: params,
          rekeyTo: payload.reKeyTo,
        });
      }

      return algosdk.makePaymentTxnWithSuggestedParamsFromObject({
        sender: fromAcct,
        receiver: payload.payTo,
        amount: payload.amount,
        note: payload.noteEnc,
        suggestedParams: params,
        rekeyTo: payload.reKeyTo,
      });
    } catch (error) {
      console.error("Failed to prepare payment", error);
      const message = error instanceof Error ? error.message : String(error);
      dispatch("toast/openError", message, { root: true });
      return undefined;
    }
  },
  async makePayment({ dispatch }, payload: PaymentPayload) {
    try {
      const txn = (await dispatch("preparePayment", payload)) as
        algosdk.Transaction | undefined;
      if (!txn) {
        return undefined;
      }
      const txid = (await dispatch("signAndSend", {
        txn,
        payFrom: payload.payFrom,
      })) as string | undefined;
      return txid;
    } catch (error) {
      console.error("Failed to sign and send transaction", error);
      return undefined;
    }
  },
  async signAndSend(
    { dispatch, rootState },
    {
      txn,
      payFrom,
      reportSendErrors = false,
    }: {
      txn: algosdk.Transaction;
      payFrom: PaymentAccount;
      /** Also toast a failed broadcast that has no message from the node (network error, timeout). */
      reportSendErrors?: boolean;
    },
  ) {
    try {

      const estimate = (await dispatch("estimateRequiredFee", {
        txn,
        senderAddr: resolveSenderAddress(payFrom),
      })) as FeeEstimate | undefined;
      if (estimate && txn.fee < estimate.requiredFee) {
        if (estimate.requiredFee > MAX_AUTO_FEE_MICROALGOS) {
          dispatch(
            "toast/openError",
            `The network requires a fee of ${Number(estimate.requiredFee) / 1_000_000} ALGO, which exceeds the maximum allowed fee of ${Number(MAX_AUTO_FEE_MICROALGOS) / 1_000_000} ALGO. The transaction was not sent.`,
            { root: true },
          );
          return undefined;
        }
        const previousFee = txn.fee;
        txn.fee = estimate.requiredFee;
        dispatch(
          "toast/openSuccess",
          `Transaction fee adjusted from ${Number(previousFee) / 1_000_000} to ${Number(estimate.requiredFee) / 1_000_000} ALGO based on the network fee simulation.`,
          { root: true },
        );
      }

      const signedTxn = (await dispatch(
        "signer/signTransaction",
        { from: payFrom, tx: txn },
        { root: true },
      )) as Uint8Array | Buffer | undefined;
      // A cancelled or failed signature was already reported by the signer: nothing to send.
      if (!signedTxn) return undefined;

      const algodClient = createAlgodClient(rootState);
      try {
        const ret = await algodClient.sendRawTransaction(signedTxn).do();
        return (ret.txid as string) ?? undefined;
      } catch (error) {
        const responseMessage = (
          error as {
            response?: { body?: { message?: string } };
          }
        )?.response?.body?.message;
        if (reportSendErrors && isUncertainSendError(error)) {
          // No answer from the node, or a gateway error with or without a message: the node may
          // have queued the transaction, so the id is returned and the caller waits for it
          // instead of assuming that nothing was sent. No error toast: the caller says "sent,
          // not confirmed".
          console.error("Failed to submit transaction", error);
          return txn.txID();
        }
        if (responseMessage) {
          dispatch("toast/openError", responseMessage, { root: true });
        } else if (reportSendErrors) {
          // An HTTP answer without a message (401/403, other 4xx): the node did not take it.
          dispatch(
            "toast/openError",
            error instanceof Error ? error.message : String(error),
            { root: true },
          );
        }
        console.error("Failed to submit transaction", error);
        return undefined;
      }
    } catch (error) {
      console.error("Failed to make payment", error);
      // The node answered with parameters of another network or an abnormal fee (AW-2026-107):
      // say so. Other failures (a cancelled signature, ...) are reported by the callers.
      if (error instanceof Error && error.message.includes("Refusing to build")) {
        dispatch("toast/openError", error.message, { root: true });
      }
      return undefined;
    }
  },
  async getAssetCreator(
    { dispatch, rootState },
    { assetId }: { assetId: bigint | number | string },
  ): Promise<string | undefined> {
    const algodClient = createAlgodClient(rootState);
    let creator: string | undefined;
    try {
      const info = await algodClient.getAssetByID(BigInt(assetId)).do();
      creator = info.params?.creator.toString();
    } catch (error) {
      // a deleted asset has no creator to return the balance to; any other
      // failure (network, node) must not be mistaken for that
      if (!isAssetNotFoundError(error)) throw error;
      return undefined;
    }
    // AW-2026-054: the creator receives the whole remaining balance, so do not rely on the
    // node alone - the indexer is a separately configured source and must agree.
    let indexerCreator: string | undefined;
    try {
      const indexer: algosdk.Indexer = await dispatch("indexer/getIndexer", undefined, {
        root: true,
      });
      const lookup = await indexer.lookupAssetByID(BigInt(assetId)).do();
      indexerCreator = lookup.asset?.params?.creator?.toString();
    } catch (error) {
      // indexer unreachable or asset not indexed: nothing to compare against, which
      // confirmAssetCreator treats as "not confirmed" and refuses
      console.warn("Indexer asset lookup failed", error);
      indexerCreator = undefined;
    }
    return confirmAssetCreator(creator, indexerCreator);
  },
  async optOutAsset(
    { dispatch, rootState },
    {
      addr,
      assetId,
      expectedCloseTo,
    }: {
      addr: string;
      assetId: bigint | number | string;
      /** The close-to address the user confirmed; the opt-out is refused if the node now reports another (AW-2026-054). */
      expectedCloseTo?: string;
    },
  ): Promise<OptOutResult> {
    try {
      const algodClient = createCheckedAlgodClient(rootState);
      const creator: string | undefined = await dispatch("getAssetCreator", {
        assetId,
      });
      const closeTo = resolveOptOutCloseTo(addr, creator);
      if (!closeTo) {
        return { status: "creator" };
      }
      if (expectedCloseTo && closeTo !== expectedCloseTo) {
        throw new Error(
          "The asset creator reported by the node changed since you confirmed the opt-out. Nothing was sent.",
        );
      }
      const params = await algodClient.getTransactionParams().do();
      const txn = buildAssetOptOutTxn({
        sender: addr,
        assetId,
        closeTo,
        suggestedParams: params,
      });
      const txId = (await dispatch("signAndSend", {
        txn,
        payFrom: addr,
      })) as string | undefined;
      return txId ? { status: "sent", txId } : { status: "failed" };
    } catch (error) {
      console.error("Failed to opt out of asset", error);
      const message = error instanceof Error ? error.message : String(error);
      dispatch("toast/openError", message, { root: true });
      return { status: "failed" };
    }
  },
  /**
   * The asset with its current addresses, read from the node (not a cache): management
   * actions are signed by these addresses, so they must be current. Undefined when the asset
   * does not exist (never created or destroyed); other failures are thrown.
   */
  async getAssetForManagement(
    { rootState },
    { assetId }: { assetId: bigint },
  ): Promise<ManagedAsset | undefined> {
    const algodClient = createAlgodClient(rootState);
    let info: algosdk.modelsv2.Asset;
    try {
      info = await algodClient.getAssetByID(assetId).do();
    } catch (error) {
      if (isAssetNotFoundError(error)) return undefined;
      throw error;
    }
    if (!info.params) return undefined;
    return toManagedAsset(info.index, info.params);
  },
  /** The holding of `assetId` by `addr` from the node; `optedIn: false` when there is none. */
  async getAssetHolding(
    { rootState },
    { addr, assetId }: { addr: string; assetId: bigint },
  ): Promise<AssetHolding> {
    const algodClient = createAlgodClient(rootState);
    try {
      const info = await algodClient
        .accountAssetInformation(addr, assetId)
        .do();
      if (!info.assetHolding) {
        return { optedIn: false, amount: 0n, frozen: false };
      }
      return {
        optedIn: true,
        amount: BigInt(info.assetHolding.amount),
        frozen: !!info.assetHolding.isFrozen,
      };
    } catch (error) {
      // algod answers 404 for an account that is not opted in to the asset
      if (isAssetNotFoundError(error)) {
        return { optedIn: false, amount: 0n, frozen: false };
      }
      throw error;
    }
  },
  /**
   * The pool's rejection reason of a transaction the node still reports, "" when it has none,
   * null when the node does not know the transaction at all (never received, or dropped), and
   * undefined when the node cannot be asked. A non-empty answer means it will never confirm.
   */
  async getPoolError(
    { rootState },
    { txId }: { txId: string },
  ): Promise<string | null | undefined> {
    try {
      const info = await createAlgodClient(rootState)
        .pendingTransactionInformation(txId)
        .do();
      return info.poolError ?? "";
    } catch (error) {
      // algod answers 404 for a transaction it has never seen or no longer holds.
      if (isAssetNotFoundError(error)) return null;
      console.error("Failed to read the pending transaction", error);
      return undefined;
    }
  },
  /** The node's last round, or undefined when it cannot be asked. */
  async getLastRound({ rootState }): Promise<bigint | undefined> {
    try {
      const status = await createAlgodClient(rootState).status().do();
      return BigInt(status.lastRound);
    } catch (error) {
      console.error("Failed to read the last round", error);
      return undefined;
    }
  },
  async sendRawTransaction(
    { rootState },
    { signedTxn }: SendRawTransactionPayload,
  ): Promise<algosdk.modelsv2.PostTransactionsResponse> {
    const algodClient = createAlgodClient(rootState);
    return algodClient.sendRawTransaction(signedTxn).do();
  },
  async makeAssetCreateTxnWithSuggestedParamsTx(
    { rootState },
    { asset }: AssetPayload,
  ) {
    const algodClient = createCheckedAlgodClient(rootState);
    const params = await algodClient.getTransactionParams().do();
    const txn = buildAssetCreateTransaction(asset, params);
    return txn;
  },
  async makeAssetCreateTxnWithSuggestedParams(
    { dispatch, rootState },
    { asset }: AssetPayload,
  ) {
    const algodClient = createCheckedAlgodClient(rootState);
    const params = await algodClient.getTransactionParams().do();
    const txn = buildAssetCreateTransaction(asset, params);

    const signedTxn = (await dispatch(
      "signer/signTransaction",
      { from: asset.addr, tx: txn },
      { root: true },
    )) as Uint8Array | Buffer;

    return algodClient.sendRawTransaction(signedTxn).do();
  },
  // Fetches an app's compiled programs so callers (the ARC-56 registry
  // lookup, see src/scripts/arc56/) can hash them and identify the contract
  // being called. Returns undefined rather than throwing on failure — a
  // registry lookup that can't resolve a program just falls back to
  // showing the raw, undecoded call, it's never fatal to signing.
  getApplicationPrograms(
    { rootState },
    { appIndex }: GetApplicationPayload,
  ): Promise<ApplicationPrograms | undefined> {
    let algod: string;
    let algodToken: string;
    try {
      ({ algod, algodToken } = getAlgodConfig(rootState));
    } catch (error) {
      // Must resolve, not throw, to honor this action's own contract below -
      // callers rely on that to degrade gracefully instead of crashing.
      console.error("Failed to fetch application programs", error);
      return Promise.resolve(undefined);
    }
    // Includes the token, not just the URL - two configs can point at the
    // same algod endpoint but authenticate as different callers (e.g. a
    // shared public node with per-network API keys), and this cache is only
    // ever meant to dedupe requests that are truly the same call.
    const cacheKey = `${algod}:${algodToken}:${appIndex}`;
    const cached = applicationProgramsCache.get(cacheKey);
    if (cached) return cached;

    const promise = (async (): Promise<ApplicationPrograms | undefined> => {
      // Yields to a microtask before doing anything else, so
      // applicationProgramsCache.set() below always runs first - otherwise
      // a synchronous throw inside this body (e.g. createAlgodClient()'s
      // `new URL(algod)` on a malformed custom node URL) would run the
      // `finally`'s delete(cacheKey) *before* the .set() call ever added
      // that key, permanently caching the failed result instead of
      // cleaning it up as intended.
      await Promise.resolve();
      try {
        const algodClient = createAlgodClient(rootState);
        const app = await algodClient.getApplicationByID(appIndex).do();
        if (!app.params) return undefined;
        return {
          approvalProgram: app.params.approvalProgram,
          clearStateProgram: app.params.clearStateProgram,
        };
      } catch (error) {
        console.error("Failed to fetch application programs", error);
        return undefined;
      } finally {
        // Only dedupes genuinely concurrent callers (e.g. the summary and
        // per-transaction detail views both expanding for the same app in
        // the same tick) - never serves a stale result to a later, separate
        // caller. This value feeds an ARC-56 trust/publisher signal, and an
        // app's approval program can legitimately change mid-session via an
        // update transaction; caching it past this in-flight request could
        // keep showing a verified/publisher result for code that's no
        // longer actually deployed.
        applicationProgramsCache.delete(cacheKey);
      }
    })();
    applicationProgramsCache.set(cacheKey, promise);
    return promise;
  },
  async waitForConfirmation(
    { rootState },
    { txId, timeout }: WaitForConfirmationPayload,
  ): Promise<algosdk.modelsv2.PendingTransactionResponse | undefined> {
    try {
      if (!txId || timeout < 0) {
        throw new Error("Bad arguments.");
      }
      const algodClient = createAlgodClient(rootState);
      return await algosdk.waitForConfirmation(algodClient, txId, timeout);
    } catch (error) {
      console.error("Failed waiting for confirmation", error);
      return undefined;
    }
  },
  // Dry-runs one or more atomic transaction groups against current ledger
  // state without requiring signatures or broadcasting anything - used to
  // preview the real, ledger-computed outcome of a swap route before signing.
  async simulateTransactionGroups(
    { rootState },
    { groups }: { groups: Uint8Array[][] },
  ): Promise<algosdk.modelsv2.SimulateResponse> {
    const algodClient = createAlgodClient(rootState);
    const txnGroups = groups.map(
      (group) =>
        new algosdk.modelsv2.SimulateRequestTransactionGroup({
          txns: group.map((bytes) => algosdk.decodeSignedTransaction(bytes)),
        }),
    );
    const request = new algosdk.modelsv2.SimulateRequest({
      txnGroups,
      allowEmptySignatures: true,
      allowUnnamedResources: true,
      fixSigners: true,
    });
    return algodClient.simulateTransactions(request).do();
  },
  // Dry-runs a single unsigned transaction to learn the fee the network
  // actually requires (v5.0 usage-based fees: simulate reports groupUsage in
  // millionths of a min fee). The declared fee on a transaction is always
  // spent in full — there is no on-chain max-fee-with-refund — so callers
  // use this to declare exactly the required fee before signing. Returns
  // undefined only when even suggested params can't be fetched.
  async estimateRequiredFee(
    { rootState },
    { txn, senderAddr }: { txn: algosdk.Transaction; senderAddr: string },
  ): Promise<FeeEstimate | undefined> {
    let nodeRefused = false;
    try {
      const algodClient = createAlgodClient(rootState);
      const request = algodClient.getTransactionParams().do();
      const indexerRound = await getReferenceRound(rootState, request);
      const params = await request;
      // Same node-parameter checks as every other fetch: a node must not steer the fee or
      // answer for another network (AW-2026-107).
      try {
        assertParamsMatchNetwork(rootState, params, indexerRound);
      } catch (guardError) {
        // Not "node unreachable": callers must stop, so this is rethrown below.
        nodeRefused = true;
        throw guardError;
      }
      const falcon1024Signer = isFalcon1024Signer(rootState, senderAddr);
      let groupUsage: bigint | undefined;
      let failureMessage: string | undefined;
      try {
        const bytes = algosdk.encodeUnsignedSimulateTransaction(txn);
        const request = new algosdk.modelsv2.SimulateRequest({
          txnGroups: [
            new algosdk.modelsv2.SimulateRequestTransactionGroup({
              txns: [algosdk.decodeSignedTransaction(bytes)],
            }),
          ],
          allowEmptySignatures: true,
          allowUnnamedResources: true,
          fixSigners: true,
        });
        const response = await algodClient.simulateTransactions(request).do();
        const group = response.txnGroups?.[0];
        if (group?.groupUsage !== undefined) {
          groupUsage = BigInt(group.groupUsage);
        }
        failureMessage = group?.failureMessage;
      } catch (error) {
        // Simulation being unavailable (e.g. an older node) must not block
        // the fee check — fall through to the signature-type floor below.
        console.error("Fee simulation failed", error);
      }
      const requiredFee = resolveRequiredFee({
        minFee: BigInt(params.minFee),
        groupUsage,
        falcon1024Signer,
      });
      return { requiredFee, groupUsage, failureMessage };
    } catch (error) {
      if (nodeRefused) throw error;
      console.error("Failed to estimate required fee", error);
      return undefined;
    }
  },
};

export default {
  namespaced: true,
  state,
  actions,
};
