// Node-only unit tests for the Liquid Auth input guards (AW-2026-049/050/051/052/057).
// Run via `pnpm run test:unit`.
import { test, expect } from "@playwright/test";
import {
  MAX_DAPP_PENDING_PER_SESSION,
  MAX_DAPP_PENDING_REQUESTS,
  MAX_DAPP_TXNS_PER_REQUEST,
  REQUEST_ERROR,
  admitEnvelope,
  admitSignData,
  admitTransactions,
  MAX_DAPP_FEE_MICROALGOS,
  LIQUID_CHALLENGE_MAX_BYTES,
  assertLiquidChallenge,
  assertLiquidServiceOrigin,
  countPending,
  findUnauthorizedSenders,
  peerLink,
  sanitizePeerMetadata,
  sanitizeWalletConnectPeer,
} from "../../src/scripts/liquid/guards";
import { LiquidErrorCode } from "../../src/scripts/liquid/protocol";

const WALLET = "wallet.biatec.io";

test.describe("assertLiquidServiceOrigin", () => {
  test("accepts the trusted Biatec services", () => {
    expect(() => assertLiquidServiceOrigin("https://liquid.biatec.io", WALLET)).not.toThrow();
    expect(() => assertLiquidServiceOrigin("https://stage.liquid.biatec.io", "x.example")).not.toThrow();
  });

  test("accepts a subdomain of the wallet's own host and explicitly configured hosts", () => {
    expect(() => assertLiquidServiceOrigin("https://liquid.wallet.example.org", "wallet.example.org")).not.toThrow();
    expect(() => assertLiquidServiceOrigin("https://liquid.example.org", "wallet.example.org", [" Liquid.Example.org "])).not.toThrow();
  });

  test("sibling hosts are not trusted unless configured (shared hosting)", () => {
    expect(() => assertLiquidServiceOrigin("https://evil.github.io", "scholtz.github.io")).toThrow();
    expect(() => assertLiquidServiceOrigin("https://evil.vercel.app", "wallet.vercel.app")).toThrow();
    expect(() => assertLiquidServiceOrigin("https://liquid.example.org", "wallet.example.org")).toThrow();
  });

  test("rejects an arbitrary host (phishing link)", () => {
    expect(() => assertLiquidServiceOrigin("https://evil.example", WALLET)).toThrow(/untrusted/);
    expect(() => assertLiquidServiceOrigin("https://liquid.biatec.io.evil.example", WALLET)).toThrow();
  });

  test("rejects http, ports, credentials, IPs", () => {
    expect(() => assertLiquidServiceOrigin("http://liquid.biatec.io", WALLET)).toThrow();
    expect(() => assertLiquidServiceOrigin("https://liquid.biatec.io:8443", WALLET)).toThrow();
    expect(() => assertLiquidServiceOrigin("https://localhost:3000", "localhost")).not.toThrow();
    expect(() => assertLiquidServiceOrigin("https://localhost:3000", "127.0.0.1")).not.toThrow();
    expect(() => assertLiquidServiceOrigin("https://127.0.0.1:3000", "127.0.0.1")).toThrow();
    expect(() => assertLiquidServiceOrigin("https://[::1]:3000", "localhost")).toThrow();
    expect(() => assertLiquidServiceOrigin("https://user:pw@liquid.biatec.io", WALLET)).toThrow();
    expect(() => assertLiquidServiceOrigin("https://10.0.0.5", WALLET)).toThrow();
  });

  test("localhost is only accepted when the wallet itself runs on localhost", () => {
    expect(() => assertLiquidServiceOrigin("https://liquid.localhost", "wallet.localhost")).not.toThrow();
    expect(() => assertLiquidServiceOrigin("https://liquid.localhost", WALLET)).toThrow();
  });
});

test.describe("assertLiquidChallenge", () => {
  test("accepts a random 32-byte nonce", () => {
    const nonce = new Uint8Array(32).fill(7);
    expect(() => assertLiquidChallenge(nonce)).not.toThrow();
  });

  test("rejects a transaction-sized payload with the TX prefix", () => {
    const tx = new Uint8Array(180);
    tx.set(new TextEncoder().encode("TX"), 0);
    expect(() => assertLiquidChallenge(tx)).toThrow();
  });

  test("rejects a short LogicSig-style payload that starts with a signing prefix", () => {
    for (const prefix of ["Program", "ProgData", "appID"]) {
      const bytes = new Uint8Array(32).fill(1);
      bytes.set(new TextEncoder().encode(prefix), 0);
      expect(() => assertLiquidChallenge(bytes)).toThrow(/signing payload/);
    }
  });

  test("does not reject a random nonce that merely starts with TX", () => {
    const nonce = new Uint8Array(32).fill(1);
    nonce.set(new TextEncoder().encode("TX"), 0);
    expect(() => assertLiquidChallenge(nonce)).not.toThrow();
  });

  test("rejects a 64-byte payload that could be an ARC-60 digest", () => {
    expect(() => assertLiquidChallenge(new Uint8Array(64).fill(3))).toThrow();
  });

  test("rejects too short and too long challenges", () => {
    expect(() => assertLiquidChallenge(new Uint8Array(4))).toThrow();
    expect(() => assertLiquidChallenge(new Uint8Array(49).fill(9))).toThrow();
  });
});

test.describe("findUnauthorizedSenders", () => {
  test("flags senders outside the approved accounts", () => {
    expect(
      findUnauthorizedSenders([{ sender: "A" }, { sender: "B" }], ["A"]),
    ).toEqual([1]);
  });

  test("ignores group members of foreign accounts the wallet must not sign", () => {
    expect(
      findUnauthorizedSenders([{ sender: "A" }, { sender: "OTHER", signers: [] }], ["A"]),
    ).toEqual([]);
  });

  test("signers: [] does not exempt an unapproved account of this wallet", () => {
    expect(
      findUnauthorizedSenders(
        [{ sender: "B", signers: [] }],
        ["A"],
        ["A", "B"],
      ),
    ).toEqual([0]);
  });

  test("ignores already-signed co-signer transactions", () => {
    expect(
      findUnauthorizedSenders([{ sender: "A" }, { sender: "OTHER", preSigned: true }], ["A"]),
    ).toEqual([]);
  });

  test("a pre-signed envelope does not exempt an unapproved account of this wallet", () => {
    expect(
      findUnauthorizedSenders([{ sender: "B", preSigned: true }], ["A"], ["A", "B"]),
    ).toEqual([0]);
  });

  test("a missing sender is unauthorized", () => {
    expect(findUnauthorizedSenders([{}], ["A"])).toEqual([0]);
  });
});

test.describe("sanitizePeerMetadata", () => {
  test("caps field length and keeps only https icons", () => {
    const peer = sanitizePeerMetadata({
      name: "n".repeat(2000),
      description: "d",
      url: "https://dapp.example",
      icons: ["http://insecure/x.png", "https://ok/x.png", "javascript:alert(1)"],
    });
    expect(peer.name.length).toBe(512);
    expect(peer.icons).toEqual(["https://ok/x.png"]);
  });

  test("keeps only an https app url", () => {
    const base = { name: "n", description: "d", icons: [] as string[] };
    expect(sanitizePeerMetadata({ ...base, url: "https://dapp.example" }).url).toBe("https://dapp.example");
    expect(sanitizePeerMetadata({ ...base, url: "javascript:alert(1)" }).url).toBe("");
    expect(sanitizePeerMetadata({ ...base, url: "http://dapp.example" }).url).toBe("");
  });

  test("drops over-long icon urls instead of truncating them", () => {
    const peer = sanitizePeerMetadata({
      name: "n",
      description: "d",
      url: "https://dapp.example",
      icons: ["https://x/" + "a".repeat(600), "https://ok/x.png"],
    });
    expect(peer.icons).toEqual(["https://ok/x.png"]);
  });

  test("tolerates malformed metadata", () => {
    // unknown cast: deliberately feeds the wrong types a hostile peer could send.
    const peer = sanitizePeerMetadata({
      name: 5,
      description: null,
      url: undefined,
      icons: "not-an-array",
    } as unknown as Parameters<typeof sanitizePeerMetadata>[0]);
    expect(peer.icons).toEqual([]);
    expect(peer.name).toBe("");
  });
});

const envelope = (over: Partial<Parameters<typeof admitEnvelope>[0]> = {}) =>
  admitEnvelope({
    count: 1,
    maxCount: MAX_DAPP_TXNS_PER_REQUEST,
    pendingTotal: 0,
    pendingForSession: 0,
    idInUse: false,
    ...over,
  });

test.describe("admitEnvelope", () => {
  test("admits a normal request", () => {
    expect(envelope().ok).toBe(true);
  });

  test("a duplicate id is dropped silently (an answer would reuse the pending id)", () => {
    const result = envelope({ idInUse: true });
    expect(result).toMatchObject({ ok: false, silent: true });
  });

  test("rejects empty and oversized requests as invalid input", () => {
    for (const count of [0, MAX_DAPP_TXNS_PER_REQUEST + 1]) {
      expect(envelope({ count })).toMatchObject({ ok: false, code: REQUEST_ERROR.invalid });
    }
  });

  test("rejects when the transport or one session is full, with the limit code", () => {
    expect(envelope({ pendingTotal: MAX_DAPP_PENDING_REQUESTS })).toMatchObject({
      ok: false,
      code: REQUEST_ERROR.limit,
    });
    expect(envelope({ pendingForSession: MAX_DAPP_PENDING_PER_SESSION })).toMatchObject({
      ok: false,
      code: REQUEST_ERROR.limit,
    });
    expect(envelope({ pendingTotal: MAX_DAPP_PENDING_REQUESTS - 1 }).ok).toBe(true);
  });
});

test.describe("admitTransactions", () => {
  test("rejects an unapproved sender with the unauthorized code", () => {
    expect(
      admitTransactions({ transactions: [{ sender: "B", type: "pay" }], approved: ["A"], own: ["A", "B"] }),
    ).toMatchObject({ ok: false, code: REQUEST_ERROR.unauthorized });
  });

  test("admits approved senders and foreign co-signer transactions", () => {
    expect(
      admitTransactions({
        transactions: [
          { sender: "A", type: "pay" },
          { sender: "X", type: "pay", signers: [] },
          { sender: "Y", type: "pay", preSigned: true },
        ],
        approved: ["A"],
        own: ["A", "B"],
      }).ok,
    ).toBe(true);
  });

  // AW-2026-081: only types the request table can display are signable.
  test("admits every displayable transaction type", () => {
    for (const type of ["pay", "axfer", "appl", "acfg", "afrz", "keyreg"]) {
      expect(
        admitTransactions({ transactions: [{ sender: "A", type }], approved: ["A"], own: ["A"] }).ok,
      ).toBe(true);
    }
  });

  test("rejects state proof and heartbeat transactions as invalid", () => {
    for (const type of ["stpf", "hb", "unknown"]) {
      expect(
        admitTransactions({ transactions: [{ sender: "A", type }], approved: ["A"], own: ["A"] }),
      ).toMatchObject({ ok: false, code: REQUEST_ERROR.invalid });
    }
  });

  test("ignores the type of transactions the wallet will not sign", () => {
    expect(
      admitTransactions({
        transactions: [
          { sender: "X", type: "stpf", signers: [] },
          { sender: "Y", type: "hb", preSigned: true },
        ],
        approved: ["A"],
        own: ["A"],
      }).ok,
    ).toBe(true);
  });
});

test.describe("admitSignData", () => {
  test("rejects when decoding dropped items or produced none", () => {
    expect(admitSignData({ rawCount: 2, signers: ["A"], approved: ["A"] })).toMatchObject({
      ok: false,
      code: REQUEST_ERROR.invalid,
    });
    expect(admitSignData({ rawCount: 1, signers: [], approved: ["A"] })).toMatchObject({
      ok: false,
      code: REQUEST_ERROR.invalid,
    });
  });

  test("rejects a signer that is not approved, admits approved ones", () => {
    expect(admitSignData({ rawCount: 1, signers: ["B"], approved: ["A"] })).toMatchObject({
      ok: false,
      code: REQUEST_ERROR.unauthorized,
    });
    expect(admitSignData({ rawCount: 1, signers: ["A"], approved: ["A"] }).ok).toBe(true);
  });
});

test.describe("countPending / REQUEST_ERROR", () => {
  test("counts totals, per-session and duplicate ids across both queues", () => {
    const counts = countPending(
      [{ id: 1, topic: "a" }, { id: 2, topic: "b" }],
      [{ id: "3", topic: "a" }],
      "a",
      "3",
    );
    expect(counts).toEqual({ pendingTotal: 3, pendingForSession: 2, idInUse: true });
    expect(countPending([], [], "a", 9)).toEqual({
      pendingTotal: 0,
      pendingForSession: 0,
      idInUse: false,
    });
  });

  test("admission error codes are the Liquid protocol codes", () => {
    expect(REQUEST_ERROR.limit).toBe(LiquidErrorCode.unknown);
    expect(REQUEST_ERROR.unauthorized).toBe(LiquidErrorCode.unauthorizedSigner);
    expect(REQUEST_ERROR.invalid).toBe(LiquidErrorCode.invalidInput);
    expect(REQUEST_ERROR.methodNotSupported).toBe(LiquidErrorCode.methodNotSupported);
  });
});

// AW-2026-101: a dApp cannot burn an account's balance as the fee of a transaction.
test.describe("admitTransactions fee ceiling", () => {
  const admit = (fee: bigint, extra: { preSigned?: boolean; signers?: string[] } = {}) =>
    admitTransactions({
      transactions: [{ sender: "A", type: "pay", fee, ...extra }],
      approved: ["A"],
      own: ["A"],
    });

  test("accepts a fee up to the ceiling", () => {
    expect(admit(1000n).ok).toBe(true);
    expect(admit(MAX_DAPP_FEE_MICROALGOS).ok).toBe(true);
  });

  test("refuses a fee above the ceiling", () => {
    const result = admit(MAX_DAPP_FEE_MICROALGOS + 1n);
    expect(result.ok).toBe(false);
    expect(admit(900_000_000n).ok).toBe(false);
  });

  test("refuses a group whose fees add up above the per-request ceiling", () => {
    const tx = { sender: "A", type: "pay", fee: 400_000n };
    expect(
      admitTransactions({ transactions: [tx, tx], approved: ["A"], own: ["A"] }).ok,
    ).toBe(true);
    expect(
      admitTransactions({ transactions: [tx, tx, tx], approved: ["A"], own: ["A"] }).ok,
    ).toBe(false);
  });

  // AW-2026-137: "already signed" is only what the dApp says, so it exempts foreign accounts only.
  test("a pre-signed envelope exempts a foreign account, never one of the wallet's own", () => {
    expect(admit(900_000_000n, { preSigned: true }).ok).toBe(false);
    expect(admit(1000n, { preSigned: true }).ok).toBe(true);
    expect(
      admitTransactions({
        transactions: [{ sender: "X", type: "pay", fee: 900_000_000n, preSigned: true }],
        approved: ["A"],
        own: ["A"],
      }).ok,
    ).toBe(true);
  });

  // AW-2026-115: `signers: []` is not enforced by the signing path, so it must not exempt a
  // transaction of one of the wallet's own accounts from the ceiling.
  test("applies the ceiling to an own account even when the dApp sends signers: []", () => {
    expect(admit(900_000_000n, { signers: [] }).ok).toBe(false);
    expect(admit(1000n, { signers: [] }).ok).toBe(true);
  });

  test("ignores the fee of a foreign account with signers: []", () => {
    expect(
      admitTransactions({
        transactions: [{ sender: "X", type: "pay", fee: 900_000_000n, signers: [] }],
        approved: ["A"],
        own: ["A"],
      }).ok,
    ).toBe(true);
  });

  test("refuses an unsupported type of an own account even with signers: []", () => {
    for (const type of ["stpf", "hb"]) {
      expect(
        admitTransactions({
          transactions: [{ sender: "A", type, signers: [] }],
          approved: ["A"],
          own: ["A"],
        }),
      ).toMatchObject({ ok: false, code: REQUEST_ERROR.invalid });
    }
  });
});

// AW-2026-127: a multisig LogicSig delegation is "MsigProgram" + 32 byte address + program.
test.describe("assertLiquidChallenge multisig delegation", () => {
  const delegation = (programBytes: number) => {
    const bytes = new Uint8Array(11 + 32 + programBytes).fill(6);
    bytes.set(new TextEncoder().encode("MsigProgram"), 0);
    return bytes;
  };

  test("refuses a delegation of any program length", () => {
    for (const length of [0, 1, 3, 5, 21, 100]) {
      expect(() => assertLiquidChallenge(delegation(length))).toThrow();
    }
  });

  test("refuses the prefix even inside the length limit", () => {
    expect(() => assertLiquidChallenge(delegation(0).slice(0, 32))).toThrow(/signing payload/);
  });

  test("the length limit alone is shorter than the shortest delegation", () => {
    expect(LIQUID_CHALLENGE_MAX_BYTES).toBeLessThan(11 + 32);
    expect(() =>
      assertLiquidChallenge(new Uint8Array(LIQUID_CHALLENGE_MAX_BYTES).fill(9)),
    ).not.toThrow();
    expect(() =>
      assertLiquidChallenge(new Uint8Array(LIQUID_CHALLENGE_MAX_BYTES + 1).fill(9)),
    ).toThrow(/valid-length/);
  });
});

test.describe("WalletConnect peers", () => {
  test("the declared address stays visible, capped, whatever its form", () => {
    const of = (url: string) =>
      sanitizeWalletConnectPeer({ name: "Known name", description: "", url, icons: ["http://x/i.png"] });
    expect(of("evil.example").url).toBe("evil.example");
    expect(of("http://localhost:3000").url).toBe("http://localhost:3000");
    expect(of("x".repeat(2000)).url).toHaveLength(512);
    expect(of("evil.example").icons).toEqual([]);
  });
  test("only https becomes a link", () => {
    expect(peerLink("https://dapp.example/a")).toBe("https://dapp.example/a");
    expect(peerLink("dapp.example")).toBe("https://dapp.example");
    expect(peerLink("//dapp.example")).toBe("https://dapp.example");
    expect(peerLink("dapp.example:8443")).toBe("https://dapp.example:8443");
    for (const url of ["", undefined, "http://dapp.example", "javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,x", "httpx://a", "not a host"]) {
      expect(peerLink(url), String(url)).toBeUndefined();
    }
  });
});
