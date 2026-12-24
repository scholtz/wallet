/**
 * Pure helpers for persisting the wallet record (kept free of runtime imports so they are
 * unit-testable under Node).
 */

/** The fields `wallet/openWallet` reads back; nothing else belongs in an encrypted blob. */
export interface PersistableWallet<A extends { addr: string }> {
  privateAccounts: A[];
  lastPayTo: string;
  lastActiveAccount: string;
  wc: Record<string, string>;
}

/** Key bytes as held in memory, or what JSON made of them (`{"0": 1, "1": 2, ...}`). */
export type StoredKeyBytes = Uint8Array | number[] | Record<string, number>;

/** The fields that let an account sign; a watch-only entry has none of them. */
export interface SigningMaterialLike {
  addr: string;
  type?: string;
  sk?: StoredKeyBytes;
  params?: object;
  hdMnemonic?: string;
  falconMnemonic?: string;
  falconPrivateKey?: StoredKeyBytes;
}

/** A watch-only entry: an address with no key, type or multisig parameters of its own. */
export const isWatchOnlyAccount = (account: SigningMaterialLike): boolean =>
  !account.type &&
  !account.sk &&
  !account.params &&
  !account.hdMnemonic &&
  !account.falconMnemonic &&
  !account.falconPrivateKey;

/** Whether there are key bytes, in whichever form they are stored (AW-2026-129). */
export const hasKeyBytes = (value: StoredKeyBytes | undefined): boolean =>
  !!value && typeof value === "object" && Object.keys(value).length > 0;

/** Key bytes as a `Uint8Array`, whether or not they went through JSON (AW-2026-128). */
export const toKeyBytes = (value: StoredKeyBytes): Uint8Array =>
  value instanceof Uint8Array ? value : Uint8Array.from(Object.values(value));

/**
 * Turns the key fields of an account read back from the encrypted record into `Uint8Array`s, in
 * place: JSON stores a byte array as a plain object, which has no `length` and which
 * `new Uint8Array(...)` silently reads as empty (AW-2026-128).
 */
export function restoreKeyBytes(account: {
  sk?: StoredKeyBytes;
  falconPublicKey?: StoredKeyBytes;
  falconPrivateKey?: StoredKeyBytes;
}): void {
  for (const field of ["sk", "falconPublicKey", "falconPrivateKey"] as const) {
    const value = account[field];
    if (value && typeof value === "object") account[field] = toKeyBytes(value);
  }
}

/**
 * Merge this tab's accounts with the persisted ones so a stale tab neither erases an account
 * another tab created nor resurrects one another tab deleted (AW-2026-059). `known` is the set of
 * addresses this tab has already seen in the persisted record (loaded or saved):
 * - persisted, not in memory, not in `known`: added elsewhere, kept;
 * - in memory and in `known` but no longer persisted: deleted elsewhere, dropped;
 * - in memory, never persisted: new in this tab, kept.
 * This tab's copy wins for accounts present on both sides (AW-2026-073, accepted: what a stale
 * save can undo is newer metadata such as a name, a hidden flag or the cached rekey data, which
 * `wallet/syncAccountSigner` refreshes). The one exception is a watch-only copy: it never replaces
 * a persisted one that can sign, because another tab imported the key meanwhile (AW-2026-130).
 * `deletedWatchOnly` are the watch-only entries this tab is deleting: deleting needs no password for
 * them, so one whose key another tab imported meanwhile is kept instead of losing the key.
 * A persisted list that is empty is not trusted for dropping: a stale tab then re-adds accounts
 * another tab deleted. That is deliberate: losing a key the user still needs is worse than
 * a deleted one lingering until they delete it again. Legacy persisted entries whose
 * address is not a string cannot be compared and are ignored (openWallet normalized them).
 */
export function mergePrivateAccounts<A extends SigningMaterialLike>(
  memory: A[],
  persisted: A[] | undefined,
  known: ReadonlySet<string>,
  deletedWatchOnly: ReadonlySet<string> = new Set(),
): A[] {
  if (!Array.isArray(persisted)) return memory;
  // Corrupt entries (null, primitives) cannot be compared and are ignored.
  const readable = persisted.filter((a) => typeof a === "object" && a !== null);
  const hadCorrupt = readable.length !== persisted.length;
  persisted = readable;
  const persistedAddrs = new Set(
    persisted.map((a) => a.addr).filter((addr) => typeof addr === "string"),
  );
  // Dropping is only trusted when the persisted list is readable and non-empty.
  const trustworthy =
    !hadCorrupt &&
    persisted.length > 0 &&
    persisted.every((a) => typeof a.addr === "string");
  const kept = trustworthy
    ? memory.filter((a) => !(known.has(a.addr) && !persistedAddrs.has(a.addr)))
    : memory;
  const signable = new Map(
    persisted.filter((a) => !isWatchOnlyAccount(a)).map((a) => [a.addr, a] as const),
  );
  let upgraded = false;
  const current = kept.map((a) => {
    const stored = isWatchOnlyAccount(a) ? signable.get(a.addr) : undefined;
    if (!stored) return a;
    upgraded = true;
    return stored;
  });
  const have = new Set(kept.map((a) => a.addr));
  const added = persisted.filter(
    (a) =>
      typeof a.addr === "string" &&
      !have.has(a.addr) &&
      (!known.has(a.addr) || (deletedWatchOnly.has(a.addr) && signable.has(a.addr))),
  );
  return kept.length === memory.length && added.length === 0 && !upgraded
    ? memory
    : [...current, ...added];
}

/**
 * JSON for the encrypted wallet blob: an allow-list of what is read back on open, so the
 * wrapped session password, the open flag and the clock never enter a ciphertext
 * (AW-2026-061 / -066).
 */
export function serializePersistedWallet<A extends { addr: string }>(
  wallet: PersistableWallet<A>,
  override: { wc?: Record<string, string>; privateAccounts?: A[] } = {},
): string {
  const data: PersistableWallet<A> = {
    privateAccounts: override.privateAccounts ?? wallet.privateAccounts,
    lastPayTo: wallet.lastPayTo,
    lastActiveAccount: wallet.lastActiveAccount,
    wc: override.wc ?? wallet.wc ?? {},
  };
  return JSON.stringify(data, (_key, value) =>
    typeof value === "bigint" ? value.toString() : value,
  );
}

export const MIN_PASSWORD_LENGTH = 8;

/** Why a new wallet password is not acceptable; `undefined` when it is (AW-2026-066). */
export function validateNewPassword(
  pass: string,
): "empty" | "too_short" | undefined {
  if (!pass || pass.trim().length === 0) return "empty";
  if (pass.length < MIN_PASSWORD_LENGTH) return "too_short";
  return undefined;
}

/**
 * Removes the account with this address in place and reports whether one was found. Matching is
 * by address only: the name is a mutable label, and `splice(-1, 1)` on a miss would silently delete
 * the wallet's last account together with its key (AW-2026-079).
 */
export function removeAccountByAddr<A extends { addr: string }>(
  accounts: A[],
  addr: string,
): boolean {
  // Every copy: a wallet that already holds duplicates (imported twice before AW-2026-089) must
  // not keep a key behind after the user deleted the account.
  let removed = false;
  for (let index = accounts.length - 1; index >= 0; index--) {
    if (accounts[index].addr === addr) {
      accounts.splice(index, 1);
      removed = true;
    }
  }
  return removed;
}

/** Largest wallet backup file accepted on import. Real blobs are a few kB to a few hundred kB. */
export const MAX_WALLET_IMPORT_BYTES = 10 * 1024 * 1024;

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
// Sizes `encryptWalletData` writes (walletCrypto.ts) and the most PBKDF2 iterations an import may
// ask for: an absurd count would freeze the tab on unlock.
const WALLET_SALT_BYTES = 16;
const WALLET_IV_BYTES = 12;
const AES_GCM_TAG_BYTES = 16;
// "Salted__" + 8 byte salt + at least one 16 byte AES block, base64 encoded.
const MIN_LEGACY_BLOB_LENGTH = 44;
const MIN_WALLET_PBKDF2_ITERATIONS = 100_000;
const MAX_WALLET_PBKDF2_ITERATIONS = 2_000_000;

const base64ByteLength = (value: string): number =>
  Math.floor((value.length * 3) / 4) - (value.match(/=+$/)?.[0].length ?? 0);
// Every CryptoJS passphrase-encrypted string is base64 of "Salted__" + salt + data.
const LEGACY_PREFIX = "U2FsdGVkX1";

/**
 * Checks that an uploaded wallet backup looks like something `wallet/openWallet` can decrypt: the
 * AWEv1 envelope `AWEv1.<iterations>.<salt>.<iv>.<ciphertext>` or a legacy CryptoJS base64
 * string, within the size cap. Returns the trimmed blob to store, or the reason it was refused
 * (AW-2026-078). It cannot prove the password fits; it only rejects non-wallet files early.
 */
export function validateWalletBlob(
  data: string,
): { ok: true; data: string } | { ok: false; reason: "too_large" | "invalid" } {
  if (data.length > MAX_WALLET_IMPORT_BYTES) {
    return { ok: false, reason: "too_large" };
  }
  const blob = data.trim();
  const parts = blob.split(".");
  if (parts[0] === "AWEv1") {
    const [, iterations, salt, iv, ciphertext] = parts;
    const valid =
      parts.length === 5 &&
      /^[1-9][0-9]{0,8}$/.test(iterations) &&
      Number(iterations) >= MIN_WALLET_PBKDF2_ITERATIONS &&
      Number(iterations) <= MAX_WALLET_PBKDF2_ITERATIONS &&
      [salt, iv, ciphertext].every((p) => BASE64_PATTERN.test(p)) &&
      base64ByteLength(salt) === WALLET_SALT_BYTES &&
      base64ByteLength(iv) === WALLET_IV_BYTES &&
      base64ByteLength(ciphertext) >= AES_GCM_TAG_BYTES;
    return valid ? { ok: true, data: blob } : { ok: false, reason: "invalid" };
  }
  if (
    blob.startsWith(LEGACY_PREFIX) &&
    blob.length >= MIN_LEGACY_BLOB_LENGTH &&
    BASE64_PATTERN.test(blob)
  ) {
    return { ok: true, data: blob };
  }
  return { ok: false, reason: "invalid" };
}

/** The fields of an account that decide whether deleting it destroys a secret (AW-2026-119). */
export interface DeletableAccountLike {
  addr: string;
  sk?: StoredKeyBytes;
  hdMnemonic?: string;
  hdRootAddr?: string;
  falconMnemonic?: string;
  falconPrivateKey?: StoredKeyBytes;
}

/** Whether the account stores its own key material (deleting it loses the only local copy). */
export function accountHoldsSecret(account: DeletableAccountLike): boolean {
  return !!(
    hasKeyBytes(account.sk) ||
    account.hdMnemonic ||
    account.falconMnemonic ||
    hasKeyBytes(account.falconPrivateKey)
  );
}

/**
 * Why an account may not be deleted right now, or `undefined`. An HD root holds the only copy of
 * the mnemonic its derived accounts are re-derived from at signing time: deleting it first would
 * leave them listed but unable to sign or export.
 */
export function accountDeletionBlocker(
  accounts: DeletableAccountLike[],
  addr: string,
): "hd_children" | undefined {
  const account = accounts.find((a) => a.addr === addr);
  if (!account?.hdMnemonic) return undefined;
  return accounts.some((a) => a.addr !== addr && a.hdRootAddr === addr) ? "hd_children" : undefined;
}
