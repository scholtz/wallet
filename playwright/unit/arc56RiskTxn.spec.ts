import { test, expect } from "@playwright/test";
import algosdk from "algosdk";
import { describeArc200Call } from "../../src/scripts/arc200Call";
import { isRiskyTransaction, isSensitiveAppCall, movesFundsElsewhere } from "../../src/scripts/arc56/riskTxn";

const a = algosdk.generateAccount().addr;
const b = algosdk.generateAccount().addr;
const suggestedParams = {
  fee: 1000n,
  flatFee: true,
  firstValid: 1n,
  lastValid: 1000n,
  genesisHash: new Uint8Array(32),
  genesisID: "test",
  minFee: 1000n,
};

const pay = (extra: Partial<Parameters<typeof algosdk.makePaymentTxnWithSuggestedParamsFromObject>[0]> = {}) =>
  algosdk.makePaymentTxnWithSuggestedParamsFromObject({
    sender: a,
    receiver: b,
    amount: 1,
    suggestedParams,
    ...extra,
  });

const call = (
  appIndex: number,
  onComplete: algosdk.OnApplicationComplete = algosdk.OnApplicationComplete.NoOpOC,
) =>
  algosdk.makeApplicationCallTxnFromObject({
    sender: a,
    appIndex,
    onComplete,
    suggestedParams,
    ...(appIndex === 0
      ? { approvalProgram: new Uint8Array([6, 129, 1]), clearProgram: new Uint8Array([6, 129, 1]) }
      : {}),
  });

test.describe("isRiskyTransaction", () => {
  test("plain payment is not risky", () => {
    expect(isRiskyTransaction(pay())).toBe(false);
  });
  test("close-out and rekey away are risky; self rekey is not", () => {
    expect(isRiskyTransaction(pay({ closeRemainderTo: b }))).toBe(true);
    expect(isRiskyTransaction(pay({ rekeyTo: b }))).toBe(true);
    expect(isRiskyTransaction(pay({ rekeyTo: a }))).toBe(false);
  });
  test("asset clawback is risky", () => {
    const tx = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
      sender: a,
      receiver: a,
      assetSender: b,
      assetIndex: 1,
      amount: 1,
      suggestedParams,
    });
    expect(isRiskyTransaction(tx)).toBe(true);
  });
});

test.describe("isSensitiveAppCall", () => {
  test("plain NoOp on an existing app is not sensitive", () => {
    expect(isSensitiveAppCall(call(123))).toBe(false);
  });
  test("creation, update, delete, clear state and close out are sensitive", () => {
    expect(isSensitiveAppCall(call(0))).toBe(true);
    for (const oc of [
      algosdk.OnApplicationComplete.UpdateApplicationOC,
      algosdk.OnApplicationComplete.DeleteApplicationOC,
      algosdk.OnApplicationComplete.ClearStateOC,
      algosdk.OnApplicationComplete.CloseOutOC,
    ]) {
      expect(isSensitiveAppCall(call(123, oc))).toBe(true);
    }
  });
});

// AW-2026-126
test.describe("movesFundsElsewhere", () => {
  const own = new Set([a.toString()]);
  const app = 123;
  const appAddress = algosdk.getApplicationAddress(app);
  const send = (receiver: algosdk.Address, amount: number) =>
    algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
      sender: a,
      receiver,
      assetIndex: 5,
      amount,
      suggestedParams,
    });

  test("a payment or asset transfer to a stranger counts", () => {
    expect(movesFundsElsewhere([call(app), pay()], own)).toBe(true);
    expect(movesFundsElsewhere([call(app), send(b, 1)], own)).toBe(true);
  });

  test("a deposit to the called application does not, to another application does", () => {
    expect(movesFundsElsewhere([call(app), pay({ receiver: appAddress })], own)).toBe(false);
    expect(movesFundsElsewhere([call(app + 1), pay({ receiver: appAddress })], own)).toBe(true);
  });

  test("opt-ins, zero amounts and other people's transactions do not", () => {
    expect(movesFundsElsewhere([call(app), send(a, 0)], own)).toBe(false);
    expect(movesFundsElsewhere([call(app), pay({ amount: 0 })], own)).toBe(false);
    expect(movesFundsElsewhere([call(app), pay({ sender: b, receiver: a })], own)).toBe(false);
  });
});

test.describe("ARC-200 token calls", () => {
  const own = new Set([a.toString()]);
  const token = (signature: string, ...values: Array<algosdk.Address | bigint>) =>
    algosdk.makeApplicationCallTxnFromObject({
      sender: a,
      appIndex: 77,
      onComplete: algosdk.OnApplicationComplete.NoOpOC,
      appArgs: [
        algosdk.ABIMethod.fromSignature(signature).getSelector(),
        ...values.map((v) =>
          typeof v === "bigint"
            ? algosdk.ABIType.from("uint256").encode(v)
            : algosdk.ABIType.from("address").encode(v.toString()),
        ),
      ],
      suggestedParams,
    });
  const TRANSFER = "arc200_transfer(address,uint256)bool";
  const APPROVE = "arc200_approve(address,uint256)bool";
  const TRANSFER_FROM = "arc200_transferFrom(address,address,uint256)bool";

  test("recipient and amount are decoded", () => {
    expect(describeArc200Call(token(TRANSFER, b, 5n))).toEqual({
      method: "arc200_transfer",
      to: b.toString(),
      amount: 5n,
    });
    expect(describeArc200Call(token(TRANSFER_FROM, a, b, 2n ** 200n))).toEqual({
      method: "arc200_transferFrom",
      from: a.toString(),
      to: b.toString(),
      amount: 2n ** 200n,
    });
  });
  test("other calls and incomplete arguments are not token transfers", () => {
    expect(describeArc200Call(pay())).toBeUndefined();
    expect(describeArc200Call(call(77))).toBeUndefined();
    expect(describeArc200Call(token(TRANSFER, b))).toBeUndefined();
    expect(describeArc200Call(undefined)).toBeUndefined();
  });
  test("tokens sent to, or spendable by, somebody else move funds", () => {
    expect(movesFundsElsewhere([token(TRANSFER, b, 5n)], own)).toBe(true);
    expect(movesFundsElsewhere([token(APPROVE, b, 5n)], own)).toBe(true);
    expect(movesFundsElsewhere([token(TRANSFER_FROM, a, b, 5n)], own)).toBe(true);
  });
  test("nothing, oneself, or a contract called in the same request does not", () => {
    const pool = algosdk.getApplicationAddress(123);
    expect(movesFundsElsewhere([token(TRANSFER, b, 0n)], own)).toBe(false);
    expect(movesFundsElsewhere([token(TRANSFER, a, 5n)], own)).toBe(false);
    expect(movesFundsElsewhere([token(APPROVE, pool, 5n), call(123)], own)).toBe(false);
    expect(movesFundsElsewhere([token(APPROVE, pool, 5n)], own)).toBe(true);
  });
});
