// ARC-200 token calls as a user reads them: who gets how much (AW-2026-126). The recipient and the
// amount of such a transfer are only in the application arguments, so a summary that looks at the
// `pay` / `axfer` fields shows nothing of it.
import algosdk from "algosdk";

export interface Arc200Call {
  method: "arc200_transfer" | "arc200_approve" | "arc200_transferFrom";
  /** The holder the tokens are taken from, when it is not the sender (`transferFrom`). */
  from?: string;
  /** Who receives the tokens, or may spend them (`approve`). */
  to: string;
  /** In base units: the decimals of the token are not part of the transaction. */
  amount: bigint;
}

const selectorOf = (signature: string): string =>
  algosdk.ABIMethod.fromSignature(signature).getSelector().join(",");

const METHODS = new Map<string, Arc200Call["method"]>([
  [selectorOf("arc200_transfer(address,uint256)bool"), "arc200_transfer"],
  [selectorOf("arc200_approve(address,uint256)bool"), "arc200_approve"],
  [selectorOf("arc200_transferFrom(address,address,uint256)bool"), "arc200_transferFrom"],
]);

/** Decodes a token transfer or spending permission; undefined for every other transaction. */
export function describeArc200Call(txn?: algosdk.Transaction | null): Arc200Call | undefined {
  const args = txn?.applicationCall?.appArgs ?? [];
  const method = args.length > 0 ? METHODS.get(args[0].join(",")) : undefined;
  if (!method) return undefined;
  const values = args.slice(1);
  const expected = method === "arc200_transferFrom" ? 3 : 2;
  // Not what the method takes: the contract would not read it as a transfer either.
  if (values.length < expected || values.slice(0, expected).some((v) => v.length !== 32)) {
    return undefined;
  }
  const [to, amount] = values.slice(expected - 2);
  return {
    method,
    ...(expected === 3 ? { from: algosdk.encodeAddress(values[0]) } : {}),
    to: algosdk.encodeAddress(to),
    amount: algosdk.bytesToBigInt(amount),
  };
}
