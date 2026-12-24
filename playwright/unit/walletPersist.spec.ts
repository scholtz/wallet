// Node-only unit tests for the wallet persistence helpers (AW-2026-059 lost update,
// AW-2026-061/-066 what goes into a wallet blob, AW-2026-066 password policy).
import { test, expect } from "@playwright/test";
import {
  mergePrivateAccounts,
  removeAccountByAddr,
  validateWalletBlob,
  MAX_WALLET_IMPORT_BYTES,
  serializePersistedWallet,
  validateNewPassword,
  MIN_PASSWORD_LENGTH,
  accountHoldsSecret,
  hasKeyBytes,
  isWatchOnlyAccount,
  restoreKeyBytes,
  toKeyBytes,
  type SigningMaterialLike,
  type StoredKeyBytes,
} from "../../src/scripts/walletPersist";

const acct = (addr: string, extra: Record<string, unknown> = {}) => ({
  addr,
  name: addr,
  ...extra,
});

// AW-2026-118: deleting the last account must persist an empty list, not bring the account back.
test.describe("mergePrivateAccounts after deleting the last account", () => {
  test("an account this tab knew and deleted stays deleted", () => {
    const merged = mergePrivateAccounts([], [{ addr: "A" }], new Set(["A"]));
    expect(merged).toEqual([]);
  });

  test("an account another tab added meanwhile is still adopted", () => {
    const merged = mergePrivateAccounts([], [{ addr: "A" }, { addr: "B" }], new Set(["A"]));
    expect(merged).toEqual([{ addr: "B" }]);
  });
});

test.describe("mergePrivateAccounts while deleting a watch-only account (AW-2026-130)", () => {
  const imported = acct("A", { sk: new Uint8Array(64).fill(1) });

  test("a key another tab imported meanwhile survives the deletion", () => {
    expect(mergePrivateAccounts([], [imported], new Set(["A"]), new Set(["A"]))).toEqual([imported]);
  });
  test("an account that is still watch-only is deleted", () => {
    expect(mergePrivateAccounts([], [acct("A")], new Set(["A"]), new Set(["A"]))).toEqual([]);
  });
  test("an account deleted with its key (and the password) is deleted", () => {
    expect(mergePrivateAccounts([], [imported], new Set(["A"]))).toEqual([]);
  });
});

test.describe("mergePrivateAccounts (AW-2026-059)", () => {
  test("keeps an account another tab added since this tab loaded the wallet", () => {
    const memory = [acct("A")];
    const persisted = [acct("A"), acct("B")];
    const merged = mergePrivateAccounts(memory, persisted, new Set(["A"]));
    expect(merged.map((a) => a.addr)).toEqual(["A", "B"]);
  });

  test("an account this tab knew and removed stays removed", () => {
    const merged = mergePrivateAccounts(
      [acct("A")],
      [acct("A"), acct("B")],
      new Set(["A", "B"]),
    );
    expect(merged.map((a) => a.addr)).toEqual(["A"]);
  });

  test("this tab's copy of an account wins over the persisted one", () => {
    const merged = mergePrivateAccounts(
      [acct("A", { name: "renamed here" })],
      [acct("A", { name: "old" })],
      new Set(["A"]),
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].name).toBe("renamed here");
  });

  test("new accounts of this tab are kept and no duplicates appear", () => {
    const merged = mergePrivateAccounts(
      [acct("A"), acct("C")],
      [acct("A"), acct("B")],
      new Set(["A"]),
    );
    expect(merged.map((a) => a.addr).sort()).toEqual(["A", "B", "C"]);
  });

  test("an account another tab deleted is not written back by this tab", () => {
    const merged = mergePrivateAccounts(
      [acct("A"), acct("B")],
      [acct("A")],
      new Set(["A", "B"]),
    );
    expect(merged.map((a) => a.addr)).toEqual(["A"]);
  });

  test("a new account of this tab (never persisted) is kept even though it is absent", () => {
    const merged = mergePrivateAccounts([acct("A"), acct("N")], [acct("A")], new Set(["A"]));
    expect(merged.map((a) => a.addr)).toEqual(["A", "N"]);
  });

  test("legacy persisted entries with a non-string address are ignored, not duplicated", () => {
    const legacy = { addr: { publicKey: [1, 2, 3] } } as unknown as { addr: string };
    const merged = mergePrivateAccounts([acct("A")], [legacy, acct("A")], new Set());
    expect(merged.map((a) => a.addr)).toEqual(["A"]);
  });

  test("a legacy persisted record does not make this tab drop its known accounts", () => {
    const legacy = { addr: { publicKey: [1, 2, 3] } } as unknown as { addr: string };
    const merged = mergePrivateAccounts([acct("A")], [legacy], new Set(["A"]));
    expect(merged.map((a) => a.addr)).toEqual(["A"]);
  });

  test("an empty persisted list does not wipe this tab's accounts", () => {
    expect(mergePrivateAccounts([acct("A")], [], new Set(["A"]))).toHaveLength(1);
  });

  test("a persisted value that is not a list changes nothing instead of throwing", () => {
    const memory = [acct("A")];
    const broken = "oops" as unknown as { addr: string }[];
    expect(mergePrivateAccounts(memory, broken, new Set(["A"]))).toEqual(memory);
  });

  test("null or primitive entries in the persisted list are ignored", () => {
    const corrupt = [null, 5, acct("B")] as unknown as { addr: string }[];
    // A corrupt list is not trusted for deletions: A (known, not listed) is kept.
    const merged = mergePrivateAccounts([acct("A")], corrupt, new Set(["A"]));
    expect(merged.map((a) => a.addr)).toEqual(["A", "B"]);
  });

  test("a missing persisted list changes nothing", () => {
    const memory = [acct("A")];
    expect(mergePrivateAccounts(memory, undefined, new Set())).toEqual(memory);
  });
});

test.describe("serializePersistedWallet (AW-2026-061 / -066)", () => {
  const wallet = {
    name: "w",
    isOpen: true,
    time: 1,
    pass: "wrapped-secret",
    privateAccounts: [acct("A", { amount: 5n })],
    algodHost: ["h"],
    lastPayTo: "P",
    lastActiveAccount: "A",
    lastActiveAccountName: "n",
    transaction: undefined,
    wc: { k: "v" },
  };

  test("persists only the fields the wallet reads back", () => {
    const parsed = JSON.parse(serializePersistedWallet(wallet));
    expect(Object.keys(parsed).sort()).toEqual([
      "lastActiveAccount",
      "lastPayTo",
      "privateAccounts",
      "wc",
    ]);
  });

  test("never writes the session password, open flag or clock into the blob", () => {
    const text = serializePersistedWallet(wallet);
    expect(text).not.toContain("wrapped-secret");
    expect(text).not.toContain("isOpen");
  });

  test("serializes bigint values and accepts an explicit wc map", () => {
    const parsed = JSON.parse(
      serializePersistedWallet(wallet, { wc: { shared: "1" } }),
    );
    expect(parsed.privateAccounts[0].amount).toBe("5");
    expect(parsed.wc).toEqual({ shared: "1" });
  });
});

test.describe("validateNewPassword (AW-2026-066)", () => {
  test("rejects an empty or whitespace-only password", () => {
    expect(validateNewPassword("")).toBeDefined();
    expect(validateNewPassword("        ")).toBeDefined();
  });

  test("rejects a password shorter than the minimum", () => {
    expect(validateNewPassword("a".repeat(MIN_PASSWORD_LENGTH - 1))).toBeDefined();
  });

  test("accepts a password of the minimum length", () => {
    expect(validateNewPassword("a".repeat(MIN_PASSWORD_LENGTH))).toBeUndefined();
    expect(validateNewPassword("TestPassword123")).toBeUndefined();
  });
});

test.describe("mergePrivateAccounts documented behaviour (AW-2026-073)", () => {
  test("this tab's copy wins for an account present on both sides", () => {
    const merged = mergePrivateAccounts(
      [acct("A", { name: "mine" })],
      [acct("A", { name: "other tab" })],
      new Set(["A"]),
    );
    expect(merged).toEqual([acct("A", { name: "mine" })]);
  });

  test("an empty persisted list is not trusted for dropping: a stale tab keeps (re-adds) its accounts, the key-safe direction", () => {
    const memory = [acct("A"), acct("B")];
    expect(mergePrivateAccounts(memory, [], new Set(["A", "B"]))).toEqual(memory);
  });
});

test.describe("removeAccountByAddr (AW-2026-079)", () => {
  test("removes the account with that address only", () => {
    const accounts = [acct("A"), acct("B"), acct("C")];
    expect(removeAccountByAddr(accounts, "B")).toBe(true);
    expect(accounts.map((a) => a.addr)).toEqual(["A", "C"]);
  });

  test("an unknown address removes nothing - in particular not the last account", () => {
    const accounts = [acct("A"), acct("B")];
    expect(removeAccountByAddr(accounts, "ZZZ")).toBe(false);
    expect(accounts.map((a) => a.addr)).toEqual(["A", "B"]);
  });

  test("a stale or renamed label does not matter, the address decides", () => {
    const accounts = [acct("A", { name: "renamed" }), acct("B")];
    expect(removeAccountByAddr(accounts, "A")).toBe(true);
    expect(accounts.map((a) => a.addr)).toEqual(["B"]);
  });

  test("an empty list is fine", () => {
    expect(removeAccountByAddr([], "A")).toBe(false);
  });

  // AW-2026-089: a wallet that imported the same key twice must not keep a copy after deleting.
  test("removes every copy of a duplicated address", () => {
    const accounts = [acct("A"), acct("B"), acct("A", { name: "again" })];
    expect(removeAccountByAddr(accounts, "A")).toBe(true);
    expect(accounts.map((a) => a.addr)).toEqual(["B"]);
  });
});

test.describe("validateWalletBlob (AW-2026-078)", () => {
  const envelope =
    `AWEv1.600000.MDEyMzQ1Njc4OWFiY2RlZg==.MDEyMzQ1Njc4OWFi.MDEyMzQ1Njc4OWFiY2RlZjAxMjM=`;
  const legacy = "U2FsdGVkX1/P98d6R7QllvTWEyp77oEiZ1kkr6NOcNQ=";

  test("accepts an AWEv1 envelope and a legacy CryptoJS string", () => {
    expect(validateWalletBlob(envelope)).toEqual({ ok: true, data: envelope });
    expect(validateWalletBlob(legacy)).toEqual({ ok: true, data: legacy });
  });

  test("trims the whitespace a text editor or download may add", () => {
    expect(validateWalletBlob(`\n${envelope}\r\n`)).toEqual({
      ok: true,
      data: envelope,
    });
  });

  test("refuses text that is not a wallet backup", () => {
    for (const bad of [
      "hello",
      '{"privateAccounts":[]}',
      "",
      "<html></html>",
      "AWEv1.abc.c2FsdA==.aXY=.Y2lwaGVy",
      "AWEv1.0.c2FsdA==.aXY=.Y2lwaGVy",
      "AWEv1.600000.c2FsdA==.aXY=",
      "AWEv1.600000.c2FsdA==.aXY=.Y2lwaGVy.extra",
      "AWEv1.600000.not base64!.aXY=.Y2lwaGVy",
      "AWEv1.600000.c2FsdA==.MDEyMzQ1Njc4OWFi.Y2lwaGVy",
      "AWEv1.600000.MDEyMzQ1Njc4OWFiY2RlZg==.aXY=.Y2lwaGVy",
      "AWEv1.4000000000.MDEyMzQ1Njc4OWFiY2RlZg==.MDEyMzQ1Njc4OWFi.Y2lwaGVy",
      "AWEv1.1.MDEyMzQ1Njc4OWFiY2RlZg==.MDEyMzQ1Njc4OWFi.MDEyMzQ1Njc4OWFiY2RlZjAxMjM=",
      "AWEv1.2000001.MDEyMzQ1Njc4OWFiY2RlZg==.MDEyMzQ1Njc4OWFi.Y2lwaGVy",
      "U2FsdGVkX1/P98d6",
      "AWEv1.600000.MDEyMzQ1Njc4OWFiY2RlZg==.MDEyMzQ1Njc4OWFi.AA==",
      "U2FsdGVkX1 with spaces",
    ]) {
      expect(validateWalletBlob(bad)).toEqual({ ok: false, reason: "invalid" });
    }
  });

  test("refuses files above the size cap", () => {
    const big = "U2FsdGVkX1" + "A".repeat(MAX_WALLET_IMPORT_BYTES);
    expect(validateWalletBlob(big)).toEqual({ ok: false, reason: "too_large" });
  });
});

// AW-2026-128 / -129: key bytes come back from the encrypted record as plain objects.
test.describe("key bytes after a JSON round trip", () => {
  const sk = Uint8Array.from({ length: 64 }, (_, i) => (i * 7) % 256);
  const reopen = () =>
    JSON.parse(
      serializePersistedWallet({
        privateAccounts: [{ addr: "A", sk, falconPrivateKey: sk.slice(0, 5) }],
        lastPayTo: "",
        lastActiveAccount: "A",
        wc: {},
      }),
    ).privateAccounts[0] as { addr: string; sk: StoredKeyBytes; falconPrivateKey: StoredKeyBytes };

  test("restoreKeyBytes gives back the exact key", () => {
    const account = reopen();
    expect(account.sk).not.toBeInstanceOf(Uint8Array);
    restoreKeyBytes(account);
    expect(account.sk).toBeInstanceOf(Uint8Array);
    expect(account.sk).toEqual(sk);
    expect(account.falconPrivateKey).toEqual(sk.slice(0, 5));
  });

  test("toKeyBytes reads every stored form", () => {
    expect(toKeyBytes(sk)).toBe(sk);
    expect(toKeyBytes(Array.from(sk))).toEqual(sk);
    expect(toKeyBytes(reopen().sk)).toEqual(sk);
  });

  test("a reopened account still counts as holding a secret", () => {
    expect(accountHoldsSecret(reopen())).toBe(true);
    expect(accountHoldsSecret({ addr: "A", falconPrivateKey: reopen().falconPrivateKey })).toBe(true);
  });

  test("no key, or an empty one, is not a secret", () => {
    expect(hasKeyBytes(undefined)).toBe(false);
    expect(hasKeyBytes({})).toBe(false);
    expect(hasKeyBytes(new Uint8Array())).toBe(false);
    expect(accountHoldsSecret({ addr: "A" })).toBe(false);
    const watchOnly: { sk?: StoredKeyBytes } = {};
    restoreKeyBytes(watchOnly);
    expect(watchOnly.sk).toBeUndefined();
  });
});

// AW-2026-130: another tab imported the key of an account this tab only watches.
test.describe("mergePrivateAccounts and watch-only copies", () => {
  const known = new Set(["A", "B"]);
  const watch = { addr: "A", name: "watch" };
  const others = { addr: "B", name: "b" };

  test("a watch-only copy never replaces a persisted one that can sign", () => {
    const upgrades: SigningMaterialLike[] = [
      { addr: "A", sk: { "0": 1 } },
      { addr: "A", type: "hd", hdMnemonic: "words" },
      { addr: "A", type: "ledger" },
      { addr: "A", params: { threshold: 1 } },
    ];
    for (const stored of upgrades) {
      const merged = mergePrivateAccounts<SigningMaterialLike>(
        [watch, others],
        [stored, others],
        known,
      );
      expect(merged).toEqual([stored, others]);
    }
  });

  test("a copy that can sign is kept over a persisted watch-only one", () => {
    const mine: SigningMaterialLike = { addr: "A", sk: new Uint8Array([1]) };
    expect(mergePrivateAccounts<SigningMaterialLike>([mine], [watch], known)).toEqual([mine]);
  });

  test("two watch-only copies: this tab's wins", () => {
    expect(mergePrivateAccounts([watch], [{ addr: "A", name: "old" }], known)).toEqual([watch]);
    expect(isWatchOnlyAccount(watch)).toBe(true);
  });
});
