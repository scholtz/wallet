// AW-2026-132: a WalletConnect client of a closed wallet stays closed and writes nothing.
import { test, expect } from "@playwright/test";
import { Core } from "@walletconnect/core";
import { createWalletConnectSessions } from "../../src/shared/wcLifecycle";
import { WCKeyValueStore } from "../../src/shared/WCKeyValueStore";

function fakeCore() {
  const calls: string[] = [];
  return {
    calls,
    heartbeat: { stop: () => void calls.push("heartbeat.stop") },
    relayer: {
      transportOpen: async () => void calls.push("open"),
      restartTransport: async () => void calls.push("restart"),
      transportClose: async () => void calls.push("close"),
      connect: async () => void calls.push("connect"),
      toEstablishConnection: async () => void calls.push("establish"),
    },
  };
}

test("closing is final: the core cannot reconnect afterwards", async () => {
  const sessions = createWalletConnectSessions();
  const core = fakeCore();
  let detached = 0;
  let closedCallbacks = 0;
  const session = sessions.open(core, { detach: () => detached++ });
  session.onClose(() => closedCallbacks++);
  await core.relayer.transportOpen();
  expect(session.closed).toBe(false);

  sessions.closeAll();
  sessions.closeAll();
  expect(session.closed).toBe(true);
  expect(detached).toBe(1);
  expect(closedCallbacks).toBe(1);

  // What the core does by itself when the browser comes back online.
  await core.relayer.transportOpen();
  await core.relayer.restartTransport();
  // What it does before sending a request or a subscription.
  await expect(core.relayer.toEstablishConnection()).rejects.toThrow(/closed/);
  await expect(core.relayer.connect()).rejects.toThrow(/closed/);
  expect(core.calls).toEqual(["open", "heartbeat.stop", "close"]);
});

test("every client is closed, also when one fails, and new ones are unaffected", async () => {
  const sessions = createWalletConnectSessions();
  const first = fakeCore();
  first.heartbeat.stop = () => {
    throw new Error("broken");
  };
  first.relayer.transportClose = async () => {
    throw new Error("relay unreachable");
  };
  const second = fakeCore();
  sessions.open(first, { detach: () => undefined });
  sessions.open(second, { detach: () => undefined });
  sessions.closeAll();
  expect(second.calls).toContain("close");

  const next = fakeCore();
  expect(sessions.open(next, { detach: () => undefined }).closed).toBe(false);
  expect(next.calls).toEqual([]);
});

test("a listener registered after closing runs at once", () => {
  const sessions = createWalletConnectSessions();
  const session = sessions.open(fakeCore(), { detach: () => undefined });
  sessions.closeAll();
  let ran = false;
  session.onClose(() => (ran = true));
  expect(ran).toBe(true);
});

test("the wallet opened next gets a new core from the real library, not the closed one", () => {
  const newStore = () => new WCKeyValueStore(async () => undefined);
  const sessions = createWalletConnectSessions();
  const firstStore = newStore();
  const first = new Core({ projectId: "test", storage: firstStore });
  // The library shares one core per page; both store modules of one wallet session get it.
  const shared = new Core({ projectId: "test", storage: newStore() });
  expect(shared).toBe(first);
  sessions.open(first, firstStore);
  sessions.closeAll();

  const nextStore = newStore();
  const next = new Core({ projectId: "test", storage: nextStore });
  expect(next).not.toBe(first);
  expect(next.storage).toBe(nextStore);
  expect(next.relayer).not.toBe(first.relayer);
  sessions.open(next, nextStore);
  sessions.closeAll();
});

test("a detached store neither reads nor writes the wallet opened next", async () => {
  const dispatched: string[] = [];
  const store = new WCKeyValueStore(async (type: string | { type: string }) => {
    dispatched.push(String(type));
    return "value";
  });
  expect(await store.getItem("k")).toBe("value");
  await store.setItem("k", 1);
  expect(dispatched).toEqual(["wallet/wcGetItem", "wallet/wcSetItem"]);

  store.detach();
  await store.setItem("k", 2);
  await store.removeItem("k");
  expect(await store.getItem("k")).toBeUndefined();
  expect(await store.getKeys()).toEqual([]);
  expect(await store.getEntries()).toEqual([]);
  expect(dispatched).toHaveLength(2);
});
