// Checks on what a node says and what a node is given (AW-2026-134, AW-2026-135).
import { test, expect } from "@playwright/test";
import { checkSuggestedRounds } from "../../src/scripts/nodeRounds";
import { PUBLIC_NODE_TOKEN, hostsForNetworkSwitch } from "../../src/scripts/nodeHosts";

test.describe("checkSuggestedRounds (AW-2026-135)", () => {
  test("accepts the usual window, with and without an indexer round", () => {
    expect(checkSuggestedRounds(100, 1100)).toBeUndefined();
    expect(checkSuggestedRounds(100n, 1100n, 100n)).toBeUndefined();
    expect(checkSuggestedRounds(100n, 1100n, 95)).toBeUndefined();
  });

  test("refuses a window that is too long or runs backwards", () => {
    expect(checkSuggestedRounds(100, 1101)).toBe("window");
    expect(checkSuggestedRounds(100, 99)).toBe("window");
  });

  test("refuses a first round far ahead of the indexer", () => {
    expect(checkSuggestedRounds(1100, 2100, 100)).toBeUndefined();
    expect(checkSuggestedRounds(1101, 2101, 100)).toBe("future");
    expect(checkSuggestedRounds(50_000_000, 50_001_000, 40_000_000)).toBe("future");
  });

  test("a node behind the indexer is not a problem here", () => {
    expect(checkSuggestedRounds(100, 1100, 5000)).toBeUndefined();
  });
});

test.describe("hostsForNetworkSwitch (AW-2026-134)", () => {
  const hosts = { algod: "https://algod", participation: "", indexer: "https://indexer" };

  test("a network without its own tokens never keeps the previous ones", () => {
    expect(hostsForNetworkSwitch(hosts)).toEqual({
      ...hosts,
      algodToken: PUBLIC_NODE_TOKEN,
      participationToken: PUBLIC_NODE_TOKEN,
      indexerToken: PUBLIC_NODE_TOKEN,
    });
  });

  test("a network's own tokens are used", () => {
    expect(hostsForNetworkSwitch({ ...hosts, algodToken: "mine" })?.algodToken).toBe("mine");
  });

  test("a network without nodes leaves the user's configuration alone", () => {
    expect(hostsForNetworkSwitch({ algod: "", participation: "", indexer: "" })).toBeUndefined();
  });
});
