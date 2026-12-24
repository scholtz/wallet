// What happens to keys when the wallet is closed and opened again (AW-2026-128 to -131, -137):
// they come back from the encrypted record, so everything here runs on a reopened wallet.
import { createPublicKey, verify } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import algosdk from "algosdk";
import {
  DEFAULT_WALLET_PASSWORD,
  createBasicAccount,
  dispatchStore,
  lockAndUnlock,
  setupFreshWallet,
  spaNavigate,
} from "../support/wallet";
import { mockAccount, mockAlgod, type MockedAccount } from "../support/chain";

interface StoreHost extends Element {
  __vue_app__?: {
    config: {
      globalProperties: {
        $store: {
          state: {
            wallet: { isOpen: boolean; privateAccounts: { addr: string; sk?: object }[] };
            direct: { sessions: object[] };
          };
          subscribe: (listener: (mutation: { type: string }) => void) => void;
          dispatch: (type: string, payload?: object) => Promise<object | boolean | undefined>;
        };
      };
    };
  };
}

const walletState = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector("#app") as StoreHost | null;
    const wallet = host?.__vue_app__?.config.globalProperties.$store.state.wallet;
    return {
      isOpen: !!wallet?.isOpen,
      addresses: wallet?.privateAccounts.map((a) => a.addr) ?? [],
      signable: wallet?.privateAccounts.filter((a) => a.sk).map((a) => a.addr) ?? [],
    };
  });

async function openExport(page: Page, address: string) {
  await spaNavigate(page, `/account/export/${address}`);
  await page.locator("#pwd").fill(DEFAULT_WALLET_PASSWORD);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
}

test.describe("Keys of a reopened wallet", () => {
  test.describe.configure({ timeout: 240000 });

  test("the exported mnemonic and Shamir shares are the real ones, and disappear on lock", async ({
    page,
  }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const { address, mnemonic } = await createBasicAccount(page, "Basic Account");
    await lockAndUnlock(page);

    await openExport(page, address);
    await page.getByRole("button", { name: "Algorand mnemonic", exact: true }).click();
    await expect(page.locator("code")).toHaveText(mnemonic);

    // Shamir: two of the shares must give back the same account (AW-2026-128).
    await page.getByRole("button", { name: "Shamir backup", exact: true }).click();
    await page.locator("#shamirMin").fill("2");
    await page.locator("#shamirCount").fill("3");
    await page.getByRole("button", { name: "Generate shamir mnemonics", exact: true }).click();
    const share = page.locator("code");
    await expect(share).toBeVisible();
    const first = (await share.innerText()).trim();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(share).not.toHaveText(first);
    const second = (await share.innerText()).trim();

    // Closing the wallet removes the secret from the page (AW-2026-137).
    await lockAndUnlock(page);
    await spaNavigate(page, `/account/export/${address}`);
    await expect(page.locator("#pwd")).toBeVisible();
    await expect(page.locator("#pwd")).toHaveValue("");
    await expect(page.locator("code")).toHaveCount(0);

    // Recovery is checked on a wallet that no longer has the account.
    await spaNavigate(page, `/account/${address}`);
    await page.getByRole("button", { name: "Delete account", exact: true }).click();
    await page.locator("#delete_account_password").fill(DEFAULT_WALLET_PASSWORD);
    await page.getByRole("button", { name: "Delete this account", exact: true }).click();
    await expect(page).toHaveURL(/\/accounts/, { timeout: 60000 });
    await spaNavigate(page, "/new-account/shamir");
    await page.locator("#mn0").fill(first);
    await page.getByRole("button", { name: "Add mnemonic", exact: true }).click();
    await page.locator("#mn1").fill(second);
    await page.locator("#name").fill("Recovered Account");
    await page.getByRole("button", { name: "Recover", exact: true }).click();
    await expect.poll(async () => (await walletState(page)).signable).toContain(address);
  });

  test("a phrase being created or entered is gone after a lock, also without the redirect", async ({
    page,
  }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    // Set by payment links: the wallet then stays on the current page after an unlock.
    await dispatchStore(page, "config/setNoRedirect");
    for (const path of ["ed25519", "import-ed25519", "email-password"]) {
      await spaNavigate(page, `/new-account/${path}`);
      const secret = page.locator(".p-password input").first();
      await expect(secret).toBeVisible();
      if (path !== "ed25519") await secret.fill("my secret words");
      const before = await secret.inputValue();
      expect(before).not.toBe("");
      await lockAndUnlock(page);
      await expect(page).not.toHaveURL(new RegExp(`/new-account/${path}`));
      const shown = await page
        .locator("input")
        .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
      expect(shown).not.toContain(before);
    }
  });

  test("deleting an account still needs the password after a reopen (AW-2026-129)", async ({
    page,
  }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    await lockAndUnlock(page);

    await spaNavigate(page, `/account/${address}`);
    await page.getByRole("button", { name: "Delete account", exact: true }).click();
    const confirm = page.getByRole("button", { name: "Delete this account", exact: true });
    await expect(page.locator("#delete_account_password")).toBeVisible();
    await expect(confirm).toBeDisabled();
    await page.locator("#delete_account_password").fill("not-the-password");
    await confirm.click();
    await expect(page.locator(".p-toast-message")).toContainText("Wrong password", {
      timeout: 60000,
    });
    expect((await walletState(page)).addresses).toContain(address);
  });

  test("a payment signed after a reopen carries a valid signature", async ({ page }) => {
    await mockAccount(page);
    const algod = await mockAlgod(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    await lockAndUnlock(page);

    await page.evaluate(async (addr) => {
      const host = document.querySelector("#app") as StoreHost | null;
      const store = host?.__vue_app__?.config.globalProperties.$store;
      const tx = await store?.dispatch("algod/preparePayment", {
        payTo: addr,
        payFrom: addr,
        amount: 1,
      });
      const signedTxn = await store?.dispatch("signer/signTransaction", { from: addr, tx });
      await store?.dispatch("algod/sendRawTransaction", { signedTxn });
    }, address);
    const signed = algod.submittedTransaction();
    expect(signed?.sig).toBeTruthy();
    const key = createPublicKey({
      format: "jwk",
      key: {
        kty: "OKP",
        crv: "Ed25519",
        x: Buffer.from(algosdk.decodeAddress(address).publicKey).toString("base64url"),
      },
    });
    const message = signed?.txn.bytesToSign() ?? new Uint8Array();
    expect(verify(null, message, key, signed?.sig ?? new Uint8Array())).toBe(true);
  });

  test("a wallet closed while it saves stays closed, and the new account is stored (AW-2026-131)", async ({
    page,
  }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const watched = algosdk.generateAccount().addr.toString();

    const after = await page.evaluate(async (addr) => {
      const host = document.querySelector("#app") as StoreHost | null;
      const store = host?.__vue_app__?.config.globalProperties.$store;
      if (!store) throw new Error("no store");
      const save = store.dispatch("wallet/addPublicAccount", { name: "Late", addr });
      const logout = store.dispatch("wallet/logout");
      await Promise.all([save, logout]);
      return {
        isOpen: store.state.wallet.isOpen,
        accounts: store.state.wallet.privateAccounts.length,
      };
    }, watched);
    expect(after).toEqual({ isOpen: false, accounts: 0 });

    await spaNavigate(page, "/");
    await page.locator("#wallet-pass").fill(DEFAULT_WALLET_PASSWORD);
    await page.locator("#new_wallet_button_open").click();
    await expect(page.locator("#new_wallet_button_open")).toHaveCount(0, { timeout: 90000 });
    expect((await walletState(page)).addresses).toContain(watched);
  });

  for (const [label, action, payload] of [
    ["a password change", "wallet/changePassword", { passw1: DEFAULT_WALLET_PASSWORD, passw2: "Another-Pass-99", passw3: "Another-Pass-99" }],
    ["an account deletion", "wallet/deleteAccount", { name: "Basic Account", pass: DEFAULT_WALLET_PASSWORD }],
    ["an account creation", "wallet/addEmailPasswordAccount", { name: "ARC76", email: "a@b.example", password: "x", savePassword: false }],
  ] as const) {
    test(`a wallet closed during ${label} stays closed (AW-2026-131)`, async ({ page }) => {
      await mockAccount(page);
      await setupFreshWallet(page);
      const { address } = await createBasicAccount(page, "Basic Account");
      const after = await page.evaluate(
        async ([type, data, addr]) => {
          const host = document.querySelector("#app") as StoreHost | null;
          const store = host?.__vue_app__?.config.globalProperties.$store;
          if (!store) throw new Error("no store");
          const running = store.dispatch(type, { ...data, addr }).catch(() => undefined);
          await store.dispatch("wallet/logout");
          await running;
          return {
            isOpen: store.state.wallet.isOpen,
            accounts: store.state.wallet.privateAccounts.length,
          };
        },
        [action, payload, address] as const,
      );
      expect(after).toEqual({ isOpen: false, accounts: 0 });
      // Nothing was changed: the old password opens the wallet and the account is still there.
      await spaNavigate(page, "/");
      await page.locator("#wallet-pass").fill(DEFAULT_WALLET_PASSWORD);
      await page.locator("#new_wallet_button_open").click();
      await expect(page.locator("#new_wallet_button_open")).toHaveCount(0, { timeout: 90000 });
      expect((await walletState(page)).signable).toContain(address);
    });
  }

  test("a key imported in one tab is not replaced by the watch-only copy of another (AW-2026-130)", async ({
    page,
    context,
  }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const account = algosdk.generateAccount();
    const address = account.addr.toString();
    await spaNavigate(page, "/new-account/watch");
    await page.locator("#address").fill(address);
    await page.locator("#name").fill("Watched");
    await page.getByRole("button", { name: "Watch account", exact: true }).click();
    await expect.poll(async () => (await walletState(page)).addresses).toContain(address);

    const other = await context.newPage();
    await mockAccount(other);
    await other.goto("/");
    await other.locator("#wallet-pass").fill(DEFAULT_WALLET_PASSWORD);
    await other.locator("#new_wallet_button_open").click();
    await expect(other.locator("#new_wallet_button_open")).toHaveCount(0, { timeout: 90000 });
    expect((await walletState(other)).signable).not.toContain(address);

    // The first tab imports the key; the second, still watch-only, then saves the wallet.
    await spaNavigate(page, "/new-account/import-ed25519");
    await page.locator("#mn").fill(algosdk.secretKeyToMnemonic(account.sk));
    await page.locator("#name").fill("Imported");
    await page.getByRole("button", { name: "Import account", exact: true }).click();
    await expect.poll(async () => (await walletState(page)).signable).toContain(address);
    await createBasicAccount(other, "Second tab");

    await expect.poll(async () => (await walletState(other)).signable).toContain(address);
    await lockAndUnlock(other);
    expect((await walletState(other)).signable).toContain(address);
    await openExport(other, address);
    await other.getByRole("button", { name: "Algorand mnemonic", exact: true }).click();
    await expect(other.locator("code")).toHaveText(algosdk.secretKeyToMnemonic(account.sk));
  });

  test("passwords and the backup on the settings page do not outlive the wallet (AW-2026-137)", async ({
    page,
  }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    await dispatchStore(page, "config/setNoRedirect");
    await spaNavigate(page, "/settings");
    await page.locator('input[type="password"]').first().fill("half typed password");
    await page.getByRole("button", { name: "Create backup" }).click();
    await expect(page.locator('a[download$=".dat"]')).toBeVisible();

    await lockAndUnlock(page);
    await expect(page).not.toHaveURL(/\/settings/);
    await spaNavigate(page, "/settings");
    await expect(page.getByRole("button", { name: "Create backup" })).toBeVisible();
    await expect(page.locator('a[download$=".dat"]')).toHaveCount(0);
    await expect(page.locator('input[type="password"]').first()).toHaveValue("");
  });

  test("WalletConnect works again after the wallet was locked (AW-2026-132)", async ({ page }) => {
    let sockets = 0;
    // Accepts the connection and never answers: no relay is reached.
    await page.routeWebSocket(/relay\.walletconnect/, () => {
      sockets++;
    });
    await mockAccount(page);
    await setupFreshWallet(page);
    await dispatchStore(page, "wc/init");
    await lockAndUnlock(page);
    await dispatchStore(page, "wc/init");
    const before = sockets;
    const uri = `wc:${"a".repeat(64)}@2?relay-protocol=irn&symKey=${"b".repeat(64)}`;
    // Not awaited: pairing waits for the relay's answer.
    await page.evaluate((link) => {
      const host = document.querySelector("#app") as StoreHost | null;
      void host?.__vue_app__?.config.globalProperties.$store.dispatch("wc/connectUri", { uri: link });
    }, uri);
    await expect.poll(() => sockets, { timeout: 20000 }).toBeGreaterThan(before);
  });

  test("the pairing code of a WalletConnect account does not stay after a lock (AW-2026-132)", async ({
    page,
  }) => {
    await page.routeWebSocket(/relay\.walletconnect/, () => undefined);
    await mockAccount(page);
    await setupFreshWallet(page);
    await dispatchStore(page, "config/setNoRedirect");
    await spaNavigate(page, "/new-account/wc");
    await expect(page.locator("h1")).toBeVisible();
    await lockAndUnlock(page);
    await expect(page).not.toHaveURL(/\/new-account\/wc/);
  });

  test("the 2FA setup and the ARC-14 login page are left when the wallet locks (AW-2026-137)", async ({
    page,
  }) => {
    await mockAccount(page);
    await mockAlgod(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    await dispatchStore(page, "config/setNoRedirect");

    await spaNavigate(page, `/arc14/${address}`);
    await page.locator("#realm").fill("Service#ARC14");
    await page.getByRole("button", { name: "Sign authentication transaction" }).click();
    await expect(page.locator("textarea")).toHaveValue(/^SigTx /);
    await lockAndUnlock(page);
    await expect(page).not.toHaveURL(/\/arc14\//);
    await spaNavigate(page, `/arc14/${address}`);
    await expect(page.locator("textarea")).toHaveValue("");

    await spaNavigate(page, "/new-account/2fa");
    await expect(page.locator("h1")).toBeVisible();
    await lockAndUnlock(page);
    await expect(page).not.toHaveURL(/\/new-account\/2fa/);
  });

  test("showing assets signs a price login only for an account that signs itself (AW-2026-128)", async ({
    page,
  }) => {
    const logins: (string | undefined)[] = [];
    await page.route(/api\.algorand\.scan\.biatec\.io\/api\/asset/, (route) => {
      const headers = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*, authorization",
      };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      logins.push(route.request().headers()["authorization"]);
      return route.fulfill({ json: [], headers });
    });
    const chain: MockedAccount = {};
    await mockAccount(page, chain);
    await mockAlgod(page);
    await setupFreshWallet(page);
    const { address: other } = await createBasicAccount(page, "Other Account");
    const { address } = await createBasicAccount(page, "Basic Account");
    await lockAndUnlock(page);
    await spaNavigate(page, `/account/assets/${address}`);
    await expect.poll(() => logins.length).toBeGreaterThan(0);
    expect(logins.at(-1)).toMatch(/^SigTx /);

    // Rekeyed away: its key is still in the wallet, but cannot sign for it any more.
    // Recorded, not looked for on screen: an error toast is gone again by itself.
    const errorToasts: string[] = [];
    page.on("console", (message) => {
      if (message.text().startsWith("Error:")) errorToasts.push(message.text());
    });
    chain.authAddr = algosdk.generateAccount().addr.toString();
    await spaNavigate(page, "/accounts");
    const before = logins.length;
    await spaNavigate(page, `/account/assets/${address}`);
    await expect.poll(() => logins.length).toBeGreaterThan(before);
    expect(logins.at(-1)).toBeUndefined();

    // Rekeyed to another account of this wallet: its key could sign, but would link the two.
    chain.authAddr = other;
    await spaNavigate(page, "/accounts");
    const beforeOther = logins.length;
    await spaNavigate(page, `/account/assets/${address}`);
    await expect.poll(() => logins.length).toBeGreaterThan(beforeOther);
    expect(logins.slice(before)).toEqual(logins.slice(before).map(() => undefined));
    // Naming the missing signer once is intended; an attempt to sign with it is not.
    expect(errorToasts.filter((text) => !text.includes("is currently signed by"))).toEqual([]);
  });

  test("the connected sites of a closed wallet are not loaded late (AW-2026-131)", async ({ page }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const { address } = await createBasicAccount(page, "Basic Account");
    const loaded = await page.evaluate(async (addr) => {
      const host = document.querySelector("#app") as StoreHost | null;
      const store = host?.__vue_app__?.config.globalProperties.$store;
      if (!store) throw new Error("no store");
      const site = {
        origin: "https://dapp.example.com",
        addresses: [addr],
        genesisHash: "wGHE2Pwdvd7S12BL5FaOP20EGYesN73ktiC1qzkkit8",
        createdAt: 1,
        lastUsedAt: 1,
      };
      await store.dispatch("direct/updateSessions", () => [site]);
      await store.dispatch("direct/loadSavedSessions");
      const open = store.state.direct.sessions.length;
      let lateCommits = 0;
      store.subscribe((mutation) => {
        if (mutation.type === "direct/setSessions") lateCommits++;
      });
      const late = store.dispatch("direct/loadSavedSessions").catch(() => undefined);
      await store.dispatch("wallet/logout");
      await late;
      return { open, lateCommits, sessions: store.state.direct.sessions.length };
    }, address);
    expect(loaded).toEqual({ open: 1, lateCommits: 0, sessions: 0 });
  });

  test("deleting a watch-only account keeps the key another tab imported for it (AW-2026-130)", async ({
    page,
    context,
  }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const account = algosdk.generateAccount();
    const address = account.addr.toString();
    await dispatchStore(page, "wallet/addPublicAccount", { name: "Watched", addr: address });

    const other = await context.newPage();
    await mockAccount(other);
    await other.goto("/");
    await other.locator("#wallet-pass").fill(DEFAULT_WALLET_PASSWORD);
    await other.locator("#new_wallet_button_open").click();
    await expect(other.locator("#new_wallet_button_open")).toHaveCount(0, { timeout: 90000 });
    expect((await walletState(other)).signable).not.toContain(address);

    await spaNavigate(page, "/new-account/import-ed25519");
    await page.locator("#mn").fill(algosdk.secretKeyToMnemonic(account.sk));
    await page.locator("#name").fill("Imported");
    await page.getByRole("button", { name: "Import account", exact: true }).click();
    await expect.poll(async () => (await walletState(page)).signable).toContain(address);
    // The import page is left once the wallet is saved.
    await expect(page).not.toHaveURL(/import-ed25519/);

    await dispatchStore(other, "wallet/deleteAccount", { name: "Watched", addr: address });
    await expect(other.locator(".p-toast-message").first()).toContainText("imported in another tab");
    expect((await walletState(other)).signable).toContain(address);
    // Now it holds a key: the password is needed, and with it the account goes.
    await dispatchStore(other, "wallet/deleteAccount", { name: "Imported", addr: address });
    expect((await walletState(other)).signable).toContain(address);
    await dispatchStore(other, "wallet/deleteAccount", {
      name: "Imported",
      addr: address,
      pass: DEFAULT_WALLET_PASSWORD,
    });
    await lockAndUnlock(other);
    expect((await walletState(other)).addresses).not.toContain(address);
  });

  test("deleting a wallet deletes its saved WalletConnect v1 connections (AW-2026-137)", async ({
    page,
  }) => {
    await mockAccount(page);
    await setupFreshWallet(page);
    const rows = (add: string[]) =>
      page.evaluate(
        (names) =>
          new Promise<string[]>((resolve, reject) => {
            const open = indexedDB.open("AWallet");
            open.onerror = () => reject(open.error);
            open.onsuccess = () => {
              const wc = open.result.transaction("wc", "readwrite").objectStore("wc");
              names.forEach((name) => wc.put({ id: `c-${name}`, name, addr: "A", data: "x" }));
              const all = wc.getAll();
              all.onerror = () => reject(all.error);
              all.onsuccess = () => {
                open.result.close();
                resolve(all.result.map((row: { name: string }) => row.name).sort());
              };
            };
          }),
        add,
      );
    const name = await page.evaluate(() => localStorage.getItem("lastUsedWallet") ?? "");
    expect(name).not.toBe("");
    expect(await rows([name, "~another wallet"])).toEqual([name, "~another wallet"]);
    await dispatchStore(page, "wallet/destroyWallet", { pass: "wrong password" });
    expect(await rows([])).toHaveLength(2);
    await dispatchStore(page, "wallet/destroyWallet", { pass: DEFAULT_WALLET_PASSWORD });
    expect(await rows([])).toEqual(["~another wallet"]);
  });
});
