/**
 * Liquid Auth dApp connections (wallet side).
 *
 * A dApp shows a `liquid://<service>/?requestId=<uuid>` link. The user pastes/scans it here,
 * picks the account to expose and approves with a passkey: the wallet registers (or reuses) a
 * FIDO2 credential at the Liquid Auth service with the "liquid" extension — the service's
 * challenge signed by the account key — which links the wallet's session to the dApp's
 * requestId. Both peers then negotiate a WebRTC data channel through the service (see
 * src/shared/liquid.ts) and exchange ARC-0027 messages: ARC-0001 transaction signing and the
 * ARC-0060 data-signing extension (see src/scripts/liquid/protocol.ts and docs/LIQUID_AUTH.md).
 *
 * Requests are stored in the same shape as WalletConnect requests (`StoredRequest` /
 * `StoredSignDataRequest`, with `ver: "liquid"` and `topic` = requestId) so the Connect page
 * renders them with the same components.
 */
import algosdk from "algosdk";
import { checkTransactionGroup, findGenesisMismatch } from "../scripts/dappRequestChecks";
import type { ActionTree, MutationTree } from "vuex";
import type { RootState } from "./index";
import type { StoredRequest, StoredSignDataRequest } from "./wc";
import liquidPeers, { type LiquidRuntimeStatus } from "../shared/liquid";
import { requestTxIds } from "../scripts/requestSignatures";
import {
  decodeArc60Items,
  decodeBase64Flexible,
  decodeSignTxnTransactions,
  type AlgoSignTxnParam,
} from "../shared/decodeSignRequests";
import {
  LiquidAuthServiceError,
  liquidAssertion,
  liquidAttestation,
  type LiquidAuthResult,
} from "../scripts/liquid/webauthn";
import {
  LiquidErrorCode,
  LiquidReference,
  buildErrorResponse,
  buildResponse,
  decodeLiquidMessage,
  encodeLiquidMessage,
  isLiquidResponse,
  generateLiquidDeepLink,
  parseLiquidDeepLink,
  toBase64Url,
  type HelloParams,
  type HelloResult,
  type LiquidPeerMetadata,
  type LiquidRequestMessage,
  type LiquidResponseMessage,
  type SignDataParams,
  type SignDataResult,
  type SignTransactionsParams,
  type SignTransactionsResult,
} from "../scripts/liquid/protocol";
import {
  LIQUID_MAX_PAYLOAD_CHARS,
  MAX_DAPP_SIGN_DATA_ITEMS,
  MAX_DAPP_TXNS_PER_REQUEST,
  admitEnvelope,
  admitSignData,
  admitTransactions,
  assertLiquidServiceOrigin,
  countPending,
  sanitizePeerMetadata,
  type Admission,
} from "../scripts/liquid/guards";
import {
  LIQUID_SESSIONS_STORAGE_KEY,
  parseStoredLiquidSessions,
  toStoredLiquidSession,
} from "../scripts/liquid/sessions";
import type { Arc60StdSigData } from "../scripts/encoding/arc60";
import { bytesToBase64 } from "../scripts/encoding/arc60";
import { getWalletBrandName } from "@/scripts/branding";
import { assertSameWalletSession, currentWalletSession } from "@/scripts/walletSession";

/** Stable ARC-0027 provider id announced by this wallet. */
export const LIQUID_WALLET_PROVIDER_ID = "8f7a1c2e-5b3d-4e9f-a6c0-1d2e3f4a5b6c";
/** Methods advertised in the hello handshake. */
export const LIQUID_METHODS = [
  "arc0027:sign_transactions",
  "arc0060:sign_data",
];

export interface LiquidSessionRecord {
  requestId: string;
  origin: string;
  address: string;
  device: string;
  status: LiquidRuntimeStatus;
  /** dApp metadata from its hello handshake — self-declared, shown to the user for context. */
  peer?: LiquidPeerMetadata;
  dappProviderId?: string;
  createdAt: number;
}

export interface LiquidState {
  enabled: boolean;
  sessions: LiquidSessionRecord[];
  requests: StoredRequest[];
  signDataRequests: StoredSignDataRequest[];
}

interface ConnectPayload {
  uri: string;
  address: string;
}

interface RequestPayload {
  data: StoredRequest;
}

interface SignDataRequestPayload {
  data: StoredSignDataRequest;
}

type SignedTxnMap = Record<string, Uint8Array | null | undefined>;

const state = (): LiquidState => ({
  enabled: false,
  sessions: [],
  requests: [],
  signDataRequests: [],
});

const credentialKey = (origin: string, address: string) =>
  `liquid:cred:${origin}:${address}`;

const isLiquidCapable = (
  account: RootState["wallet"]["privateAccounts"][number],
) => !account.params && (account.type === "hd" || Boolean(account.sk));

/**
 * Persist pairing metadata only (requestId/origin/address/peer). Runtime status
 * and sockets are never stored — after a refresh the Connect page hydrates these
 * as disconnected until the user clicks reconnect.
 */
const persistLiquidSessions = async (
  dispatch: (
    type: string,
    payload?: unknown,
    options?: { root: boolean },
  ) => Promise<unknown>,
  sessions: LiquidSessionRecord[],
) => {
  await dispatch(
    "wallet/wcSetItem",
    {
      key: LIQUID_SESSIONS_STORAGE_KEY,
      value: sessions.map(toStoredLiquidSession),
    },
    { root: true },
  );
};

const mutations: MutationTree<LiquidState> = {
  setEnabled(currentState, enabled: boolean) {
    currentState.enabled = enabled;
  },
  upsertSession(currentState, record: LiquidSessionRecord) {
    const index = currentState.sessions.findIndex(
      (s) => s.requestId === record.requestId,
    );
    if (index === -1) {
      currentState.sessions.push(record);
    } else {
      currentState.sessions.splice(index, 1, {
        ...currentState.sessions[index],
        ...record,
      });
    }
  },
  setSessionStatus(
    currentState,
    { requestId, status }: { requestId: string; status: LiquidRuntimeStatus },
  ) {
    const session = currentState.sessions.find(
      (s) => s.requestId === requestId,
    );
    if (session) {
      session.status = status;
    }
  },
  setSessionPeer(
    currentState,
    {
      requestId,
      peer,
      dappProviderId,
    }: { requestId: string; peer: LiquidPeerMetadata; dappProviderId?: string },
  ) {
    const session = currentState.sessions.find(
      (s) => s.requestId === requestId,
    );
    if (session) {
      session.peer = peer;
      session.dappProviderId = dappProviderId;
    }
  },
  removeSession(currentState, requestId: string) {
    const index = currentState.sessions.findIndex(
      (s) => s.requestId === requestId,
    );
    if (index !== -1) {
      currentState.sessions.splice(index, 1);
    }
    currentState.requests = currentState.requests.filter(
      (r) => r.topic !== requestId,
    );
    currentState.signDataRequests = currentState.signDataRequests.filter(
      (r) => r.topic !== requestId,
    );
  },
  addRequest(currentState, { request }: { request: StoredRequest }) {
    currentState.requests.push(request);
  },
  removeRequest(currentState, id: number | string) {
    const index = currentState.requests.findIndex(
      (r) => String(r.id) === String(id),
    );
    if (index !== -1) {
      currentState.requests.splice(index, 1);
    }
  },
  addSignDataRequest(
    currentState,
    { request }: { request: StoredSignDataRequest },
  ) {
    currentState.signDataRequests.push(request);
  },
  removeSignDataRequest(currentState, id: number | string) {
    const index = currentState.signDataRequests.findIndex(
      (r) => String(r.id) === String(id),
    );
    if (index !== -1) {
      currentState.signDataRequests.splice(index, 1);
    }
  },
  setSignDataItemSignature(
    currentState,
    {
      requestId,
      index,
      signature,
    }: { requestId: number | string; index: number; signature: string },
  ) {
    const request = currentState.signDataRequests.find(
      (r) => String(r.id) === String(requestId),
    );
    const item = request?.items.find((i) => i.index === index);
    if (item) {
      item.signature = signature;
    }
  },
  reset(currentState) {
    Object.assign(currentState, state());
  },
};

async function respond(
  requestId: string,
  message: LiquidResponseMessage,
): Promise<void> {
  const payload = await encodeLiquidMessage(message);
  liquidPeers.send(requestId, payload);
}

/** Sessions whose peer already introduced itself on this connection (in memory only). */
const helloSeen = new Set<string>();

const actions: ActionTree<LiquidState, RootState> = {
  async init({ commit, dispatch, state }) {
    if (state.enabled) return;
    commit("setEnabled", true);
    await dispatch("reconnect");
  },
  /**
   * Pair with a dApp: authenticate at the service named in the deep link (passkey + account
   * signature), then open the signaling socket and negotiate the WebRTC channel.
   */
  async connect(
    { commit, dispatch, rootState, state },
    { uri, address }: ConnectPayload,
  ): Promise<LiquidSessionRecord> {
    if (!state.enabled) {
      throw new Error("Initialize Liquid Auth before connecting.");
    }
    const walletSession = currentWalletSession();
    const { origin, requestId } = parseLiquidDeepLink(uri);
    // AW-2026-049: the service receives a passkey and an account-key signature, so a pasted
    // link must not be able to point the wallet at an arbitrary host.
    assertLiquidServiceOrigin(
      origin,
      window.location.hostname,
      (import.meta.env.VITE_LIQUID_SERVICE_HOSTS ?? "").split(","),
    );
    const account = rootState.wallet.privateAccounts.find(
      (a) => a.addr === address,
    );
    if (!account) {
      throw new Error("The selected account was not found in this wallet.");
    }
    if (!isLiquidCapable(account)) {
      throw new Error(
        "Liquid Auth needs an account whose signing key is stored in this wallet (standard or HD account).",
      );
    }
    const device = `${getWalletBrandName()} (web)`;
    const key = credentialKey(origin, address);
    const storedCredId: string | undefined = await dispatch(
      "wallet/wcGetItem",
      { key },
      { root: true },
    );

    let auth: LiquidAuthResult | undefined;
    if (typeof storedCredId === "string" && storedCredId.length > 0) {
      try {
        auth = await liquidAssertion(origin, {
          credId: storedCredId,
          requestId,
        });
      } catch (error) {
        // The service forgot the credential (404/401) — register a fresh passkey below.
        if (
          error instanceof LiquidAuthServiceError &&
          (error.status === 404 || error.status === 401)
        ) {
          auth = undefined;
        } else {
          throw error;
        }
      }
    }
    assertSameWalletSession(walletSession);
    // The service must have bound the passkey to the wallet being paired (AW-2026-097).
    const assertBoundToAddress = (result: { user?: { wallet?: string } }) => {
      if (result.user?.wallet && result.user.wallet !== address) {
        throw new Error(
          "The Liquid Auth service bound the session to a different wallet address.",
        );
      }
    };
    if (!auth) {
      auth = await liquidAttestation(origin, {
        address,
        requestId,
        device,
        signChallenge: (challenge) =>
          dispatch(
            "signer/signLiquidChallenge",
            { from: address, challenge },
            { root: true },
          ),
      });
      // The passkey prompt may have been answered after the wallet was closed (AW-2026-131).
      assertSameWalletSession(walletSession);
      // Checked before the credential id is remembered: a mismatching binding must not be
      // stored and reused on every later connect.
      assertBoundToAddress(auth);
      await dispatch(
        "wallet/wcSetItem",
        { key, value: auth.credId },
        { root: true },
      );
    } else {
      try {
        assertBoundToAddress(auth);
      } catch (error) {
        // A stored credential the service now binds to another wallet is of no use: forget it
        // so the next connect registers a fresh passkey instead of failing the same way.
        await dispatch("wallet/wcRemoveItem", { key }, { root: true });
        throw error;
      }
    }

    assertSameWalletSession(walletSession);
    const existing = rootState.liquid.sessions.find(
      (s) => s.requestId === requestId,
    );
    const record: LiquidSessionRecord = {
      requestId,
      origin,
      address,
      device,
      status: "connecting",
      createdAt: existing?.createdAt ?? Date.now(),
      peer: existing?.peer,
      dappProviderId: existing?.dappProviderId,
    };
    commit("upsertSession", record);
    await persistLiquidSessions(dispatch, rootState.liquid.sessions);
    assertSameWalletSession(walletSession);

    await liquidPeers.open({
      requestId,
      origin,
      onMessage: (id, payload) => {
        void dispatch("handleMessage", { requestId: id, payload });
      },
      onStatus: (id, status) => {
        // A (re)established channel starts a new conversation: its peer may introduce itself again.
        if (status === "connected") helloSeen.delete(id);
        commit("setSessionStatus", { requestId: id, status });
      },
    });
    return record;
  },

  /** Decode one message from the data channel and turn it into a pending request. */
  async handleMessage(
    { commit, dispatch, state, rootState },
    { requestId, payload }: { requestId: string; payload: string },
  ) {
    const walletSession = currentWalletSession();
    const session = state.sessions.find((s) => s.requestId === requestId);
    if (!session) {
      return;
    }
    // AW-2026-052: the peer is unauthenticated; bound its input before decoding.
    if (payload.length > LIQUID_MAX_PAYLOAD_CHARS) {
      console.error("Oversized Liquid Auth message dropped");
      return;
    }
    let message;
    try {
      message = await decodeLiquidMessage(payload);
    } catch (error) {
      console.error("Undecodable Liquid Auth message", error);
      return;
    }
    // The wallet was closed while decoding: its requests do not belong to the next one.
    if (walletSession !== currentWalletSession()) return;
    if (isLiquidResponse(message)) {
      // The wallet never sends requests, so responses are unexpected — ignore.
      return;
    }
    const request = message as LiquidRequestMessage;
    // The id keys the pending queue and the answer: only a short string is a usable id
    // (AW-2026-097); anything else (an object, a huge value) cannot be answered and is dropped.
    if (typeof request.id !== "string" || request.id === "" || request.id.length > 128) {
      console.error("Liquid Auth message with an invalid id dropped");
      return;
    }
    // Answer a refused request with the admission's code (REQUEST_ERROR codes equal the
    // Liquid error codes), unless answering would reuse the id of a still-pending request.
    const refuse = async (
      reference: string,
      admission: Extract<Admission, { ok: false }>,
    ) => {
      console.error("Liquid Auth request refused:", admission.reason);
      if (admission.silent) return;
      await respond(
        requestId,
        buildErrorResponse(request, reference, {
          code: admission.code,
          message: admission.reason,
          providerId: LIQUID_WALLET_PROVIDER_ID,
        }),
      );
    };

    switch (request.reference) {
      case LiquidReference.helloRequest: {
        const params = request.params as Partial<HelloParams> | undefined;
        // The peer introduces itself once per connection: a later hello must not rewrite its
        // name and URL under a request the user is already reviewing (AW-2026-097). Kept in
        // memory only, so a reconnect after a reload may refresh the stored metadata.
        if (params?.metadata && !helloSeen.has(requestId)) {
          commit("setSessionPeer", {
            requestId,
            peer: sanitizePeerMetadata(params.metadata),
            dappProviderId:
              typeof params.providerId === "string"
                ? params.providerId.slice(0, 128)
                : undefined,
          });
          helloSeen.add(requestId);
          await persistLiquidSessions(dispatch, state.sessions);
        }
        const result: HelloResult = {
          providerId: LIQUID_WALLET_PROVIDER_ID,
          wallet: session.address,
          name: getWalletBrandName(),
          version: import.meta.env.VITE_GIT_COMMIT || undefined,
          methods: LIQUID_METHODS,
        };
        await respond(
          requestId,
          buildResponse(request, LiquidReference.helloResponse, result),
        );
        return;
      }
      case LiquidReference.signTransactionsRequest: {
        const params = request.params as
          Partial<SignTransactionsParams> | undefined;
        const rawTransactions: AlgoSignTxnParam[] = Array.isArray(params?.txns)
          ? (params!.txns as AlgoSignTxnParam[])
          : [];
        const envelope = admitEnvelope({
          count: rawTransactions.length,
          maxCount: MAX_DAPP_TXNS_PER_REQUEST,
          ...countPending(state.requests, state.signDataRequests, requestId, request.id),
        });
        if (!envelope.ok) {
          await refuse(LiquidReference.signTransactionsResponse, envelope);
          return;
        }
        // Everything from here to addRequest is synchronous, so the checks above and the
        // queueing are atomic (peers choose request ids). Pre-signed blobs are only
        // registered once the request is admitted.
        const preSignedBlobs: Uint8Array[] = [];
        let transactions: ReturnType<typeof decodeSignTxnTransactions>;
        try {
          transactions = decodeSignTxnTransactions(rawTransactions, (signed) => {
            preSignedBlobs.push(signed);
          });
          // Validate every blob before registering any, so a bad one leaves nothing behind.
          preSignedBlobs.forEach((signed) => algosdk.decodeSignedTransaction(signed));
        } catch (error) {
          console.error("Undecodable Liquid Auth transactions", error);
          await refuse(LiquidReference.signTransactionsResponse, {
            ok: false,
            code: LiquidErrorCode.invalidInput,
            reason: "Invalid transaction.",
          });
          return;
        }
        // AW-2026-063: a transaction of another network voids the whole request.
        if (findGenesisMismatch(transactions.map((tx) => tx.txn), rootState.config.env) !== undefined) {
          await refuse(LiquidReference.signTransactionsResponse, {
            ok: false,
            code: LiquidErrorCode.invalidInput,
            reason: "A transaction is for a different network than the selected one.",
          });
          return;
        }
        // AW-2026-064: a request must carry every transaction of any group it mentions.
        if (checkTransactionGroup(transactions.map((tx) => tx.txn)) !== "ok") {
          await refuse(LiquidReference.signTransactionsResponse, {
            ok: false,
            code: LiquidErrorCode.invalidInput,
            reason: "Incomplete or inconsistent transaction group.",
          });
          return;
        }
        // AW-2026-051: a session paired for one account may only ask it to sign.
        const admission = admitTransactions({
          transactions: transactions.map((tx, i) => ({
            sender: tx.txn?.sender?.toString(),
            preSigned: tx.preSigned,
            type: tx.type,
            fee: tx.txn?.fee,
            signers: rawTransactions[i]?.signers,
          })),
          approved: [session.address],
          own: rootState.wallet.privateAccounts.map((a) => a.addr),
        });
        if (!admission.ok) {
          await refuse(LiquidReference.signTransactionsResponse, admission);
          return;
        }
        preSignedBlobs.forEach((signed) =>
          commit("signer/setSigned", signed, { root: true }),
        );
        commit("addRequest", {
          request: {
            id: request.id,
            method: request.reference,
            transactions,
            fee: transactions.reduce((fee, tx) => fee + (tx.fee ?? 0), 0),
            ver: "liquid",
            topic: requestId,
          } satisfies StoredRequest,
        });
        return;
      }
      case LiquidReference.signDataRequest: {
        const params = request.params as Partial<SignDataParams> | undefined;
        // unknown cast: the peer sends untrusted CBOR; decodeArc60Items validates each item.
        const rawItems = (Array.isArray(params?.items)
          ? params!.items
          : []) as unknown as Arc60StdSigData[];
        const envelope = admitEnvelope({
          count: rawItems.length,
          maxCount: MAX_DAPP_SIGN_DATA_ITEMS,
          ...countPending(state.requests, state.signDataRequests, requestId, request.id),
        });
        if (!envelope.ok) {
          await refuse(LiquidReference.signDataResponse, envelope);
          return;
        }
        let items: Awaited<ReturnType<typeof decodeArc60Items>>;
        try {
          items = await decodeArc60Items(rawItems);
        } catch (error) {
          console.error("Undecodable Liquid Auth sign data items", error);
          await refuse(LiquidReference.signDataResponse, {
            ok: false,
            code: LiquidErrorCode.invalidInput,
            reason: "Invalid sign data request.",
          });
          return;
        }
        if (walletSession !== currentWalletSession()) return;
        // AW-2026-051: a session linked to one account may only ask it for signatures.
        const admission = admitSignData({
          rawCount: rawItems.length,
          signers: items.map((item) => item.signer),
          approved: [session.address],
        });
        if (!admission.ok) {
          await refuse(LiquidReference.signDataResponse, admission);
          return;
        }
        // The decode above is async: re-check the envelope (cap, duplicate id) right
        // before queueing, with no await in between.
        const recheck = admitEnvelope({
          count: rawItems.length,
          maxCount: MAX_DAPP_SIGN_DATA_ITEMS,
          ...countPending(state.requests, state.signDataRequests, requestId, request.id),
        });
        if (!recheck.ok) {
          await refuse(LiquidReference.signDataResponse, recheck);
          return;
        }
        commit("addSignDataRequest", {
          request: {
            id: request.id,
            method: request.reference,
            items,
            topic: requestId,
          } satisfies StoredSignDataRequest,
        });
        return;
      }
      default: {
        await respond(
          requestId,
          buildErrorResponse(
            request,
            `${request.reference}`.replace(/:request$/, ":response"),
            {
              code: LiquidErrorCode.methodNotSupported,
              message: `Method not supported: ${request.reference}`,
              providerId: LIQUID_WALLET_PROVIDER_ID,
            },
          ),
        );
      }
    }
  },

  /** Send back the signed transactions (null for every position left unsigned). */
  async sendResult({ commit, rootState }, { data }: RequestPayload) {
    const signedMap: SignedTxnMap =
      (rootState.signer as { signed?: SignedTxnMap }).signed ?? {};
    const stxns = data.transactions.map((item) => {
      try {
        const txnBuffer = decodeBase64Flexible(item.txnB64);
        const decodedTx = algosdk.decodeUnsignedTransaction(txnBuffer);
        const signed = signedMap[decodedTx.txID()];
        if (!signed) {
          return null;
        }
        return toBase64Url(signed);
      } catch (error) {
        console.error("Failed to encode signed txn", error);
        return null;
      }
    });
    const result: SignTransactionsResult = {
      providerId: LIQUID_WALLET_PROVIDER_ID,
      stxns,
    };
    await respond(
      data.topic,
      buildResponse(
        { id: String(data.id) },
        LiquidReference.signTransactionsResponse,
        result,
      ),
    );
    commit("signer/forgetSigned", requestTxIds([data]), { root: true });
    commit("removeRequest", data.id);
  },

  async cancelRequest({ commit }, { data }: RequestPayload) {
    try {
      await respond(
        data.topic,
        buildErrorResponse(
          { id: String(data.id) },
          LiquidReference.signTransactionsResponse,
          {
            code: LiquidErrorCode.cancelled,
            message: "User rejected.",
            providerId: LIQUID_WALLET_PROVIDER_ID,
          },
        ),
      );
    } finally {
      // Gone whether or not the dApp could be told: so are its signatures (AW-2026-116).
      commit("signer/forgetSigned", requestTxIds([data]), { root: true });
      commit("removeRequest", data.id);
    }
  },

  async signSignDataItem(
    { commit, dispatch, state },
    { requestId, index }: { requestId: number | string; index: number },
  ) {
    const request = state.signDataRequests.find(
      (r) => String(r.id) === String(requestId),
    );
    const item = request?.items.find((i) => i.index === index);
    if (!request || !item) {
      throw new Error("Sign data request item was not found");
    }
    if (!item.domainValid) {
      throw new Error(
        "authenticatorData does not match the requesting domain — refusing to sign.",
      );
    }
    const session = state.sessions.find((s) => s.requestId === request.topic);
    if (!session) {
      throw new Error("Liquid Auth session for this request was not found");
    }
    // Liquid Auth does not authenticate the dApp's origin to the wallet (the service only
    // proves the wallet to the dApp). The best available reference is the origin the dApp
    // declared in its hello handshake; the user sees it next to the request's domain.
    const signature: Uint8Array = await dispatch(
      "signer/signArc60Data",
      {
        from: item.signer,
        data: new Uint8Array(Buffer.from(item.data, "base64")),
        authenticatorData: new Uint8Array(
          Buffer.from(item.authenticatorData, "base64"),
        ),
        domain: item.domain,
        sessionOrigin: session.peer?.url,
        approvedAccounts: [session.address],
      },
      { root: true },
    );
    commit("setSignDataItemSignature", {
      requestId,
      index,
      signature: bytesToBase64(signature),
    });
  },

  async sendSignDataResult({ commit }, { data }: SignDataRequestPayload) {
    const signatures = data.items.map((item) =>
      item.signature
        ? toBase64Url(new Uint8Array(Buffer.from(item.signature, "base64")))
        : null,
    );
    const result: SignDataResult = {
      providerId: LIQUID_WALLET_PROVIDER_ID,
      signatures,
    };
    await respond(
      data.topic,
      buildResponse(
        { id: String(data.id) },
        LiquidReference.signDataResponse,
        result,
      ),
    );
    commit("removeSignDataRequest", data.id);
  },

  async cancelSignDataRequest({ commit }, { data }: SignDataRequestPayload) {
    try {
      await respond(
        data.topic,
        buildErrorResponse(
          { id: String(data.id) },
          LiquidReference.signDataResponse,
          {
            code: LiquidErrorCode.cancelled,
            message: "User rejected.",
            providerId: LIQUID_WALLET_PROVIDER_ID,
          },
        ),
      );
    } finally {
      commit("removeSignDataRequest", data.id);
    }
  },

  async disconnect(
    { commit, dispatch, rootState },
    { requestId }: { requestId: string },
  ) {
    liquidPeers.close(requestId);
    helloSeen.delete(requestId);
    // removeSession also drops this session's pending requests: forget their signatures first.
    commit(
      "signer/forgetSigned",
      requestTxIds(rootState.liquid.requests.filter((r) => r.topic === requestId)),
      { root: true },
    );
    commit("removeSession", requestId);
    await persistLiquidSessions(dispatch, rootState.liquid.sessions);
  },

  /**
   * Hydrate saved pairings from the encrypted wallet blob as disconnected.
   * Does not open sockets or run WebAuthn — that only happens from `reconnect`
   * after an explicit user click.
   */
  async loadSavedSessions({ commit, dispatch, state }) {
    const stored = parseStoredLiquidSessions(
      await dispatch(
        "wallet/wcGetItem",
        { key: LIQUID_SESSIONS_STORAGE_KEY },
        { root: true },
      ),
    );
    for (const session of stored) {
      if (state.sessions.some((s) => s.requestId === session.requestId)) {
        continue;
      }
      commit("upsertSession", {
        ...session,
        status: "disconnected" as const,
      });
    }
  },

  /**
   * Re-authenticate and reopen signaling for every saved pairing that is not
   * already live. Must be called from a user gesture (WebAuthn assertion).
   * Never invoked from wallet open / page mount.
   */
  async reconnect({ dispatch, rootState, state }) {
    if (!state.enabled) {
      throw new Error("Initialize Liquid Auth before reconnecting.");
    }
    await dispatch("loadSavedSessions");
    const pending = state.sessions.filter(
      (session) =>
        session.status !== "connected" &&
        !liquidPeers.isChannelOpen(session.requestId),
    );
    const errors: string[] = [];
    for (const session of pending) {
      const account = rootState.wallet.privateAccounts.find(
        (a) => a.addr === session.address,
      );
      if (!account || !isLiquidCapable(account)) {
        continue;
      }
      try {
        await dispatch("connect", {
          uri: generateLiquidDeepLink(session.origin, session.requestId),
          address: session.address,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        errors.push(`${session.origin}: ${message}`);
      }
    }
    if (errors.length > 0) {
      throw new Error(errors.join("\n"));
    }
  },

  /** Close every peer connection and wipe in-memory state (logout / wallet switch). */
  async reset({ commit }) {
    helloSeen.clear();
    commit("reset");
    try {
      liquidPeers.closeAll();
    } catch (error) {
      console.error("Failed to close Liquid Auth connections", error);
    }
  },
};

export default {
  namespaced: true,
  state,
  mutations,
  actions,
};
