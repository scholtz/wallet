import { Buffer } from "buffer";
import type { ActionTree, MutationTree } from "vuex";
import type { RootState } from "./index";
import type { GenesisNetwork, ProviderEntry } from "./publicData";
import {
  getWalletBrandName,
  getWalletBrandUrl,
  getWalletLogo,
} from "@/scripts/branding";
import {
  PUBLIC_NODE_TOKEN,
  hostsForNetworkSwitch,
  type NetworkHosts,
} from "@/scripts/nodeHosts";

export interface WalletConnectMetadata {
  name: string;
  description: string;
  url: string;
  icons: string[];
}

export interface AssetProfileRule {
  id: string; // uuid
  accountAddr?: string; // undefined = matches any account
  assetId?: string; // undefined = matches any asset
  assetType?: "Native" | "ASA" | "ARC200"; // set together with assetId
}

export interface AssetProfile {
  id: string; // uuid
  name: string;
  mode: "blacklist" | "whitelist";
  rules: AssetProfileRule[];
}

/**
 * Outcome of `config/setEnv`. "superseded": another network was chosen while the nodes were looked
 * up. "unavailable": no public node of the network is known, so nothing was changed.
 */
export type EnvSwitchResult = "applied" | "superseded" | "unavailable";

/** Outcome of `config/switchEnvFromLink`. */
export type LinkNetworkResult = "applied" | "refused" | "superseded";

export interface ConfigState {
  debug: boolean;
  LOGO: string;
  env: string;
  envName: string;
  tokenSymbol: string;
  algod: string;
  participation: string;
  indexer: string;
  algodToken: string;
  participationToken: string;
  indexerToken: string;
  twoFactorServer: string;
  walletConnectProjectId: string;
  walletConnectMetadata: WalletConnectMetadata;
  languages: string[];
  noredirect: boolean;
  dev: boolean;
  deflex: string;
  language: string;
  theme: string;
  multiaccountOps: boolean;
  stageRouterEnabled: boolean;
  assetProfiles: AssetProfile[];
  activeAssetProfileId: string;
}

export interface RemoteConfig
  extends Partial<Omit<ConfigState, "walletConnectMetadata">> {
  walletConnectMetadata?: Partial<WalletConnectMetadata>;
  d?: string;
  languages?: string[];
}

export interface SetHostsPayload {
  env?: string;
  envName?: string;
  tokenSymbol?: string;
  algod?: string;
  participation?: string;
  indexer?: string;
  algodToken?: string;
  participationToken?: string;
  indexerToken?: string;
}

const state = (): ConfigState => ({
  debug: false,
  LOGO: getWalletLogo(),
  env: "mainnet-v1.0",
  envName: "Mainnet",
  tokenSymbol: "Algo",
  algod: "https://mainnet-api.algonode.cloud",
  participation: "",
  indexer: "https://mainnet-idx.algonode.cloud",
  algodToken: PUBLIC_NODE_TOKEN,
  participationToken: PUBLIC_NODE_TOKEN,
  indexerToken: PUBLIC_NODE_TOKEN,
  twoFactorServer: "",
  walletConnectProjectId: "372941d972266817e1a8d1e403769ac0",
  walletConnectMetadata: {
    name: getWalletBrandName(),
    description: "Open source community algorand wallet",
    url: getWalletBrandUrl(),
    icons: [],
  },
  languages: ["en", "hu", "it", "nl", "sk", "cs", "es", "tr"],
  noredirect: false,
  dev: false,
  deflex: "",
  language: "en-US",
  theme: "",
  multiaccountOps: false,
  stageRouterEnabled: false,
  assetProfiles: [],
  activeAssetProfileId: "",
});

const methodsToDisable = ["log", "debug", "warn", "info"] as const;

const disableConsoleLogs = (): void => {
  if (!window.console) {
    (window as Window & { console: Console }).console = {} as Console;
  }
   
  // lib.dom's Console type has no index signature and each method
  // (log/debug/warn/info) has its own overloaded signature, so a generic
  // "replace this method with a no-op" loop can't be typed against Console
  // itself - this reinterprets it structurally as a plain string-keyed
  // function map instead.
  const consoleAny = window.console as unknown as Record<
    string,
    (...args: unknown[]) => void
  >;
   
  methodsToDisable.forEach((method) => {
    consoleAny[method] = (...args: unknown[]) => {
      void args;
    };
  });
};

const mutations: MutationTree<ConfigState> = {
  setDev(currentState, value: boolean) {
    localStorage.setItem("dev", String(value));
    currentState.dev = value;
  },
  setMultiaccountOps(currentState, value: boolean) {
    localStorage.setItem("multiaccountOps", String(value));
    currentState.multiaccountOps = value;
  },
  setStageRouterEnabled(currentState, value: boolean) {
    localStorage.setItem("stageRouterEnabled", String(value));
    currentState.stageRouterEnabled = value;
  },
  setAssetProfiles(currentState, value: AssetProfile[]) {
    localStorage.setItem("assetProfiles", JSON.stringify(value));
    currentState.assetProfiles = value;
  },
  setActiveAssetProfileId(currentState, value: string) {
    localStorage.setItem("activeAssetProfileId", value);
    currentState.activeAssetProfileId = value;
  },
  setTheme(currentState, value?: string) {
    let resolved = value ?? localStorage.getItem("lastTheme") ?? undefined;
    if (!resolved) {
      resolved =
        window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    }
    currentState.theme = resolved;
  },
  setConfig(currentState, value: RemoteConfig) {
    const removeConsoleLogs = !value.debug;

    console.info(`Welcome to ${getWalletBrandName()}`);
    if (removeConsoleLogs) {
      console.info("Logs has been removed in production environment");
      disableConsoleLogs();
    }

    if (value.walletConnectProjectId) {
      currentState.walletConnectProjectId = value.walletConnectProjectId;
    }
    if (value.walletConnectMetadata) {
      currentState.walletConnectMetadata = {
        ...currentState.walletConnectMetadata,
        ...value.walletConnectMetadata,
      };
    }
    if (value.LOGO) {
      currentState.LOGO = value.LOGO;
    }
    if (value.algod) {
      currentState.algod = value.algod;
    }
    if (value.participation) {
      currentState.participation = value.participation;
    }
    if (value.languages) {
      currentState.languages = value.languages;
    }
    if (value.indexer) {
      currentState.indexer = value.indexer;
    }
    if (value.algodToken) {
      currentState.algodToken = value.algodToken;
    }
    if (value.participationToken) {
      currentState.participationToken = value.participationToken;
    }
    if (value.indexerToken) {
      currentState.indexerToken = value.indexerToken;
    }
    if (value.d) {
      currentState.deflex = Buffer.from(value.d, "hex").toString("utf8");
    }
    const dev = localStorage.getItem("dev");
    if (dev && dev !== "false") {
      currentState.dev = true;
    }
    const multiaccountOps = localStorage.getItem("multiaccountOps");
    if (multiaccountOps && multiaccountOps !== "false") {
      currentState.multiaccountOps = true;
    }
    const stageRouterEnabled = localStorage.getItem("stageRouterEnabled");
    if (stageRouterEnabled && stageRouterEnabled !== "false") {
      currentState.stageRouterEnabled = true;
    }
    const algodHost = localStorage.getItem("algodHost");
    // An empty value is stored when the selected network has no such host. It must not fall back to
    // the default network's one after a reload (AW-2026-134).
    if (algodHost !== null) {
      currentState.algod = algodHost;
    }
    const env = localStorage.getItem("env");
    if (env) {
      currentState.env = env;
    }
    const envName = localStorage.getItem("envName");
    if (envName) {
      currentState.envName = envName;
    }

    const tokenSymbol = localStorage.getItem("tokenSymbol");
    if (tokenSymbol) {
      currentState.tokenSymbol = tokenSymbol;
    }

    const participationHost = localStorage.getItem("participationHost");
    if (participationHost !== null) {
      currentState.participation = participationHost;
    }
    const indexerHost = localStorage.getItem("indexerHost");
    if (indexerHost !== null) {
      currentState.indexer = indexerHost;
    }

    const algodToken = localStorage.getItem("algodToken");
    if (algodToken) {
      currentState.algodToken = algodToken;
    }
    const participationToken = localStorage.getItem("participationToken");
    if (participationToken) {
      currentState.participationToken = participationToken;
    }
    const indexerToken = localStorage.getItem("indexerToken");
    if (indexerToken) {
      currentState.indexerToken = indexerToken;
    }
    const assetProfilesRaw = localStorage.getItem("assetProfiles");
    if (assetProfilesRaw) {
      try {
        const parsed = JSON.parse(assetProfilesRaw);
        if (Array.isArray(parsed)) {
          currentState.assetProfiles = parsed as AssetProfile[];
        }
      } catch (e) {
        console.error("Failed to parse assetProfiles", e);
      }
    }
    const activeAssetProfileId = localStorage.getItem("activeAssetProfileId");
    if (activeAssetProfileId) {
      currentState.activeAssetProfileId = activeAssetProfileId;
    }
  },
  setHosts(currentState, payload: SetHostsPayload) {
    const {
      env,
      envName,
      tokenSymbol,
      algod,
      participation,
      indexer,
      algodToken,
      participationToken,
      indexerToken,
    } = payload;
    if (env) {
      currentState.env = env;
      localStorage.setItem("env", env);
    }
    if (envName) {
      currentState.envName = envName;
      localStorage.setItem("envName", envName);
    }
    if (tokenSymbol) {
      currentState.tokenSymbol = tokenSymbol;
      localStorage.setItem("tokenSymbol", tokenSymbol);
    }
    if (algod) {
      currentState.algod = algod;
      localStorage.setItem("algodHost", algod);
    }
    if (participation) {
      currentState.participation = participation;
      localStorage.setItem("participationHost", participation);
    }
    if (indexer) {
      currentState.indexer = indexer;
      localStorage.setItem("indexerHost", indexer);
    }
    if (algodToken) {
      currentState.algodToken = algodToken;
      localStorage.setItem("algodToken", algodToken);
    }
    if (participationToken) {
      currentState.participationToken = participationToken;
      localStorage.setItem("participationToken", participationToken);
    }
    if (indexerToken) {
      currentState.indexerToken = indexerToken;
      localStorage.setItem("indexerToken", indexerToken);
    }
  },
  /** Replaces every host and token at once, including with an empty one (AW-2026-134). */
  replaceHosts(currentState, hosts: Required<NetworkHosts>) {
    currentState.algod = hosts.algod;
    currentState.participation = hosts.participation;
    currentState.indexer = hosts.indexer;
    currentState.algodToken = hosts.algodToken;
    currentState.participationToken = hosts.participationToken;
    currentState.indexerToken = hosts.indexerToken;
    localStorage.setItem("algodHost", hosts.algod);
    localStorage.setItem("participationHost", hosts.participation);
    localStorage.setItem("indexerHost", hosts.indexer);
    localStorage.setItem("algodToken", hosts.algodToken);
    localStorage.setItem("participationToken", hosts.participationToken);
    localStorage.setItem("indexerToken", hosts.indexerToken);
  },
  setLanguage(currentState, value: string) {
    currentState.language = value;
    localStorage.setItem("lang", value);
  },
  setNoRedirect(currentState) {
    currentState.noredirect = true;
  },
};

interface EnvPayload {
  env: string;
  /** Do nothing when hosts are stored by the time the nodes are known. */
  onlyIfUnset?: boolean;
}

interface SetDevPayload {
  dev: boolean;
}

interface NetworkPreset {
  aliases: string[];
  env: string;
  envName: string;
  algod: string;
  participation: string;
  indexer: string;
  algodToken?: string;
  participationToken?: string;
  indexerToken?: string;
}

// Predefined fallback endpoints, used when the public network/provider data
// (fetched from AlgorandPublicData) hasn't loaded yet or has no entry for a
// network. `env` here is the canonical network id — it must match the
// `network` field used by the public genesis list so that a network switch
// looks identical whether it was resolved from public data or from here.
const NETWORK_PRESETS: NetworkPreset[] = [
  {
    aliases: ["mainnet", "mainnet-v1.0"],
    env: "mainnet-v1.0",
    envName: "Mainnet",
    algod: "https://mainnet-api.4160.nodely.dev",
    participation: "https://kmd.h2.a-wallet.net",
    indexer: "https://mainnet-idx.4160.nodely.dev",
  },
  {
    aliases: ["aramidmain", "aramidmain-v1.0"],
    env: "aramidmain-v1.0",
    envName: "Aramid Mainnet",
    algod: "https://aramidmain-algod-public.de.nodes.biatec.io",
    participation: "https://aramidmain-participation-1.de.biatec.io",
    indexer: "https://aramid-indexer-public.de.nodes.biatec.io",
    algodToken:
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    participationToken:
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    indexerToken:
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  },
  {
    aliases: ["voi", "voimain", "voimain-v1", "voimain-v1.0"],
    env: "voimain-v1.0",
    envName: "Voi Mainnet",
    algod: "https://mainnet-api.voi.nodely.dev",
    participation: "https://voimain-participation-1.de.biatec.io",
    indexer: "https://mainnet-idx.voi.nodely.dev",
  },
  {
    aliases: ["testnet", "testnet-v1.0"],
    env: "testnet-v1.0",
    envName: "Testnet",
    algod: "https://testnet-api.4160.nodely.dev",
    participation: "",
    indexer: "https://testnet-idx.4160.nodely.dev",
  },
  {
    aliases: ["devnet"],
    env: "devnet",
    envName: "Devnet",
    algod: "http://localhost:4180",
    participation: "",
    indexer: "http://localhost:8980",
    algodToken:
      "c87f5580d7a866317b4bfe9e8b8d1dda955636ccebfa88c12b414db208dd9705",
    indexerToken: "reach-devnet",
  },
  {
    aliases: ["sandbox", "sandnet-v1"],
    env: "sandnet-v1",
    envName: "Sandbox",
    algod: "http://localhost:4001",
    participation: "",
    indexer: "http://localhost:8980",
    algodToken:
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    participationToken:
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    indexerToken:
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  },
];

const findPreset = (env: string): NetworkPreset | undefined =>
  NETWORK_PRESETS.find((preset) => preset.aliases.includes(env));

/** Number of the most recent `setEnv`; see there. */
let latestEnvSwitch = 0;

const firstAvailable = (list: ProviderEntry[]): ProviderEntry | undefined =>
  list.find((entry) => !entry.registrationRequired);

const actions: ActionTree<ConfigState, RootState> = {
  async setHosts(
    { commit, state },
    payload: SetHostsPayload & { env?: string },
  ) {
    let tokenSymbol = state.tokenSymbol;
    const { env } = payload;
    // The user's own nodes: a network switch still looking up its nodes must not replace them.
    if (env === "custom") latestEnvSwitch++;
    if (env === "mainnet" || env === "mainnet-v1.0") {
      tokenSymbol = "Algo";
    } else if (env === "aramidmain" || env === "aramidmain-v1.0") {
      tokenSymbol = "aAlgo";
    } else if (
      env === "voi" ||
      env === "voimain" ||
      env === "voimain-v1" ||
      env === "voimain-v1.0"
    ) {
      tokenSymbol = "Voi";
    } else if (env === "testnet" || env === "testnet-v1.0") {
      tokenSymbol = "Algo";
    } else if (env === "devnet") {
      tokenSymbol = "Algo";
    } else if (env === "sandbox" || env === "sandnet-v1") {
      tokenSymbol = "Algo";
    }

    // The in-memory asset metadata (decimals, name, unit) is looked up by asset id only, so it
    // must not outlive the network / indexer it was fetched from (AW-2026-106).
    commit("indexer/clearAssets", undefined, { root: true });
    commit("setHosts", {
      ...payload,
      tokenSymbol,
    });
  },
  async setLanguage({ commit }, value: string) {
    commit("setLanguage", value);
  },
  // Resolves a network switch (from either the navbar quick-switch or the
  // Settings page) to concrete host/token values, always preferring the
  // first non-registration-required provider from the public network data
  // (scholtz/AlgorandPublicData) over the hardcoded NETWORK_PRESETS fallback.
  // `env` is normalized to the canonical genesis network id (e.g.
  // "mainnet-v1.0") so it's consistent everywhere env is used as a cache key
  // (wallet.ts per-network account data, the Settings network Select, etc.)
  // regardless of which alias was passed in.
  /**
   * Picks the nodes of the selected network on first use. Once hosts are stored they may be the
   * user's own, so only a missing participation host is added and nothing is replaced.
   */
  async fillMissingHosts({ commit, dispatch, state }) {
    if (state.participation || !state.env) return;
    if (localStorage.getItem("algodHost") === null) {
      await dispatch("setEnv", { env: state.env, onlyIfUnset: true });
      return;
    }
    const participation = findPreset(state.env)?.participation;
    if (participation) {
      commit("setHosts", { participation, participationToken: PUBLIC_NODE_TOKEN });
    }
  },
  /** The user chose to enter their own nodes: a switch still looking up its nodes gives up. */
  cancelEnvSwitch() {
    latestEnvSwitch++;
  },
  async setEnv(
    { dispatch, commit, state },
    { env, onlyIfUnset }: EnvPayload,
  ): Promise<EnvSwitchResult> {
    // The automatic first choice never counts as newer than a switch the user started.
    const thisSwitch = onlyIfUnset ? latestEnvSwitch : ++latestEnvSwitch;
    const previousEnv = state.env;
    const preset = findPreset(env);
    const canonicalEnv = preset?.env ?? env;

    let envName = preset?.envName ?? env;
    let algod = preset?.algod ?? "";
    let participation = preset?.participation ?? "";
    let indexer = preset?.indexer ?? "";
    let algodToken = preset?.algodToken;
    let participationToken = preset?.participationToken;
    let indexerToken = preset?.indexerToken;

    const genesisList = (await dispatch(
      "publicData/getGenesisList",
      undefined,
      {
        root: true,
      },
    )) as GenesisNetwork[];
    const genesisEntry = genesisList.find((n) => n.network === canonicalEnv);

    if (genesisEntry) {
      envName = String(genesisEntry.name ?? envName);

      const algodList = (await dispatch(
        "publicData/getAlgodList",
        { chainId: canonicalEnv },
        { root: true },
      )) as ProviderEntry[];
      const bestAlgod = firstAvailable(algodList);
      if (bestAlgod) {
        algod = String(bestAlgod.host ?? bestAlgod.algodHost ?? algod);
        // The token belongs to the host: never keep the preset's one for another provider.
        algodToken = bestAlgod.token ? String(bestAlgod.token) : undefined;
      }

      const participationList = (await dispatch(
        "publicData/getParticipationList",
        { chainId: canonicalEnv },
        { root: true },
      )) as ProviderEntry[];
      const bestParticipation = firstAvailable(participationList);
      if (bestParticipation) {
        participation = String(
          bestParticipation.host ??
            bestParticipation.participationHost ??
            participation,
        );
        participationToken = bestParticipation.token
          ? String(bestParticipation.token)
          : undefined;
      }

      const indexerList = (await dispatch(
        "publicData/getIndexerList",
        { chainId: canonicalEnv },
        { root: true },
      )) as ProviderEntry[];
      const bestIndexer = firstAvailable(indexerList);
      if (bestIndexer) {
        indexer = String(
          bestIndexer.host ?? bestIndexer.indexerHost ?? indexer,
        );
        indexerToken = bestIndexer.token ? String(bestIndexer.token) : undefined;
      }
    }

    // The lists above are downloaded: a slower, older switch must not undo a newer one, and the
    // automatic first choice must not replace hosts the user entered meanwhile.
    if (thisSwitch !== latestEnvSwitch) return "superseded";
    if (onlyIfUnset && localStorage.getItem("algodHost") !== null) return "superseded";

    // Hosts and tokens first: with the new network name but the old hosts a request could still
    // reach the previous node.
    const hosts = hostsForNetworkSwitch({
      algod,
      participation,
      indexer,
      algodToken,
      participationToken,
      indexerToken,
    });
    // Without a node of its own the network would be shown over the previous network's node.
    if (!hosts) return "unavailable";
    commit("replaceHosts", hosts);
    await dispatch("setHosts", { env: canonicalEnv, envName });

    // A signature (or a pending unsigned tx) produced while on one network
    // must never be mistaken for "already signed" once the user has switched
    // to another - the tx it applies to is stale the moment the network
    // changes, since it embeds the previous network's genesis. See
    // signer.ts's clearSignedCache.
    if (canonicalEnv !== previousEnv) {
      commit("signer/clearSignedCache", undefined, { root: true });
    }
    return "applied";
  },
  /**
   * Applies the `network` of a payment link (AW-2026-102). Only a network the wallet knows (a
   * built-in preset or an entry of the genesis list) is accepted - any other value would keep the
   * previous network's hosts while relabelling the environment, which silently disables every
   * genesis cross-check - and a switch needs the user's explicit confirmation. "superseded": the
   * user confirmed, but picked another network while the nodes were looked up; the link's asset and
   * amount must not be applied there, but the link was not refused either.
   */
  async switchEnvFromLink(
    { dispatch, state },
    { env, confirm }: { env: string; confirm: (canonicalEnv: string) => boolean },
  ): Promise<LinkNetworkResult> {
    const preset = findPreset(env);
    let canonicalEnv = preset?.env;
    // Already on the link's network: nothing to switch, nothing to look up.
    if (env === state.env || canonicalEnv === state.env) return "applied";
    if (!canonicalEnv) {
      try {
        const genesisList = (await dispatch("publicData/getGenesisList", undefined, {
          root: true,
        })) as GenesisNetwork[];
        canonicalEnv = genesisList.find((n) => n.network === env)?.network;
      } catch (err) {
        // Offline / public data unavailable: an unverifiable network is refused.
        console.error("switchEnvFromLink: genesis list unavailable", err);
        throw err;
      }
    }
    if (!canonicalEnv) return "refused";
    if (canonicalEnv === state.env) return "applied";
    if (!confirm(canonicalEnv)) return "refused";
    const result = (await dispatch("setEnv", { env: canonicalEnv })) as EnvSwitchResult;
    // Possibly only a failed download of the node lists, so the link may be tried again.
    if (result === "unavailable") throw new Error(`No public node is known for ${canonicalEnv}`);
    return state.env === canonicalEnv ? "applied" : "superseded";
  },
  async setNoRedirect({ commit }) {
    commit("setNoRedirect");
  },
  async setDev({ commit }, { dev }: SetDevPayload) {
    commit("setDev", dev);
  },
  async setMultiaccountOps({ commit }, value: boolean) {
    commit("setMultiaccountOps", value);
  },
  async setStageRouterEnabled({ commit }, value: boolean) {
    commit("setStageRouterEnabled", value);
  },
  async upsertAssetProfile({ commit, state }, profile: AssetProfile) {
    const existing = state.assetProfiles.filter((p) => p.id !== profile.id);
    commit("setAssetProfiles", [...existing, profile]);
  },
  async deleteAssetProfile({ commit, state }, id: string) {
    commit(
      "setAssetProfiles",
      state.assetProfiles.filter((p) => p.id !== id),
    );
    if (state.activeAssetProfileId === id) {
      commit("setActiveAssetProfileId", "");
    }
  },
  async setActiveAssetProfileId({ commit }, id: string) {
    commit("setActiveAssetProfileId", id);
  },
  async setTheme({ commit }, value?: string) {
    if (value) {
      localStorage.setItem("lastTheme", value);
    }
    commit("setTheme", value);
  },
  async getConfig({ dispatch, commit }) {
    try {
      const data = (await dispatch(
        "axios/get",
        {
          url: "/config.json",
          silent: true,
        },
        { root: true },
      )) as RemoteConfig | undefined;
      if (data) {
        commit("setConfig", data);
        return data;
      }
    } catch (error) {
      console.error(error);
    }
    return undefined;
  },
};

export default {
  namespaced: true,
  state,
  mutations,
  actions,
};
