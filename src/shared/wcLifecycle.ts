/**
 * Lifetime of the WalletConnect v2 clients of one wallet session (AW-2026-132).
 *
 * The WalletConnect core has no "destroy": `relayer.transportClose()` only closes the socket, and
 * the core reopens it by itself after the browser goes offline and online again (it clears its
 * "explicitly closed" flag on `offline`). A client left over from a closed wallet could then
 * receive requests, and write its storage into the wallet opened next. Closing a session here is
 * final: the storage is detached and the relayer can no longer connect.
 *
 * Structural types only (no runtime imports), so it runs in the Node unit tests.
 */
interface RelayerLike {
  transportOpen: (relayUrl?: string) => Promise<void>;
  restartTransport: (relayUrl?: string) => Promise<void>;
  transportClose: () => Promise<void>;
}

export interface WalletConnectCoreLike {
  relayer: RelayerLike;
  heartbeat: { stop: () => void };
}

interface DetachableStore {
  /** After this the store reads nothing and writes nothing. */
  detach: () => void;
}

export interface WalletConnectSession {
  readonly closed: boolean;
  /** Runs when the session closes (e.g. to remove event listeners); at once if it already is. */
  onClose: (callback: () => void) => void;
}

const refuseToConnect = async (): Promise<void> => {
  // Resolves instead of throwing: the core calls this from its own event handlers.
};

const bestEffort = (step: () => void): void => {
  try {
    step();
  } catch (error) {
    console.error("Failed to close a WalletConnect client", error);
  }
};

/** For the relayer's own requests: resolving would let its provider open a socket by itself. */
const refuseToSend = async (): Promise<never> => {
  throw new Error("The wallet of this WalletConnect client is closed");
};

/**
 * The library keeps its core on `globalThis` and hands that same object to every later
 * `new Core()`. A closed core must not be found there, or WalletConnect would stay dead (and bound
 * to the detached storage) for the wallet opened next in this tab.
 */
const forgetGlobalCore = (core: WalletConnectCoreLike): void => {
  for (const [key, value] of Object.entries(globalThis)) {
    if (!key.startsWith("_walletConnectCore_") || value !== core) continue;
    Reflect.deleteProperty(globalThis, key);
    Reflect.deleteProperty(globalThis, `${key}_count`);
  }
};

/** Tracks every client a store module creates, so that all of them can be closed on logout. */
export function createWalletConnectSessions() {
  const closers = new Set<() => void>();
  return {
    open(core: WalletConnectCoreLike, store: DetachableStore): WalletConnectSession {
      const callbacks: Array<() => void> = [];
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        bestEffort(() => store.detach());
        bestEffort(() => forgetGlobalCore(core));
        callbacks.forEach(bestEffort);
        bestEffort(() => core.heartbeat.stop());
        bestEffort(() => {
          core.relayer.transportOpen = refuseToConnect;
          core.relayer.restartTransport = refuseToConnect;
          // Not in the library's types: every request and subscription connects through these.
          Object.assign(core.relayer, {
            connect: refuseToSend,
            toEstablishConnection: refuseToSend,
          });
        });
        // Not awaited: a hanging relay must never block logout.
        bestEffort(() => {
          core.relayer.transportClose().catch((error: Error) => {
            console.error("Failed to close WalletConnect relay transport", error);
          });
        });
      };
      closers.add(close);
      return {
        get closed() {
          return closed;
        },
        onClose(callback) {
          if (closed) bestEffort(callback);
          else callbacks.push(callback);
        },
      };
    },
    closeAll(): void {
      const all = Array.from(closers);
      closers.clear();
      all.forEach((close) => close());
    },
  };
}
