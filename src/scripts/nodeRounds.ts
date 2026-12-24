/**
 * Sanity checks on the rounds a node suggests (AW-2026-135). A node that names a round far in the
 * future makes the wallet sign a payment that is not valid yet: it looks failed, the user pays
 * again, and the first one can be broadcast later.
 */

/** Longest validity window the protocol accepts. */
export const MAX_VALIDITY_ROUNDS = 1000n;
/** How far the node may be ahead of the indexer (about 45 minutes): indexers lag a little. */
export const MAX_ROUNDS_AHEAD_OF_INDEXER = 1000n;

export type RoundProblem = "window" | "future";

/**
 * Why the suggested rounds are not acceptable, or `undefined`. `indexerRound` is `undefined` when
 * the indexer could not be asked: only the length of the window is checked then.
 */
export function checkSuggestedRounds(
  firstValid: bigint | number,
  lastValid: bigint | number,
  indexerRound?: bigint | number,
): RoundProblem | undefined {
  const first = BigInt(firstValid);
  const last = BigInt(lastValid);
  if (last < first || last - first > MAX_VALIDITY_ROUNDS) return "window";
  if (indexerRound !== undefined && first > BigInt(indexerRound) + MAX_ROUNDS_AHEAD_OF_INDEXER) {
    return "future";
  }
  return undefined;
}
