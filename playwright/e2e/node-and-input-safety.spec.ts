// What a node may be told and may say (AW-2026-134, -135), and input that used to be changed
// silently (AW-2026-137).
import { test, expect, type Page } from "@playwright/test";
import algosdk from "algosdk";
import {
  activeAccount,
  createBasicAccount,
  dispatchStore,
  setupFreshWallet,
  spaNavigate,
} from "../support/wallet";
import { mockAccount, mockAlgod, seedAssetCache } from "../support/chain";

interface VNodeLike {
  props?: Record<string, ((value: string) => void) | undefined> | null;
  component?: { subTree: VNodeLike } | null;
  children?: VNodeLike[] | string | object | null;
}

interface StoreHost extends Element {
  _vnode?: VNodeLike;
  __vue_app__?: {
    config: {
      globalProperties: {
        $store: {
          state: { config: Record<string, string> };
          dispatch: (type: string, payload?: object) => Promise<object | undefined>;
        };
      };
    };
  };
}

const config = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector("#app") as StoreHost | null;
    const c = host?.__vue_app__?.config.globalProperties.$store.state.config;
    return { env: c?.env, algod: c?.algod, algodToken: c?.algodToken, indexerToken: c?.indexerToken };
  });

const mockIndexerRound = (page: Page, round: number) =>
  page.route(/\/health$/, (route) =>
    route.fulfill({
      json: { round, "db-available": true, "is-migrating": false, message: "", version: "1" },
    }),
  );

const GENESIS_BYTES = "wGHE2Pwdvd7S12BL5FaOP20EGYesN73ktiC1qzkkit8=";
/** The header of the indexer's latest block, made `ageMinutes` ago. */
const mockIndexerBlock = (page: Page, ageMinutes: number) =>
  page.route(/\/v2\/blocks\/\d+/, (route) =>
    route.fulfill({
      json: {
        "genesis-hash": GENESIS_BYTES,
        "genesis-id": "mainnet-v1.0",
        "previous-block-hash": GENESIS_BYTES,
        "transactions-root": GENESIS_BYTES,
        "transactions-root-sha256": GENESIS_BYTES,
        seed: GENESIS_BYTES,
        round: 100,
        timestamp: Math.floor(Date.now() / 1000) - ageMinutes * 60,
      },
    }),
  );

/** The camera component's event for a decoded QR code, as if a code had been held in front of it. */
async function scanQr(page: Page, text: string) {
  await page.evaluate((code) => {
    const find = (node?: VNodeLike | null): ((value: string) => void) | undefined => {
      if (!node || typeof node !== "object") return undefined;
      if (typeof node.props?.onDecode === "function") return node.props.onDecode;
      const inner = find(node.component?.subTree);
      if (inner) return inner;
      const children = Array.isArray(node.children) ? node.children : [];
      for (const child of children) {
        const found = find(child as VNodeLike);
        if (found) return found;
      }
      return undefined;
    };
    const decode = find((document.querySelector("#app") as StoreHost | null)?._vnode);
    if (!decode) throw new Error("no QR scanner on the page");
    decode(code);
  }, text);
}

test.describe("Node and input safety", () => {
  test.describe.configure({ timeout: 180000 });

  test("a private node token is not sent to the next network's node (AW-2026-134)", async ({
    page,
  }) => {
    const secret = "private-token-of-my-own-node";
    const leaked: string[] = [];
    await mockAccount(page);
    page.on("request", (request) => {
      const sent = Object.values(request.headers()).some((value) => value.includes(secret));
      if (sent && new URL(request.url()).hostname !== "my-node.example") leaked.push(request.url());
    });
    await page.route("https://my-node.example/**", (route) => route.fulfill({ json: {} }));
    await setupFreshWallet(page);
    await dispatchStore(page, "config/setHosts", {
      algod: "https://my-node.example",
      algodToken: secret,
      indexer: "https://my-node.example",
      indexerToken: secret,
    });
    expect((await config(page)).algodToken).toBe(secret);

    await dispatchStore(page, "config/setEnv", { env: "testnet-v1.0" });
    const after = await config(page);
    expect(after.env).toBe("testnet-v1.0");
    expect(after.algod).not.toContain("my-node.example");
    expect(after.algodToken).not.toBe(secret);
    expect(after.indexerToken).not.toBe(secret);
    const stored = await page.evaluate(() => JSON.stringify(localStorage));
    expect(stored).not.toContain(secret);

    await dispatchStore(page, "algod/getCheckedTransactionParams").catch(() => undefined);
    expect(leaked).toEqual([]);
  });

  test("a host typed in the settings does not get the previous node's token (AW-2026-134)", async ({
    page,
  }) => {
    await mockAccount(page);
    await page.route(/(my-node|other-node)\.example/, (route) => route.fulfill({ json: {} }));
    await setupFreshWallet(page);
    await dispatchStore(page, "config/setHosts", {
      env: "custom",
      envName: "Custom",
      algod: "https://my-node.example",
      algodToken: "private-token",
    });
    await spaNavigate(page, "/settings");
    await expect(page.locator("#algodToken")).toHaveValue("private-token");
    const host = page.locator("#algodHost");
    // Neither a cleared field nor retyping a character costs the token.
    await host.fill("");
    await host.blur();
    await expect(page.locator(".p-toast-message").first()).toContainText("full address");
    await expect(host).toHaveValue("https://my-node.example");
    // A refused address is not left standing next to the token field, which belongs to the old host.
    await host.fill("other-node.example:4001");
    await host.blur();
    await expect(host).toHaveValue("https://my-node.example");
    expect(await config(page)).toMatchObject({ algod: "https://my-node.example", algodToken: "private-token" });
    await host.fill("https://my-node.exampl");
    await host.fill("https://my-node.example");
    await host.blur();
    expect((await config(page)).algodToken).toBe("private-token");

    await host.fill("https://other-node.example");
    await host.blur();
    await expect(page.locator("#algodToken")).not.toHaveValue("private-token");
    await expect.poll(async () => (await config(page)).algod).toBe("https://other-node.example");
    expect((await config(page)).algodToken).not.toBe("private-token");
    // The new node's token is entered afterwards.
    await page.locator("#algodToken").fill("token-of-the-other");
    await expect.poll(async () => (await config(page)).algodToken).toBe("token-of-the-other");
  });

  for (const [label, indexerRound] of [
    ["in step with", 100],
    ["behind", 5000],
  ] as const) {
    test(`a node ${label} the indexer is accepted (AW-2026-135)`, async ({ page }) => {
      await mockAccount(page);
      await mockAlgod(page);
      await mockIndexerRound(page, indexerRound);
      await setupFreshWallet(page);
      await dispatchStore(page, "algod/getCheckedTransactionParams");
    });
  }

  test("a node that reports a round far in the future is refused (AW-2026-135)", async ({
    page,
  }) => {
    await mockAccount(page);
    await mockAlgod(page, { lastRound: 5_000_000 });
    await mockIndexerRound(page, 100);
    await mockIndexerBlock(page, 0);
    await setupFreshWallet(page);
    await expect(dispatchStore(page, "algod/getCheckedTransactionParams")).rejects.toThrow(
      /far ahead of the indexer/,
    );
  });

  test("an indexer that stopped syncing does not stop payments (AW-2026-135)", async ({ page }) => {
    await mockAccount(page);
    await mockAlgod(page, { lastRound: 5_000_000 });
    await mockIndexerRound(page, 100);
    await mockIndexerBlock(page, 90);
    await setupFreshWallet(page);
    await dispatchStore(page, "algod/getCheckedTransactionParams");
  });

  test("own nodes stay configured on a network without a participation host (AW-2026-134)", async ({
    page,
  }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    await dispatchStore(page, "config/setEnv", { env: "testnet-v1.0" });
    await page.route("https://my-node.example/**", (route) => route.fulfill({ json: {} }));
    await dispatchStore(page, "config/setHosts", {
      algod: "https://my-node.example",
      algodToken: "my-token",
    });
    const account = await activeAccount(page);
    await spaNavigate(page, "/accounts");
    await spaNavigate(page, `/account/${account}`);
    await expect(page.locator("h1")).toContainText("Account overview");
    await page.waitForTimeout(3000);
    expect(await config(page)).toMatchObject({
      env: "testnet-v1.0",
      algod: "https://my-node.example",
      algodToken: "my-token",
    });
  });

  test("a slow node lookup for an earlier network does not undo a newer switch", async ({
    page,
  }) => {
    await mockAccount(page);
    // The lookup the first account page starts for mainnet takes longer than the user's switch.
    await page.route(/AlgorandPublicData\/.*mainnet-v1\.0/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      await route.fulfill({ json: [] }).catch(() => undefined);
    });
    await setupFreshWallet(page);
    await dispatchStore(page, "config/setEnv", { env: "testnet-v1.0" });
    expect((await config(page)).env).toBe("testnet-v1.0");
    await page.waitForTimeout(16000);
    const after = await config(page);
    expect(after.env).toBe("testnet-v1.0");
    expect(after.algod).toContain("testnet");
  });

  test("own nodes entered while a network switch still loads are kept (AW-2026-134)", async ({
    page,
  }) => {
    await mockAccount(page);
    let slow = false;
    await page.route(/AlgorandPublicData\/algod\/testnet-v1\.0/, async (route) => {
      if (slow) await new Promise((resolve) => setTimeout(resolve, 6000));
      await route.fulfill({ json: [] }).catch(() => undefined);
    });
    await page.route("https://my-node.example/**", (route) => route.fulfill({ json: {} }));
    await setupFreshWallet(page);
    await spaNavigate(page, "/settings");
    await expect(page.locator("#env2")).toContainText("Mainnet");
    await page.waitForLoadState("networkidle");
    slow = true;
    const lookup = page.waitForResponse(/algod\/testnet-v1\.0/);
    await page.locator("#env2").click();
    await page.getByRole("option", { name: "Testnet" }).click();
    await page.locator("#env2").click();
    await page.getByRole("option", { name: "Custom" }).click();
    await page.locator("#algodHost").fill("https://my-node.example");
    await page.locator("#algodHost").blur();
    await expect.poll(async () => (await config(page)).env).toBe("custom");
    await lookup;
    await page.waitForTimeout(3000);
    await page.locator("#algodToken").fill("my-token");
    await expect.poll(async () => (await config(page)).algodToken).toBe("my-token");
    expect(await config(page)).toMatchObject({ env: "custom", algod: "https://my-node.example" });
  });

  test("a network without a known node is not shown over the previous one's node (AW-2026-134)", async ({
    page,
  }) => {
    await mockAccount(page);
    await page.route(/AlgorandPublicData\/genesis\/genesis-list\.json/, (route) =>
      route.fulfill({
        json: [
          { network: "mainnet-v1.0", name: "Algorand Mainnet", CAIP10: "a" },
          { network: "nonodes-v1.0", name: "No Nodes", CAIP10: "b" },
        ],
      }),
    );
    await page.route(/AlgorandPublicData\/.*nonodes-v1\.0/, (route) =>
      // An indexer alone does not make the network usable.
      route.fulfill({
        json: [
          {
            host: "https://listed.example",
            registrationRequired: !route.request().url().includes("/indexer/"),
          },
        ],
      }),
    );
    await page.route("https://my-node.example/**", (route) => route.fulfill({ json: {} }));
    await setupFreshWallet(page);
    await dispatchStore(page, "config/setHosts", {
      algod: "https://my-node.example",
      algodToken: "my-token",
    });
    await spaNavigate(page, "/settings");
    await expect(page.locator("#env2")).toContainText("Algorand Mainnet");
    await page.waitForLoadState("networkidle");
    await page.locator("#env2").click();
    await page.getByRole("option", { name: "No Nodes" }).click();
    await expect(page.locator(".p-toast-message").first()).toContainText("No public node");
    await expect(page.locator("#env2")).toContainText("Algorand Mainnet");
    expect(await config(page)).toMatchObject({
      env: "mainnet-v1.0",
      algod: "https://my-node.example",
      algodToken: "my-token",
    });
    // The next choice works as usual.
    await page.locator("#env2").click();
    await page.getByRole("option", { name: "Custom" }).click();
    await expect(page.locator("#algodToken")).toBeEnabled();
  });

  test("a link is not applied when the user picked another network meanwhile", async ({ page }) => {
    await mockAccount(page);
    await page.route(/AlgorandPublicData\/.*testnet-v1\.0/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.fulfill({ json: [] }).catch(() => undefined);
    });
    await setupFreshWallet(page);
    const applied = await page.evaluate(async () => {
      const host = document.querySelector("#app") as StoreHost | null;
      const store = host?.__vue_app__?.config.globalProperties.$store;
      if (!store) throw new Error("no store");
      const link = store.dispatch("config/switchEnvFromLink", {
        env: "testnet-v1.0",
        // The user confirms, then chooses Voi while the testnet nodes are looked up.
        confirm: () => {
          setTimeout(() => void store.dispatch("config/setEnv", { env: "voimain-v1.0" }), 0);
          return true;
        },
      });
      return { link: await link, env: store.state.config.env };
    });
    await expect.poll(async () => (await config(page)).env).toBe("voimain-v1.0");
    // Not "refused": the same link can be opened again.
    expect(applied.link).toBe("superseded");
  });

  test("a payment link overtaken by another network choice says so and can be opened again", async ({
    page,
  }) => {
    await mockAccount(page);
    let slow = true;
    await page.route(/AlgorandPublicData\/.*testnet-v1\.0/, async (route) => {
      if (slow) await new Promise((resolve) => setTimeout(resolve, 3000));
      await route.fulfill({ json: [] }).catch(() => undefined);
    });
    await setupFreshWallet(page);
    let dialogs = 0;
    page.on("dialog", (dialog) => {
      dialogs++;
      void dialog.accept();
    });
    const receiver = algosdk.generateAccount().addr.toString();
    const link = `/pay/${encodeURIComponent(`algorand://${receiver}?amount=1&network=testnet-v1.0`)}`;
    await spaNavigate(page, link);
    await expect.poll(() => dialogs).toBe(1);
    await dispatchStore(page, "config/setEnv", { env: "voimain-v1.0" });
    await expect(page.getByText(/network was changed while the payment link/).first()).toBeVisible();
    expect((await config(page)).env).toBe("voimain-v1.0");

    slow = false;
    await spaNavigate(page, "/settings");
    await spaNavigate(page, link);
    await expect.poll(async () => (await config(page)).env).toBe("testnet-v1.0");
    expect(dialogs).toBe(2);
  });

  test("an unreachable indexer does not stop payments (AW-2026-135)", async ({ page }) => {
    await mockAccount(page);
    await mockAlgod(page);
    await page.route(/\/health$/, (route) => route.abort());
    await setupFreshWallet(page);
    await dispatchStore(page, "algod/getCheckedTransactionParams");
  });

  test("a mistyped participant blocks the multisig instead of being left out (AW-2026-137)", async ({
    page,
  }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const own = await activeAccount(page);
    const friend = algosdk.generateAccount().addr.toString();
    await spaNavigate(page, "/new-account/multisig");
    await page.locator("#accountslist").fill(`${own}\n${friend.slice(0, 57)}`);
    await page.locator("#name").fill("Shared");
    await expect(page.getByTestId("multisig-invalid-lines")).toContainText(friend.slice(0, 57));
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(page.locator(".p-toast-message").first()).toBeVisible();
    await expect(page).toHaveURL(/\/new-account\/multisig/);

    // A repeated address is legal, but pointed out.
    await page.locator("#accountslist").fill(`${own}\n${own}\n${friend}`);
    await expect(page.getByTestId("multisig-invalid-lines")).toHaveCount(0);
    await expect(page.getByTestId("multisig-duplicates")).toContainText(own);

    await page.locator("#accountslist").fill(`${own}\n${friend}`);
    await expect(page.getByTestId("multisig-duplicates")).toHaveCount(0);
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(page).toHaveURL(/\/accounts/, { timeout: 30000 });
  });

  test("a scanned asset payment keeps its amount (AW-2026-137)", async ({ page }) => {
    const assetId = 31566704;
    await mockAccount(page, { assets: [{ assetId, amount: 50_000_000 }] });
    await mockAlgod(page);
    await setupFreshWallet(page);
    await seedAssetCache(page, [{ assetId, name: "USDC" }]);
    const { address } = await createBasicAccount(page, "Basic Account");
    const receiver = algosdk.generateAccount().addr.toString();
    await spaNavigate(page, `/accounts/pay/${address}`);
    await page.getByText("Pay to other account", { exact: true }).click();
    await page.getByRole("button", { name: "Toggle camera", exact: true }).click();
    await scanQr(page, `algorand://${receiver}?amount=2500000&asset=${assetId}`);

    const amount = page.getByRole("spinbutton").first();
    await expect(amount).toHaveValue(/^2[.,]5/);
    // It stays: the late asset load used to reset it.
    await page.waitForTimeout(1500);
    await expect(amount).toHaveValue(/^2[.,]5/);
    await expect(page.locator("#payTo")).toHaveValue(receiver);
  });

  test("a payment scanned in the asset already chosen keeps its amount (AW-2026-137)", async ({
    page,
  }) => {
    const assetId = 31566704;
    await mockAccount(page, { assets: [{ assetId, amount: 50_000_000 }] });
    await mockAlgod(page);
    await setupFreshWallet(page);
    await seedAssetCache(page, [{ assetId, name: "USDC" }]);
    const { address } = await createBasicAccount(page, "Basic Account");
    const scanned = algosdk.generateAccount().addr.toString();
    await spaNavigate(page, `/accounts/pay/${address}`);
    await page.getByText("Pay to other account", { exact: true }).click();
    // Chosen in the list, which holds the id as a bigint.
    await page.locator("#asset").click();
    await page.getByRole("option", { name: /USDC/ }).click();
    const amount = page.getByRole("spinbutton").first();
    await expect(page.locator("#asset")).toContainText("USDC");
    await page.waitForTimeout(1000);
    await page.getByRole("button", { name: "Toggle camera", exact: true }).click();
    await scanQr(page, `algorand://${scanned}?amount=2500000&asset=${assetId}`);

    await expect(page.locator("#payTo")).toHaveValue(scanned);
    await expect(amount).toHaveValue(/^2[.,]5/);
    await page.waitForTimeout(1500);
    await expect(amount).toHaveValue(/^2[.,]5/);
    await expect(page.locator("#payTo")).toHaveValue(scanned);
  });
});
