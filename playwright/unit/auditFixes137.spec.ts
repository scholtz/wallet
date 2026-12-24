// Smaller items of AW-2026-137: multisig participants and the resumed scheduled payment.
import { test, expect } from "@playwright/test";
import algosdk from "algosdk";
import { parseMultisigAddresses } from "../../src/scripts/multisigAddresses";
import {
  readPendingAction,
  serializePendingAction,
} from "../../src/scripts/pendingScheduledAction";

test.describe("parseMultisigAddresses", () => {
  const a = algosdk.generateAccount().addr.toString();
  const b = algosdk.generateAccount().addr.toString();
  const parse = (text: string) => parseMultisigAddresses(text, algosdk.isValidAddress);

  test("reads one address per line, whatever the line ending and spacing", () => {
    expect(parse(`${a}\r\n  ${b} \n\n`)).toEqual({ addresses: [a, b], invalid: [], duplicates: [] });
  });

  test("reports a mistyped line instead of dropping it", () => {
    const wrongChecksum = (a[0] === "A" ? "B" : "A") + a.slice(1);
    const result = parse([a, b.slice(1), wrongChecksum].join("\n"));
    expect(result.addresses).toEqual([a]);
    expect(result.invalid).toEqual([b.slice(1), wrongChecksum]);
  });

  test("keeps a repeated address, and names it once", () => {
    expect(parse([a, a, a, b].join("\n"))).toEqual({
      addresses: [a, a, a, b],
      invalid: [],
      duplicates: [a],
    });
  });
});

test.describe("pending scheduled payment", () => {
  const stored = serializePendingAction({ payTo: "X", amount: 5 }, "mainnet", "A");
  const read = (env: string, account: string) =>
    readPendingAction<{ payTo: string }>(stored, env, account);

  test("is resumed for the same network and account", () => {
    expect(read("mainnet", "A")?.payTo).toBe("X");
  });

  test("is not resumed for another network or account", () => {
    expect(read("testnet", "A")).toBeUndefined();
    expect(read("mainnet", "B")).toBeUndefined();
  });

  test("nothing stored, or stored by an older version without an owner", () => {
    expect(readPendingAction(null, "mainnet", "A")).toBeUndefined();
    expect(readPendingAction("null", "mainnet", "A")).toBeUndefined();
    expect(readPendingAction('{"payTo":"X"}', "mainnet", "A")).toBeUndefined();
  });
});
