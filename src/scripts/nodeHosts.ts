/**
 * Hosts and tokens to store when the user switches to another network (AW-2026-134). Each token
 * belongs to its host: once a host is replaced, the token of the previous one must not be sent to
 * it, so a network that defines no token gets the public placeholder.
 */

/** What public nodes accept; algosdk needs a non-empty token. */
export const PUBLIC_NODE_TOKEN = "a".repeat(64);

export interface NetworkHosts {
  algod: string;
  participation: string;
  indexer: string;
  algodToken?: string;
  participationToken?: string;
  indexerToken?: string;
}

/**
 * `undefined` when no node (algod) of the network is known, an indexer alone is not enough: it
 * cannot be switched to, and the present hosts and tokens stay together, unchanged.
 */
export function hostsForNetworkSwitch(next: NetworkHosts): Required<NetworkHosts> | undefined {
  if (!next.algod) return undefined;
  return {
    algod: next.algod,
    participation: next.participation,
    indexer: next.indexer,
    algodToken: next.algodToken || PUBLIC_NODE_TOKEN,
    participationToken: next.participationToken || PUBLIC_NODE_TOKEN,
    indexerToken: next.indexerToken || PUBLIC_NODE_TOKEN,
  };
}

const originOf = (host: string): string | undefined => {
  try {
    const url = new URL(host.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : undefined;
  } catch {
    return undefined;
  }
};

/** A complete http(s) address, the only thing a node client can be created with. */
export const isNodeHost = (host: string): boolean => originOf(host) !== undefined;

/**
 * The token to use after a host was changed in the settings. A listed public provider gets its
 * own; a host typed by hand keeps the present token only on the same server (a corrected path),
 * otherwise the user enters the new one afterwards.
 */
export function tokenForHost(
  providers: ReadonlyArray<{ host?: string; token?: string }>,
  change: { from: string; to: string },
  token: string,
): string {
  const provider = providers.find((p) => p.host === change.to);
  if (provider) return provider.token || PUBLIC_NODE_TOKEN;
  const origin = originOf(change.to);
  return origin !== undefined && origin === originOf(change.from) ? token : PUBLIC_NODE_TOKEN;
}
