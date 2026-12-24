/**
 * Counts the times a wallet was closed in this tab. Work that started in one session (a save waits
 * for the database and the key derivation, a pairing waits for the user) must not write its result
 * into the next one, or put decrypted accounts back into a locked wallet (AW-2026-131): read the
 * number before the first await and compare it after the last.
 */
let session = 0;

export const currentWalletSession = (): number => session;

/** Called by `wallet.ts` together with the `logout` commit. */
export const nextWalletSession = (): void => {
  session++;
};

/** Refuses to continue work started for a wallet that was closed meanwhile. */
export const assertSameWalletSession = (started: number): void => {
  if (started !== session) {
    throw new Error("The wallet was closed in the meantime.");
  }
};
