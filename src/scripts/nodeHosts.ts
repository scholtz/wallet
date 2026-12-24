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
 * `undefined` when the network defines no node at all (e.g. a custom one): the user's own hosts
 * and tokens then stay together, unchanged.
 */
export function hostsForNetworkSwitch(next: NetworkHosts): Required<NetworkHosts> | undefined {
  if (!next.algod && !next.indexer) return undefined;
  return {
    algod: next.algod,
    participation: next.participation,
    indexer: next.indexer,
    algodToken: next.algodToken || PUBLIC_NODE_TOKEN,
    participationToken: next.participationToken || PUBLIC_NODE_TOKEN,
    indexerToken: next.indexerToken || PUBLIC_NODE_TOKEN,
  };
}
