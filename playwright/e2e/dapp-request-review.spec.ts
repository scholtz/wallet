// What a user can see before signing (AW-2026-125, -126) and what stays behind when a dApp session
// ends (AW-2026-133). Requests are put in the store the way the transports do; no relay is used.
import { test, expect, type Page } from "@playwright/test";
import algosdk from "algosdk";
import { generateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import {
  DEFAULT_WALLET_PASSWORD,
  activeAccount,
  commitStore,
  createBasicAccount,
  dispatchStore,
  lockAndUnlock,
  setupFreshWallet,
  spaNavigate,
} from "../support/wallet";
import { LiquidReference, buildRequest, encodeLiquidMessage } from "../../src/scripts/liquid/protocol";
import { MAINNET_GENESIS_HASH, mockAccount, mockAlgod } from "../support/chain";

interface StoreHost extends Element {
  __vue_app__?: {
    config: {
      globalProperties: {
        $store: {
          state: {
            signer: { signed: Record<string, Uint8Array> };
            wc: { requests: object[]; signDataRequests: object[]; connectors: object[]; wc1Enabled?: boolean };
            liquid: { requests: object[] };
            wallet: { name: string };
          };
          commit: (type: string, payload?: object) => void;
          dispatch: (type: string, payload?: object) => Promise<object | undefined>;
        };
      };
    };
  };
}

const shortAddress = (addr: string) => `${addr.slice(0, 4)}..${addr.slice(-4)}`;

const suggestedParams = {
  fee: 1000,
  flatFee: true,
  firstValid: 1000,
  lastValid: 2000,
  genesisHash: new Uint8Array(Buffer.from(MAINNET_GENESIS_HASH, "base64")),
  genesisID: "mainnet-v1.0",
  minFee: 1000,
};

/** An ARC-200 token transfer: the recipient and the amount are only in the arguments. */
function arc200Transfer(sender: string, receiver: string, amount: bigint) {
  return algosdk.makeApplicationCallTxnFromObject({
    sender,
    appIndex: 77,
    onComplete: algosdk.OnApplicationComplete.NoOpOC,
    appArgs: [
      algosdk.ABIMethod.fromSignature("arc200_transfer(address,uint256)bool").getSelector(),
      algosdk.ABIType.from("address").encode(receiver),
      algosdk.ABIType.from("uint256").encode(amount),
    ],
    suggestedParams,
  });
}

/** A saved WalletConnect v1 connection, as the wallet stores it after a dApp connected. */
async function saveWalletConnectV1(page: Page, address: string) {
  await page.evaluate(async (addr) => {
    const host = document.querySelector("#app") as StoreHost | null;
    const store = host?.__vue_app__?.config.globalProperties.$store;
    if (!store) throw new Error("no store");
    const data = await store.dispatch("wallet/encrypt", {
      data: JSON.stringify({
        connected: true,
        accounts: [addr],
        chainId: 4160,
        bridge: "https://bridge.example",
        key: "ab".repeat(32),
        clientId: "client-1",
        clientMeta: null,
        peerId: "peer-1",
        peerMeta: { name: "Old dApp", url: "https://old.example", description: "", icons: [] },
        handshakeId: 1,
        handshakeTopic: "topic",
      }),
    });
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("AWallet");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const put = open.result.transaction("wc", "readwrite").objectStore("wc");
        const request = put.put({ id: "client-1", name: store.state.wallet.name, addr, data });
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          open.result.close();
          resolve();
        };
      };
    });
  }, address);
}

/** A WalletConnect v2 session with one pending payment request, without a relay. */
async function injectWalletConnectPayment(page: Page, from: string, to: string) {
  await page.evaluate(
    async ([sender, receiver]) => {
      const host = document.querySelector("#app") as StoreHost | null;
      const store = host?.__vue_app__?.config.globalProperties.$store;
      if (!store) throw new Error("no store");
      store.commit("wc/setWeb3wallet", {
        getActiveSessions: () => ({}),
        disconnectSession: async () => undefined,
      });
      const txn = await store.dispatch("algod/preparePayment", {
        payTo: receiver,
        payFrom: sender,
        amount: 3_000_000,
      });
      store.commit("wc/addRequest", {
        request: {
          id: 1,
          method: "algo_signTxn",
          ver: "2",
          topic: "topic-1",
          fee: 1000,
          transactions: [
            { index: 0, type: "pay", from: sender, fee: 1000, asset: "", amount: 3_000_000, txn, txnB64: "" },
          ],
        },
      });
    },
    [from, to],
  );
}

const pending = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector("#app") as StoreHost | null;
    const state = host?.__vue_app__?.config.globalProperties.$store.state;
    return {
      signatures: Object.keys(state?.signer.signed ?? {}).length,
      requests: state?.wc.requests.length,
      signData: state?.wc.signDataRequests.length,
    };
  });

test.describe("Review before signing", () => {
  test.describe.configure({ timeout: 180000 });

  test("a multisig proposal of an ARC-200 transfer shows who is paid and how much (AW-2026-125)", async ({
    page,
  }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const account = await activeAccount(page);
    const cosigner = algosdk.generateAccount().addr.toString();
    const receiver = algosdk.generateAccount().addr.toString();
    const params = { version: 1, threshold: 2, addrs: [account, cosigner] };
    const txn = arc200Transfer(
      algosdk.multisigAddress(params).toString(),
      receiver,
      5_000_000n,
    );
    const proposal = algosdk.createMultisigTransaction(txn, params);
    await spaNavigate(page, `/sign/${account}/${Buffer.from(proposal).toString("base64url")}`);

    const args = page.getByTestId("sign-app-args");
    await expect(args).toContainText(shortAddress(receiver));
    await expect(args).toContainText("5000000");
    await expect(page.getByTestId("sign-app-id")).toContainText("77");
  });

  test("a transaction that belongs to a group says so (AW-2026-125)", async ({ page }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const account = await activeAccount(page);
    const receiver = algosdk.generateAccount().addr.toString();
    const pay = (amount: number) =>
      algosdk.makePaymentTxnWithSuggestedParamsFromObject({
        sender: account,
        receiver,
        amount,
        suggestedParams,
      });
    const [grouped] = algosdk.assignGroupID([pay(1), pay(2)]);
    const open = (txn: algosdk.Transaction) =>
      spaNavigate(
        page,
        `/sign/${account}/${Buffer.from(algosdk.encodeUnsignedTransaction(txn)).toString("base64url")}`,
      );
    await open(grouped);
    await expect(page.getByTestId("sign-group")).toContainText(
      Buffer.from(grouped.group as Uint8Array).toString("base64"),
    );
    // Through another page: a link always opens /sign anew.
    await spaNavigate(page, `/account/${account}`);
    await expect(page.locator("h1")).toContainText("Account overview");
    await open(pay(3));
    await expect(page.getByTestId("sign-validity")).toBeVisible();
    await expect(page.getByTestId("sign-group")).toHaveCount(0);
  });

  test("a WalletConnect request shows amount and receiver without being opened (AW-2026-126)", async ({
    page,
  }) => {
    await mockAccount(page);
    await mockAlgod(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    const receiver = algosdk.generateAccount().addr.toString();
    await injectWalletConnectPayment(page, address, receiver);
    await spaNavigate(page, `/account/connect/${address}`);
    await page.getByRole("tab", { name: /WalletConnect.*2|v2/i }).click();

    const line = page.getByTestId("direct-tx-line");
    await expect(line).toBeVisible();
    await expect(line).toContainText("3");
    await expect(line).toContainText(shortAddress(receiver));
    // The row is still closed: nothing of the details is needed to see this.
    await expect(page.locator(".detail-table")).toHaveCount(0);
  });

  test("asset, freeze and key registration requests say what they do in the row (AW-2026-126)", async ({
    page,
  }) => {
    await mockAccount(page);
    await mockAlgod(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    const newManager = algosdk.generateAccount().addr.toString();
    await page.evaluate(
      ([sender, senderKey, manager, managerKey]) => {
        const host = document.querySelector("#app") as StoreHost | null;
        const store = host?.__vue_app__?.config.globalProperties.$store;
        if (!store) throw new Error("no store");
        store.commit("wc/setWeb3wallet", { getActiveSessions: () => ({}) });
        // Shaped like algosdk's Transaction: the table only reads these fields.
        const address = (text: string, key: string) => ({
          publicKey: Uint8Array.from(key.split(","), Number),
          toString: () => text,
        });
        const from = address(sender, senderKey);
        const empty = { total: 0n, decimals: 0, defaultFrozen: false };
        const txns = [
          { type: "acfg", sender: from, assetConfig: { ...empty, assetIndex: 4242n, manager: address(manager, managerKey) } },
          { type: "acfg", sender: from, assetConfig: { ...empty, assetIndex: 4343n } },
          { type: "keyreg", sender: from, keyreg: { nonParticipation: true } },
        ];
        store.commit("wc/addRequest", {
          request: {
            id: 1,
            method: "algo_signTxn",
            ver: "2",
            topic: "topic-1",
            fee: 1000,
            transactions: txns.map((txn, index) => ({
              index, type: txn.type, from: sender, fee: 1000, asset: "", amount: 0, txn, txnB64: "",
            })),
          },
        });
      },
      [
        address,
        algosdk.decodeAddress(address).publicKey.join(","),
        newManager,
        algosdk.decodeAddress(newManager).publicKey.join(","),
      ],
    );
    await spaNavigate(page, `/account/connect/${address}`);
    await page.getByRole("tab", { name: /WalletConnect.*2|v2/i }).click();

    const lines = page.getByTestId("direct-tx-line");
    await expect(lines).toHaveCount(3);
    await expect(lines.nth(0)).toContainText("Changes the control addresses of asset 4242");
    await expect(lines.nth(0).getByTestId("direct-tx-role-manager")).toContainText(
      shortAddress(newManager),
    );
    await expect(lines.nth(1)).toContainText("Permanently destroys asset 4343");
    await expect(lines.nth(2)).toContainText("permanently non-participating");
    await expect(page.locator(".detail-table")).toHaveCount(0);
  });

  test("sign-data requests open by themselves and are signed one by one (AW-2026-126)", async ({
    page,
  }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const signer = await activeAccount(page);
    const item = (index: number) => ({
      index,
      data: "e30=",
      dataText: `{"item":${index}}`,
      signer,
      domain: `site-${index}.example`,
      authenticatorData: "",
      scope: 1,
      encoding: "base64",
      domainValid: true,
    });
    await commitStore(page, "wc/setWeb3wallet", {});
    await commitStore(page, "wc/addSignDataRequest", {
      request: { id: 7, method: "algo_signData", topic: "t", items: [item(0), item(1)] },
    });
    await spaNavigate(page, `/account/connect/${signer}`);
    await page.getByRole("tab", { name: /WalletConnect.*2|v2/i }).click();

    await expect(page.getByText("site-0.example")).toBeVisible();
    await expect(page.getByText("site-1.example")).toBeVisible();
    await expect(page.getByText('{"item":1}')).toBeVisible();
    await expect(page.getByRole("button", { name: /sign all/i })).toHaveCount(0);
  });

  test("the Sign all page names the receiver of every transfer (AW-2026-126)", async ({ page }) => {
    await mockAccount(page);
    await mockAlgod(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    const receiver = algosdk.generateAccount().addr.toString();
    await page.evaluate(
      async ([sender, to]) => {
        const host = document.querySelector("#app") as StoreHost | null;
        const store = host?.__vue_app__?.config.globalProperties.$store;
        const tx = await store?.dispatch("algod/preparePayment", {
          payTo: to,
          payFrom: sender,
          amount: 1_000_000,
        });
        await store?.dispatch("signer/toSignArray", { txs: [tx] });
      },
      [address, receiver],
    );
    await spaNavigate(page, "/signAll");
    await expect(page.getByTestId("signall-receiver")).toContainText(shortAddress(receiver));
  });

  test("ending a session drops its requests and unsent signatures (AW-2026-133)", async ({
    page,
  }) => {
    await mockAccount(page);
    await mockAlgod(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    const receiver = algosdk.generateAccount().addr.toString();
    await injectWalletConnectPayment(page, address, receiver);
    await commitStore(page, "wc/addSignDataRequest", {
      request: { id: 8, method: "algo_signData", topic: "topic-1", items: [] },
    });
    await commitStore(page, "wc/addSignDataRequest", {
      request: { id: 9, method: "algo_signData", topic: "another-topic", items: [] },
    });
    await spaNavigate(page, `/account/connect/${address}`);
    await page.getByRole("tab", { name: /WalletConnect.*2|v2/i }).click();
    await page.getByRole("button", { name: /^sign/i }).first().click();
    await expect.poll(async () => (await pending(page)).signatures).toBe(1);

    await page.evaluate(async () => {
      const host = document.querySelector("#app") as StoreHost | null;
      await host?.__vue_app__?.config.globalProperties.$store.dispatch("wc/disconnectSession", {
        topic: "topic-1",
      });
    });
    // The request of the other session stays.
    expect(await pending(page)).toEqual({ signatures: 0, requests: 0, signData: 1 });
  });

  test("a disconnect that fails keeps the requests of the session (AW-2026-133)", async ({ page }) => {
    await mockAccount(page);
    await mockAlgod(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    await injectWalletConnectPayment(page, address, algosdk.generateAccount().addr.toString());
    const failed = await page.evaluate(async () => {
      const host = document.querySelector("#app") as StoreHost | null;
      const store = host?.__vue_app__?.config.globalProperties.$store;
      if (!store) throw new Error("no store");
      store.commit("wc/setWeb3wallet", {
        getActiveSessions: () => ({ "topic-1": { topic: "topic-1" } }),
        disconnectSession: async () => {
          throw new Error("relay unreachable");
        },
      });
      return store.dispatch("wc/disconnectSession", { topic: "topic-1" }).then(
        () => "",
        (error: Error) => error.message,
      );
    });
    expect(failed).toBe("relay unreachable");
    expect((await pending(page)).requests).toBe(1);
  });

  test("a signature finished after the wallet was closed is not kept (AW-2026-131)", async ({
    page,
  }) => {
    await mockAccount(page);
    await mockAlgod(page);
    await setupFreshWallet(page);
    // An HD key is derived anew for each signature, which takes longer than closing the wallet.
    const mnemonic = generateMnemonic(wordlist, 256);
    const result = await page.evaluate(async (phrase) => {
      const host = document.querySelector("#app") as StoreHost | null;
      const store = host?.__vue_app__?.config.globalProperties.$store;
      if (!store) throw new Error("no store");
      const from = String(
        await store.dispatch("wallet/addHdWalletAccount", { name: "HD", mnemonic: phrase }),
      );
      const tx = await store.dispatch("algod/preparePayment", { payTo: from, payFrom: from, amount: 1 });
      const signed = () => Object.keys(store.state.signer.signed).length;
      await store.dispatch("signer/signTransaction", { from, tx });
      const open = signed();
      const late = store.dispatch("signer/signTransaction", { from, tx });
      await store.dispatch("wallet/logout");
      return { open, late: !!(await late), closed: signed() };
    }, mnemonic);
    // The error is shown to the user; the caller gets no signature.
    expect(result).toEqual({ open: 1, late: false, closed: 0 });
  });

  test("a dApp message decoded after the wallet was closed is dropped (AW-2026-131)", async ({
    page,
  }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    const txn = algosdk.makePaymentTxnWithSuggestedParamsFromObject({
      sender: address,
      receiver: address,
      amount: 1,
      suggestedParams,
    });
    const payloads = await Promise.all(
      [1, 2].map(() =>
        encodeLiquidMessage(
          buildRequest(LiquidReference.signTransactionsRequest, {
            providerId: "test",
            txns: [{ txn: Buffer.from(algosdk.encodeUnsignedTransaction(txn)).toString("base64") }],
          }),
        ),
      ),
    );
    const result = await page.evaluate(
      async ([addr, first, second]) => {
        const host = document.querySelector("#app") as StoreHost | null;
        const store = host?.__vue_app__?.config.globalProperties.$store;
        if (!store) throw new Error("no store");
        store.commit("liquid/upsertSession", {
          requestId: "r1",
          origin: "https://liquid.example",
          address: addr,
          status: "connected",
        });
        await store.dispatch("liquid/handleMessage", { requestId: "r1", payload: first });
        const open = store.state.liquid.requests.length;
        const late = store.dispatch("liquid/handleMessage", { requestId: "r1", payload: second });
        await store.dispatch("wallet/logout");
        await late;
        return { open, closed: store.state.liquid.requests.length };
      },
      [address, ...payloads],
    );
    expect(result).toEqual({ open: 1, closed: 0 });
  });

  test("a WalletConnect v1 connection is not restored into a closed wallet (AW-2026-132)", async ({
    page,
  }) => {
    await page.routeWebSocket(/bridge\.example/, () => undefined);
    await mockAccount(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    await saveWalletConnectV1(page, address);
    const result = await page.evaluate(async () => {
      const host = document.querySelector("#app") as StoreHost | null;
      const store = host?.__vue_app__?.config.globalProperties.$store;
      if (!store) throw new Error("no store");
      // Pressed twice: every connection must still exist only once.
      await Promise.all([store.dispatch("wc/enableWc1"), store.dispatch("wc/enableWc1")]);
      const open = store.state.wc.connectors.length;
      const late = store.dispatch("wc/enableWc1");
      await store.dispatch("wallet/logout");
      await late;
      return { open, closed: store.state.wc.connectors.length, enabled: !!store.state.wc.wc1Enabled };
    });
    expect(result).toEqual({ open: 1, closed: 0, enabled: false });
  });

  test("a saved WalletConnect v1 connection survives a password change, a lost one is named (AW-2026-132)", async ({
    page,
  }) => {
    const password = "Another-Pass-99";
    await page.routeWebSocket(/bridge\.example/, () => undefined);
    await mockAccount(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    await saveWalletConnectV1(page, address);
    await dispatchStore(page, "wallet/changePassword", {
      passw1: DEFAULT_WALLET_PASSWORD,
      passw2: password,
      passw3: password,
    });
    const enable = async () => {
      await spaNavigate(page, `/account/connect/${address}`);
      await page.getByRole("tab", { name: "WalletConnect v1" }).click();
      await page.getByRole("button", { name: "Enable WalletConnect v1" }).click();
      await expect(page.locator("#uriWc1")).toBeVisible();
    };
    await lockAndUnlock(page, password);
    await enable();
    await expect(page.getByText("Old dApp")).toBeVisible();
    await expect(page.locator(".p-toast-message")).toHaveCount(0);

    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open("AWallet");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const wc = open.result.transaction("wc", "readwrite").objectStore("wc");
            const row = wc.get("client-1");
            row.onsuccess = () => {
              const put = wc.put({ ...(row.result as object), data: "unreadable" });
              put.onerror = () => reject(put.error);
              put.onsuccess = () => {
                open.result.close();
                resolve();
              };
            };
          };
        }),
    );
    await lockAndUnlock(page, password);
    await enable();
    await expect(page.locator(".p-toast-message").first()).toContainText("could not be read: 1");
    await expect(page.getByText("Old dApp")).toHaveCount(0);
  });

  test("an ARC-200 transfer names its receiver and amount in the row (AW-2026-126)", async ({ page }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    const receiver = algosdk.generateAccount().addr.toString();
    await dispatchStore(page, "liquid/init");
    const txn = algosdk.encodeUnsignedTransaction(arc200Transfer(address, receiver, 5_000_000n));
    const payload = await encodeLiquidMessage(
      buildRequest(LiquidReference.signTransactionsRequest, {
        providerId: "test",
        txns: [{ txn: Buffer.from(txn).toString("base64") }],
      }),
    );
    await commitStore(page, "liquid/upsertSession", {
      requestId: "r1",
      origin: "https://liquid.example",
      address,
      status: "connected",
    });
    await dispatchStore(page, "liquid/handleMessage", { requestId: "r1", payload });
    await spaNavigate(page, `/account/connect/${address}`);
    await page.getByRole("tab", { name: /Liquid/i }).click();

    const line = page.getByTestId("direct-tx-line");
    await expect(line).toContainText("arc200_transfer 5000000");
    await expect(line).toContainText(shortAddress(receiver));

    // The Sign all page reads the same transaction.
    await page.evaluate(async () => {
      const host = document.querySelector("#app") as StoreHost | null;
      const store = host?.__vue_app__?.config.globalProperties.$store;
      const request = store?.state.liquid.requests[0] as { transactions: { txn: object }[] };
      await store?.dispatch("signer/toSignArray", { txs: [request.transactions[0].txn] });
    });
    await spaNavigate(page, "/signAll");
    await expect(page.getByTestId("signall-receiver")).toContainText(shortAddress(receiver));
    await expect(page.getByTestId("signall-token-amount")).toContainText("5000000");
    await expect(page.getByTestId("signall-token-holder")).toHaveCount(0);

    // `transferFrom` takes the tokens of someone else: the row says of whom.
    const holder = algosdk.generateAccount().addr.toString();
    const from = algosdk.encodeUnsignedTransaction(
      algosdk.makeApplicationCallTxnFromObject({
        sender: address,
        appIndex: 77,
        onComplete: algosdk.OnApplicationComplete.NoOpOC,
        appArgs: [
          algosdk.ABIMethod.fromSignature("arc200_transferFrom(address,address,uint256)bool").getSelector(),
          algosdk.ABIType.from("address").encode(holder),
          algosdk.ABIType.from("address").encode(receiver),
          algosdk.ABIType.from("uint256").encode(1000n),
        ],
        suggestedParams,
      }),
    );
    const second = await encodeLiquidMessage(
      buildRequest(LiquidReference.signTransactionsRequest, {
        providerId: "test",
        txns: [{ txn: Buffer.from(from).toString("base64") }],
      }),
    );
    await spaNavigate(page, "/accounts");
    await dispatchStore(page, "liquid/handleMessage", { requestId: "r1", payload: second });
    await page.evaluate(async () => {
      const host = document.querySelector("#app") as StoreHost | null;
      const store = host?.__vue_app__?.config.globalProperties.$store;
      const requests = store?.state.liquid.requests as { transactions: { txn: object }[] }[];
      const last = requests[requests.length - 1];
      await store?.dispatch("signer/toSignArray", { txs: [last.transactions[0].txn] });
    });
    await spaNavigate(page, "/signAll");
    await expect(page.getByTestId("signall-token-holder")).toContainText(shortAddress(holder));
    await expect(page.getByTestId("signall-receiver")).toContainText(shortAddress(receiver));
  });

  test("a WalletConnect proposal is shown with a bounded name and https links only", async ({ page }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const account = await activeAccount(page);
    await commitStore(page, "wc/setWeb3wallet", {});
    await commitStore(page, "wc/addSessionProposal", {
      id: 5,
      params: {
        proposer: {
          metadata: {
            name: "N".repeat(5000),
            description: "",
            url: "http://plain.example",
            icons: ["http://plain.example/icon.png"],
          },
        },
      },
    });
    await spaNavigate(page, `/account/connect/${account}`);
    await page.getByRole("tab", { name: /WalletConnect.*2|v2/i }).click();
    const name = page.getByText(/N{100}/).first();
    await expect(name).toBeVisible();
    expect((await name.innerText()).trim().length).toBeLessThanOrEqual(512);
    // The declared address is there to be read, but not as a link.
    await expect(page.getByTestId("peer-address")).toHaveText("http://plain.example");
    await expect(page.locator('[href^="http://plain.example"], [src^="http://plain.example"]')).toHaveCount(0);
  });

  test("the Sign all page names and opens a contract deletion (AW-2026-126)", async ({ page }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    const call = (appIndex: number, onComplete: algosdk.OnApplicationComplete) =>
      Buffer.from(
        algosdk.encodeUnsignedTransaction(
          algosdk.makeApplicationCallTxnFromObject({ sender: address, appIndex, onComplete, suggestedParams }),
        ),
      ).toString("base64");
    const payload = await encodeLiquidMessage(
      buildRequest(LiquidReference.signTransactionsRequest, {
        providerId: "test",
        txns: [
          { txn: call(4242, algosdk.OnApplicationComplete.DeleteApplicationOC) },
          { txn: call(4343, algosdk.OnApplicationComplete.NoOpOC) },
        ],
      }),
    );
    await commitStore(page, "liquid/upsertSession", {
      requestId: "r1",
      origin: "https://liquid.example",
      address,
      status: "connected",
    });
    await dispatchStore(page, "liquid/handleMessage", { requestId: "r1", payload });
    await page.evaluate(async () => {
      const host = document.querySelector("#app") as StoreHost | null;
      const store = host?.__vue_app__?.config.globalProperties.$store;
      const request = store?.state.liquid.requests[0] as { transactions: { txn: object }[] };
      await store?.dispatch("signer/toSignArray", { txs: request.transactions.map((tx) => tx.txn) });
    });
    await spaNavigate(page, "/signAll");
    await expect(page.getByTestId("signall-app-action")).toHaveText(["Delete application", "NoOp"]);
    await expect(page.getByTestId("signall-app-id")).toHaveText([/4242/, /4343/]);
    // Only the deletion starts opened.
    await expect(page.locator(".p-datatable-row-expansion")).toHaveCount(1);
  });

  test("a contract is not called verified on the word of a node set by hand (AW-2026-125)", async ({
    page,
  }) => {
    const program = new Uint8Array([10, 129, 1]);
    await mockAccount(page);
    await mockAlgod(page);
    await page.route(/\/v2\/applications\/77/, (route) =>
      route.fulfill({
        json: {
          id: 77,
          params: {
            creator: algosdk.getApplicationAddress(1).toString(),
            "approval-program": Buffer.from(program).toString("base64"),
            "clear-state-program": Buffer.from(program).toString("base64"),
          },
        },
      }),
    );
    // The registry knows this program and the method.
    await page.route(/arc56-registry\//i, (route) =>
      route.request().url().endsWith(".arc56.json")
        ? route.fulfill({
            json: {
              name: "Known token",
              methods: [
                {
                  name: "arc200_transfer",
                  args: [
                    { name: "to", type: "address" },
                    { name: "value", type: "uint256" },
                  ],
                  returns: { type: "bool" },
                },
              ],
            },
          })
        : route.fulfill({ status: 404, json: {} }),
    );
    await setupFreshWallet(page);
    const account = await activeAccount(page);
    const receiver = algosdk.generateAccount().addr.toString();
    const txn = algosdk.encodeUnsignedTransaction(arc200Transfer(account, receiver, 5n));
    const path = `/sign/${account}/${Buffer.from(txn).toString("base64url")}`;
    const verified = page.locator(".arc56-trust-title");
    await spaNavigate(page, path);
    await expect(page.getByText("Known token")).toBeVisible();
    await expect(verified).toBeVisible();
    await expect(page.getByTestId("arc56-unverified-node")).toHaveCount(0);

    // Without a network name the transaction can still be signed, so it is still described.
    const unnamed = algosdk.encodeUnsignedTransaction(
      algosdk.makeApplicationCallTxnFromObject({
        sender: account,
        appIndex: 77,
        onComplete: algosdk.OnApplicationComplete.NoOpOC,
        appArgs: arc200Transfer(account, receiver, 6n).applicationCall?.appArgs.slice(),
        suggestedParams: { ...suggestedParams, genesisID: undefined },
      }),
    );
    await spaNavigate(page, `/account/${account}`);
    await expect(page.locator("h1")).toContainText("Account overview");
    await spaNavigate(page, `/sign/${account}/${Buffer.from(unnamed).toString("base64url")}`);
    await expect(page.getByText("Known token")).toBeVisible();

    await spaNavigate(page, `/account/${account}`);
    await expect(page.locator("h1")).toContainText("Account overview");
    await dispatchStore(page, "config/setHosts", {
      env: "custom",
      envName: "Custom",
      algod: "https://my-node.example",
      algodToken: "token",
    });
    await spaNavigate(page, path);
    await expect(page.getByTestId("arc56-unverified-node")).toBeVisible();
    await expect(verified).toHaveCount(0);
  });
});
