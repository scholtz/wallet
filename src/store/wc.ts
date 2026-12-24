import { Core } from "@walletconnect/core";
import { WalletKit, type WalletKitTypes } from "@reown/walletkit";
import { parseUri } from "@walletconnect/utils";
import type { SessionTypes } from "@walletconnect/types";
import algosdk from "algosdk";
import { checkTransactionGroup, findGenesisMismatch } from "../scripts/dappRequestChecks";
import type { ActionTree, MutationTree } from "vuex";
import wc from "../shared/wc";
import { requestTxIds } from "../scripts/requestSignatures";
import WCKeyValueStore from "../shared/WCKeyValueStore";
import { createWalletConnectSessions } from "../shared/wcLifecycle";
import { currentWalletSession } from "../scripts/walletSession";
import { sanitizeWalletConnectPeer } from "../scripts/liquid/guards";
import type { RootState } from "./index";
import type { GenesisNetwork } from "./publicData";
import { bytesToBase64, type Arc60StdSigData } from "../scripts/encoding/arc60";
import {
  MAX_DAPP_SIGN_DATA_ITEMS,
  MAX_DAPP_TXNS_PER_REQUEST,
  admitEnvelope,
  admitSignData,
  admitTransactions,
  countPending,
  REQUEST_ERROR,
  type Admission,
} from "../scripts/liquid/guards";
import {
  decodeArc60Items,
  decodeSignTxnTransactions,
  type AlgoSignTxnParam,
  type DecodedTransactionSummary,
  type StoredSignDataItem,
} from "../shared/decodeSignRequests";

export type {
  DecodedAlgorandTransaction,
  DecodedTransactionSummary,
  StoredSignDataItem,
} from "../shared/decodeSignRequests";

type Web3WalletInstance = Awaited<ReturnType<typeof WalletKit.init>>;
/** WalletConnect v1 session/connector metadata, keyed by client id. */
export interface ConnectorRecord {
  id?: number | string;
  address?: string;
  connected?: boolean;
  requests?: string[];
  peer?: {
    icons: string[];
    url: string;
    description: string;
    name: string;
  };
}

export interface StoredRequest {
  id: number | string;
  method: string;
  transactions: DecodedTransactionSummary[];
  fee: number;
  ver: string;
  topic: string;
}

interface ApproveSessionPayload {
  id: number | string;
  allAccounts?: boolean;
}

interface RejectSessionPayload {
  id: number | string;
}

interface ConnectUriPayload {
  uri: string;
}

interface RequestPayload {
  data: StoredRequest;
}

export interface StoredSignDataRequest {
  id: number | string;
  method: string;
  items: StoredSignDataItem[];
  topic: string;
}

interface SignDataRequestPayload {
  data: StoredSignDataRequest;
}

interface SignDataItemPayload {
  requestId: number | string;
  index: number;
}

type SignedTxnMap = Record<string, Uint8Array | null | undefined>;

/** The WalletKit clients of the open wallet; all are closed for good on logout (AW-2026-132). */
const sessions = createWalletConnectSessions();

const ensureNumericId = (value: number | string): number => {
  const parsed = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(parsed)) {
    throw new Error("Invalid WalletConnect request id");
  }
  return parsed;
};

export interface ActiveSessionRecord {
  topic: string;
  peer?: {
    icons: string[];
    url: string;
    description: string;
    name: string;
  };
  accounts: string[];
}

export interface WcState {
  connectors: ConnectorRecord[];
  requests: StoredRequest[];
  signDataRequests: StoredSignDataRequest[];
  web3wallet: Web3WalletInstance | null;
  sessionProposals: WalletKitTypes.EventArguments["session_proposal"][];
  sessionRequests: WalletKitTypes.EventArguments["session_request"][];
  // "auth_request" / "call_request" / "subscription_created" / "algo_signTxn"
  // are not part of WalletKitTypes.Event - WalletKit (@reown/walletkit) only
  // declares session_proposal/session_request/session_delete/proposal_expire/
  // session_request_expire/session_authenticate (see
  // node_modules/@reown/walletkit/dist/types/types/client.d.ts). These
  // listeners are speculative/legacy hooks for events the library never
  // actually emits (nothing in this codebase reads these four state arrays
  // back out), so there is no real event payload type to reference.
  authRequests: unknown[];
  callRequests: unknown[];
  subscriptions: unknown[];
  algoSignTxns: unknown[];
  activeSessions: ActiveSessionRecord[];
  wc1Enabled: boolean;
}

const state = (): WcState => ({
  connectors: [],
  requests: [],
  signDataRequests: [],
  web3wallet: null,
  sessionProposals: [],
  sessionRequests: [],
  authRequests: [],
  callRequests: [],
  subscriptions: [],
  algoSignTxns: [],
  activeSessions: [],
  wc1Enabled: false,
});

const mutations: MutationTree<WcState> = {
  /** Drops the WalletConnect v1 connectors and their requests; v2 requests stay (AW-2026-133). */
  clear(currentState) {
    currentState.connectors.length = 0;
    currentState.requests = currentState.requests.filter((r) => String(r.ver) === "2");
  },
  addConnector(currentState, connector: ConnectorRecord) {
    currentState.connectors.push(connector);
  },
  removeConnector(currentState, id: number | string) {
    const index = currentState.connectors.findIndex((r) => r.id === id);
    if (index !== -1) {
      currentState.connectors.splice(index, 1);
    }
  },
  updateConnector(
    currentState,
    payload: { id: number | string; update: ConnectorRecord }
  ) {
    const connector = currentState.connectors.find((r) => r.id === payload.id);
    if (connector) {
      Object.assign(connector, payload.update);
    }
  },
  addRequest(currentState, { request }: { request: StoredRequest }) {
    currentState.requests.push(request);
  },
  removeRequest(currentState, id: number | string) {
    const index = currentState.requests.findIndex(
      (r) => String(r.id) === String(id)
    );
    if (index !== -1) {
      currentState.requests.splice(index, 1);
    }
  },
  addSignDataRequest(
    currentState,
    { request }: { request: StoredSignDataRequest }
  ) {
    currentState.signDataRequests.push(request);
  },
  removeSignDataRequest(currentState, id: number | string) {
    const index = currentState.signDataRequests.findIndex(
      (r) => String(r.id) === String(id)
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
    }: { requestId: number | string; index: number; signature: string }
  ) {
    const request = currentState.signDataRequests.find(
      (r) => String(r.id) === String(requestId)
    );
    const item = request?.items.find((i) => i.index === index);
    if (item) {
      item.signature = signature;
    }
  },
  setWeb3wallet(currentState, web3wallet: Web3WalletInstance | null) {
    currentState.web3wallet = web3wallet;
  },
  addSessionProposal(
    currentState,
    sessionProposal: WalletKitTypes.EventArguments["session_proposal"]
  ) {
    // Shown to the user as they are: capped (as on the other transports).
    const { params } = sessionProposal;
    const { proposer } = params;
    currentState.sessionProposals.push({
      ...sessionProposal,
      params: {
        ...params,
        proposer: { ...proposer, metadata: sanitizeWalletConnectPeer(proposer.metadata) },
      },
    });
  },
  removeSessionProposal(currentState, id: number | string) {
    const index = currentState.sessionProposals.findIndex(
      (proposal) => String(proposal?.id) === String(id)
    );
    if (index !== -1) {
      currentState.sessionProposals.splice(index, 1);
    }
  },
  addSessionRequest(
    currentState,
    sessionRequest: WalletKitTypes.EventArguments["session_request"]
  ) {
    currentState.sessionRequests.push(sessionRequest);
    // Raw event log, not read by the UI: keep it bounded against a request-spamming dApp.
    if (currentState.sessionRequests.length > 100) {
      currentState.sessionRequests.shift();
    }
  },
  addAuthRequest(currentState, authRequest: unknown) {
    currentState.authRequests.push(authRequest);
  },
  addCallRequest(currentState, callRequest: unknown) {
    currentState.callRequests.push(callRequest);
  },
  addSubscription(currentState, subscription: unknown) {
    currentState.subscriptions.push(subscription);
  },
  addAlgoSignTxn(currentState, algoSignTxn: unknown) {
    currentState.algoSignTxns.push(algoSignTxn);
  },
  setActiveSessions(currentState, sessions: ActiveSessionRecord[]) {
    currentState.activeSessions = sessions;
  },
  setWc1Enabled(currentState, enabled: boolean) {
    currentState.wc1Enabled = enabled;
  },
  reset(currentState) {
    Object.assign(currentState, state());
  },
};

/** Addresses (CAIP-10 account suffix) a WalletConnect session was approved for. */
const getSessionAccounts = (
  web3wallet: Web3WalletInstance,
  topic: string,
): string[] =>
  (web3wallet.getActiveSessions()[topic]?.namespaces?.algorand?.accounts ?? []).map(
    (entry: string) => entry.split(":").pop() ?? "",
  );

const actions: ActionTree<WcState, RootState> = {
  async init({ commit, dispatch, rootState }) {
    const { walletConnectProjectId, walletConnectMetadata } = rootState.config;

    if (!walletConnectProjectId || !walletConnectMetadata) {
      throw new Error("WalletConnect ProjectId Not initialized");
    }

    const store = new WCKeyValueStore(dispatch);

    const core = new Core({
      projectId: walletConnectProjectId,
      storage: store,
    });

    const session = sessions.open(core, store);
    const web3wallet = await WalletKit.init({
      core,
      metadata: walletConnectMetadata,
    });
    // Also covers a wallet closed while the client was starting (onClose then runs at once).
    session.onClose(() => web3wallet.events.removeAllListeners());
    if (session.closed) return;

    commit("setWeb3wallet", web3wallet);

    await dispatch("refreshActiveSessions");

    web3wallet.on("session_proposal", async (sessionProposal) => {
      commit("addSessionProposal", sessionProposal);
    });

    web3wallet.on("session_delete", async (event) => {
      await dispatch("dropRequests", { topic: event?.topic });
      await dispatch("refreshActiveSessions");
    });

    web3wallet.on("session_request_expire", async (event) => {
      await dispatch("dropRequests", { id: event?.id });
    });

    web3wallet.on("session_request", async (sessionRequest) => {
      const topic = sessionRequest.topic;
      const requestId = ensureNumericId(sessionRequest.id);
      const pending = () =>
        countPending(
          rootState.wc.requests,
          rootState.wc.signDataRequests,
          topic,
          requestId,
        );
      // Tell the user and the dApp that a request was refused (see REQUEST_ERROR).
      const refuse = async (admission: Extract<Admission, { ok: false }>) => {
        console.error("WalletConnect request refused:", admission.reason);
        if (admission.silent) return;
        dispatch(
          "toast/openError",
          `A dApp request was rejected: ${admission.reason}`,
          { root: true },
        );
        try {
          await web3wallet.respondSessionRequest({
            topic,
            response: {
              id: requestId,
              jsonrpc: "2.0",
              error: { code: admission.code, message: admission.reason },
            },
          });
        } catch (error) {
          console.error("Failed to reject the WalletConnect request", error);
        }
      };
      const invalid = (reason: string) =>
        refuse({ ok: false, code: REQUEST_ERROR.invalid, reason });

      const request = sessionRequest?.params?.request;

      // @walletconnect/types declares session_request's `request.params` as
      // `any` (see node_modules/@walletconnect/types/dist/types/sign-client/
      // client.d.ts, EventArguments.session_request) - it's opaque JSON-RPC
      // params whose shape depends entirely on the DApp-chosen `method`, so
      // it's narrowed manually per method below rather than at the source.
      if (request?.method === "algo_signData") {
        const rawItems: Arc60StdSigData[] = Array.isArray(request.params?.[0])
          ? request.params[0]
          : [];
        const envelope = admitEnvelope({
          count: rawItems.length,
          maxCount: MAX_DAPP_SIGN_DATA_ITEMS,
          ...pending(),
        });
        if (!envelope.ok) {
          await refuse(envelope);
          return;
        }
        commit("addSessionRequest", sessionRequest);

        let items: StoredSignDataItem[];
        try {
          items = await decodeArc60Items(rawItems);
        } catch (error) {
          console.error("Undecodable WalletConnect sign data items", error);
          await invalid("Invalid sign data request.");
          return;
        }
        // The wallet was closed while decoding: its requests do not belong to the next one.
        if (session.closed) return;
        // AW-2026-051: only accounts approved for this session may be asked to sign data.
        const admission = admitSignData({
          rawCount: rawItems.length,
          signers: items.map((item) => item.signer),
          approved: getSessionAccounts(web3wallet, topic),
        });
        if (!admission.ok) {
          await refuse(admission);
          return;
        }
        // The decode above is async: re-check the envelope (cap, duplicate id) right
        // before queueing, with no await in between.
        const recheck = admitEnvelope({
          count: rawItems.length,
          maxCount: MAX_DAPP_SIGN_DATA_ITEMS,
          ...pending(),
        });
        if (!recheck.ok) {
          await refuse(recheck);
          return;
        }
        commit("addSignDataRequest", {
          request: {
            id: requestId,
            method: request.method,
            items,
            topic,
          } satisfies StoredSignDataRequest,
        });
        return;
      }

      if (request?.method !== "algo_signTxn") {
        // Never echo the dApp-chosen method name into a toast or reply.
        await refuse({
          ok: false,
          code: REQUEST_ERROR.methodNotSupported,
          reason: "Method not supported.",
        });
        return;
      }

      const firstParam: unknown = Array.isArray(request.params)
        ? request.params[0]
        : undefined;
      const rawTransactions: AlgoSignTxnParam[] = Array.isArray(firstParam)
        ? firstParam
        : [];
      const envelope = admitEnvelope({
        count: rawTransactions.length,
        maxCount: MAX_DAPP_TXNS_PER_REQUEST,
        ...pending(),
      });
      if (!envelope.ok) {
        await refuse(envelope);
        return;
      }
      commit("addSessionRequest", sessionRequest);

      // Everything from here to addRequest is synchronous, so the checks above and the
      // queueing are atomic. Pre-signed blobs are only registered once admitted.
      const preSignedBlobs: Uint8Array[] = [];
      let transactions: DecodedTransactionSummary[];
      try {
        transactions = decodeSignTxnTransactions(rawTransactions, (signed) => {
          preSignedBlobs.push(signed);
        });
        // Validate every blob before registering any, so a bad one leaves nothing behind.
        preSignedBlobs.forEach((signed) => algosdk.decodeSignedTransaction(signed));
      } catch (error) {
        console.error("Undecodable WalletConnect transactions", error);
        await invalid("Invalid transaction.");
        return;
      }

      // AW-2026-063: a transaction of another network voids the whole request.
      if (findGenesisMismatch(transactions.map((tx) => tx.txn), rootState.config.env) !== undefined) {
        await invalid("A transaction is for a different network than the selected one.");
        return;
      }
      // AW-2026-064: a request must carry every transaction of any group it mentions.
      if (checkTransactionGroup(transactions.map((tx) => tx.txn)) !== "ok") {
        await invalid("Incomplete or inconsistent transaction group.");
        return;
      }

      // AW-2026-051: only accounts the user approved for this session may be asked to sign.
      const admission = admitTransactions({
        transactions: transactions.map((tx, i) => ({
          sender: tx.txn?.sender?.toString(),
          preSigned: tx.preSigned,
          type: tx.type,
          fee: tx.txn?.fee,
          signers: rawTransactions[i]?.signers,
        })),
        approved: getSessionAccounts(web3wallet, topic),
        own: rootState.wallet.privateAccounts.map((a) => a.addr),
      });
      if (!admission.ok) {
        await refuse(admission);
        return;
      }

      preSignedBlobs.forEach((signed) =>
        commit("signer/setSigned", signed, { root: true }),
      );
      commit("addRequest", {
        request: {
          id: requestId,
          method: request.method,
          transactions,
          fee: transactions.reduce((fee, tx) => fee + (tx.fee ?? 0), 0),
          ver: "2",
          topic,
        } satisfies StoredRequest,
      });
    });

    // "auth_request" / "call_request" / "subscription_created" /
    // "algo_signTxn" aren't part of WalletKitTypes.Event (WalletKit only
    // emits session_proposal/session_request/session_delete/proposal_expire/
    // session_request_expire/session_authenticate - see
    // node_modules/@reown/walletkit/dist/types/types/client.d.ts), so the
    // strictly-typed `on()` overload rejects these event names at compile
    // time. Cast to bypass that check for these speculative/legacy listeners
    // (nothing in this codebase reads the resulting state back out).
    const walletWithEvents = web3wallet as unknown as {
      on(event: string, listener: (payload: unknown) => void): void;
    };
    walletWithEvents.on("auth_request", (authRequest) => {
      commit("addAuthRequest", authRequest);
    });
    walletWithEvents.on("call_request", (callRequest) => {
      commit("addCallRequest", callRequest);
    });
    walletWithEvents.on("subscription_created", (subscription) => {
      commit("addSubscription", subscription);
    });
    walletWithEvents.on("algo_signTxn", (algoSignTxn) => {
      commit("addAlgoSignTxn", algoSignTxn);
    });
  },
  async approveSession(
    { commit, dispatch, state, rootState },
    payload: ApproveSessionPayload
  ) {
    await dispatch("publicData/getCurrentChainId", null, { root: true });

    const genesisList = rootState.publicData.genesisList ?? [];
    const lastActive = rootState.wallet.lastActiveAccount;
    const chains = genesisList.map(
      (network: GenesisNetwork) => `algorand:${network.CAIP10}`
    );
    const accounts = genesisList.map(
      (network: GenesisNetwork) => `algorand:${network.CAIP10}:${lastActive}`
    );

    if (payload.allAccounts) {
      for (const address of rootState.wallet.privateAccounts) {
        for (const network of genesisList) {
          if (address?.data?.[network.network]) {
            const entry = `algorand:${network.CAIP10}:${address.addr}`;
            if (!accounts.includes(entry)) {
              accounts.push(entry);
            }
          }
        }
      }
    }

    const { web3wallet } = state;
    if (!web3wallet) {
      throw new Error("WalletConnect session is not initialized");
    }

    const requestId = ensureNumericId(payload.id);

    await web3wallet.approveSession({
      id: requestId,
      namespaces: {
        algorand: {
          accounts,
          methods: ["algo_signTxn", "algo_signData"],
          chains,
          events: ["chainChanged", "accountsChanged"],
        },
      },
    });

    commit("removeSessionProposal", payload.id);
    await dispatch("refreshActiveSessions");
  },
  /**
   * Pending v2 requests that can no longer be answered - their session is gone (whoever closed
   * it) or they expired - are dropped with the signatures cached for them, so the same bytes sent
   * again do not appear as already signed (AW-2026-116, AW-2026-133).
   */
  async dropRequests(
    { commit, state },
    { topic, id }: { topic?: string; id?: number | string }
  ) {
    const matches = (r: { id: number | string; topic: string }) =>
      topic !== undefined ? r.topic === topic : id !== undefined && String(r.id) === String(id);
    const gone = state.requests.filter((r) => String(r.ver) === "2" && matches(r));
    commit("signer/forgetSigned", requestTxIds(gone), { root: true });
    gone.forEach((r) => commit("removeRequest", r.id));
    state.signDataRequests
      .filter(matches)
      .forEach((r) => commit("removeSignDataRequest", r.id));
  },
  async refreshActiveSessions({ commit, state }) {
    const { web3wallet } = state;
    if (!web3wallet) {
      commit("setActiveSessions", []);
      return;
    }
    const sessions = web3wallet.getActiveSessions();
    const records: ActiveSessionRecord[] = Object.values(sessions).map(
      (session: SessionTypes.Struct) => ({
        topic: session.topic,
        peer: session.peer?.metadata
          ? sanitizeWalletConnectPeer({
              icons: session.peer.metadata.icons,
              url: session.peer.metadata.url,
              description: session.peer.metadata.description,
              name: session.peer.metadata.name,
            })
          : undefined,
        accounts: session.namespaces?.algorand?.accounts ?? [],
      })
    );
    commit("setActiveSessions", records);
  },
  async disconnectSession({ dispatch, state }, { topic }: { topic: string }) {
    const { web3wallet } = state;
    if (!web3wallet) {
      throw new Error("WalletConnect session is not initialized");
    }
    let ended = false;
    try {
      await web3wallet.disconnectSession({
        topic,
        reason: {
          code: 6000,
          message: "User disconnected.",
        },
      });
      ended = true;
    } finally {
      // The library sends `session_delete` only when the other side disconnects (AW-2026-133).
      // A failed disconnect may leave the session alive: its requests can then still be answered.
      if (ended || !web3wallet.getActiveSessions()[topic]) {
        await dispatch("dropRequests", { topic });
      }
    }
    await dispatch("refreshActiveSessions");
  },
  /** Returns how many saved connections could not be read, 0 when the wallet was closed meanwhile. */
  async enableWc1({ commit }): Promise<number> {
    const session = currentWalletSession();
    const unreadable = await wc.restore();
    if (session !== currentWalletSession()) return 0;
    commit("setWc1Enabled", true);
    return unreadable;
  },
  async rejectSession({ commit, state }, payload: RejectSessionPayload) {
    const { web3wallet } = state;
    if (!web3wallet) {
      throw new Error("WalletConnect session is not initialized");
    }
    const requestId = ensureNumericId(payload.id);
    try {
      await web3wallet.rejectSession({
        id: requestId,
        reason: {
          message: "User rejected methods.",
          code: 5002,
        },
      });
    } finally {
      commit("removeSessionProposal", payload.id);
    }
  },
  async connectUri({ state, rootState }, { uri }: ConnectUriPayload) {
    const { version } = parseUri(uri);
    const last = rootState.wallet.lastActiveAccount;
    if (version === 1) {
      wc.createConnector(uri, last);
      return;
    }

    const { web3wallet } = state;
    if (!web3wallet) {
      throw new Error("WalletConnect session is not initialized");
    }

    try {
      await web3wallet.pair({ uri, activatePairing: true });
    } catch (err) {
      console.error("unable to pair", err);
    }
  },
  async sendResult({ commit, state, rootState }, { data }: RequestPayload) {
    if (String(data.ver) !== "2") {
      await wc.acceptRequest(data.id);
      return;
    }

    const { web3wallet } = state;
    if (!web3wallet) {
      throw new Error("WalletConnect session is not initialized");
    }

    const signedMap: SignedTxnMap =
      (
        rootState.signer as {
          signed?: SignedTxnMap;
        }
      ).signed ?? {};

    const signedTxns = data.transactions.map((item) => {
      try {
        const txnBuffer = Buffer.from(item.txnB64, "base64");
        const decodedTx = algosdk.decodeUnsignedTransaction(txnBuffer);
        const txId = decodedTx.txID();
        const signedUint8 = signedMap[txId];
        if (!signedUint8) {
          console.error(`Tx with id ${txId} has not been signed yet, skipped`);
          return null;
        }
        return Buffer.from(signedUint8).toString("base64");
      } catch (error) {
        console.error("Failed to encode signed txn", error);
        return null;
      }
    });

    const response = {
      id: ensureNumericId(data.id),
      result: signedTxns,
      jsonrpc: "2.0",
    };

    await web3wallet.respondSessionRequest({
      topic: data.topic,
      response,
    });

    commit("signer/forgetSigned", requestTxIds([data]), { root: true });
    commit("removeRequest", data.id);
  },
  async cancelRequest({ commit, state }, { data }: RequestPayload) {
    if (String(data.ver) !== "2") {
      await wc.rejectRequest(data.id);
      commit("removeRequest", data.id);
      return;
    }

    const { web3wallet } = state;
    if (!web3wallet) {
      throw new Error("WalletConnect session is not initialized");
    }

    const response = {
      id: ensureNumericId(data.id),
      jsonrpc: "2.0",
      error: {
        code: 5000,
        message: "User rejected.",
      },
    };

    try {
      await web3wallet.respondSessionRequest({
        topic: data.topic,
        response,
      });
    } finally {
      // The request is gone whether or not the dApp could be told: so are its signatures.
      commit("signer/forgetSigned", requestTxIds([data]), { root: true });
      commit("removeRequest", data.id);
    }
  },
  async signSignDataItem(
    { commit, dispatch, state },
    { requestId, index }: SignDataItemPayload
  ) {
    const request = state.signDataRequests.find(
      (r) => String(r.id) === String(requestId)
    );
    const item = request?.items.find((i) => i.index === index);
    if (!item) {
      throw new Error("Sign data request item was not found");
    }
    if (!item.domainValid) {
      throw new Error(
        "authenticatorData does not match the requesting domain — refusing to sign."
      );
    }
    // AW-2026-044 / AW-2026-046: resolve the request's actual session so the
    // signer action can check the claimed domain and signer account against
    // it, rather than trusting values the DApp put in the request itself.
    const { web3wallet } = state;
    const session = web3wallet
      ? web3wallet.getActiveSessions()[request!.topic]
      : undefined;
    const sessionOrigin = session?.peer?.metadata?.url;
    const approvedAccounts = (
      session?.namespaces?.algorand?.accounts ?? []
    ).map((entry: string) => entry.split(":").pop());
    const signature: Uint8Array = await dispatch(
      "signer/signArc60Data",
      {
        from: item.signer,
        data: new Uint8Array(Buffer.from(item.data, "base64")),
        authenticatorData: new Uint8Array(
          Buffer.from(item.authenticatorData, "base64")
        ),
        domain: item.domain,
        sessionOrigin,
        approvedAccounts,
      },
      { root: true }
    );
    commit("setSignDataItemSignature", {
      requestId,
      index,
      signature: bytesToBase64(signature),
    });
  },
  async sendSignDataResult(
    { commit, state },
    { data }: SignDataRequestPayload
  ) {
    const { web3wallet } = state;
    if (!web3wallet) {
      throw new Error("WalletConnect session is not initialized");
    }

    const result = data.items.map((item) => {
      if (!item.signature) {
        console.error(`Sign data item ${item.index} has not been signed yet, skipped`);
        return null;
      }
      return { signature: item.signature };
    });

    const response = {
      id: ensureNumericId(data.id),
      result,
      jsonrpc: "2.0",
    };

    await web3wallet.respondSessionRequest({
      topic: data.topic,
      response,
    });

    commit("removeSignDataRequest", data.id);
  },
  /**
   * Tears down the live WalletKit/Core instance and wipes every piece of
   * in-memory WalletConnect state. Must run on logout (and before a
   * different wallet is opened) — otherwise the already-initialized
   * WalletKit instance keeps the previous wallet's sessions/pairings/keys
   * cached in memory even after `state.wallet.wc` (its on-disk storage) is
   * swapped for the newly opened wallet's own blob, since WalletKit only
   * reads storage once at `init()` time. That desync is what made
   * WalletConnect "unavailable" after logout+login: the Connect page only
   * gates its Enable button on `state.wc.web3wallet` being null, so a
   * stale, never-cleared instance skipped re-init entirely.
   */
  async reset({ commit }) {
    // Commit the reset unconditionally and first: state must be wiped even
    // if best-effort teardown below throws or (worse) hangs on a network
    // call, since a stuck relay-close must never block logout / leave the
    // stale instance sitting in state.
    commit("reset");
    sessions.closeAll();
  },
  async cancelSignDataRequest(
    { commit, state },
    { data }: SignDataRequestPayload
  ) {
    const { web3wallet } = state;
    if (!web3wallet) {
      throw new Error("WalletConnect session is not initialized");
    }

    const response = {
      id: ensureNumericId(data.id),
      jsonrpc: "2.0",
      error: {
        code: 5000,
        message: "User rejected.",
      },
    };

    try {
      await web3wallet.respondSessionRequest({
        topic: data.topic,
        response,
      });
    } finally {
      commit("removeSignDataRequest", data.id);
    }
  },
};

export default {
  namespaced: true,
  state,
  mutations,
  actions,
};
