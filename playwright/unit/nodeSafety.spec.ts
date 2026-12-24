// Checks on what a node says and what a node is given (AW-2026-134, AW-2026-135).
import { test, expect } from "@playwright/test";
import { checkSuggestedRounds } from "../../src/scripts/nodeRounds";
import { PUBLIC_NODE_TOKEN, hostsForNetworkSwitch, isNodeHost, tokenForHost } from "../../src/scripts/nodeHosts";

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

  test("an indexer alone is not enough, a node alone is", () => {
    expect(hostsForNetworkSwitch({ ...hosts, algod: "" })).toBeUndefined();
    expect(hostsForNetworkSwitch({ ...hosts, indexer: "" })).toMatchObject({ algod: "https://algod", indexer: "" });
  });
});

test.describe("tokenForHost (AW-2026-134)", () => {
  const providers = [
    { host: "https://public.example", token: "public-token" },
    { host: "https://free.example" },
  ];
  const change = (from: string, to: string) => tokenForHost(providers, { from, to }, "secret");

  test("a listed provider gets its own token", () => {
    expect(change("https://mine.example", "https://public.example")).toBe("public-token");
    expect(change("https://mine.example", "https://free.example")).toBe(PUBLIC_NODE_TOKEN);
  });
  test("another server never gets the token, not even while its address is typed", () => {
    expect(change("https://mine.example", "https://other.example")).toBe(PUBLIC_NODE_TOKEN);
    expect(change("https://mine.example", "https://mine.example.evil.example")).toBe(PUBLIC_NODE_TOKEN);
    expect(change("https://mine.example", "http://mine.example")).toBe(PUBLIC_NODE_TOKEN);
    expect(change("https://mine.example", "https://mine.example:8443")).toBe(PUBLIC_NODE_TOKEN);
    expect(change("", "")).toBe(PUBLIC_NODE_TOKEN);
  });
  test("only a complete http(s) address counts as a host", () => {
    expect(isNodeHost("https://mine.example/algod")).toBe(true);
    expect(isNodeHost("http://localhost:4001")).toBe(true);
    for (const host of ["", "https://", "mine.example", "localhost:4001", "ftp://mine.example"]) {
      expect(isNodeHost(host), host).toBe(false);
    }
    expect(change("mine:1", "other:2")).toBe(PUBLIC_NODE_TOKEN);
  });
  test("a corrected path on the same server keeps it", () => {
    expect(change("https://mine.example", "https://mine.example/algod")).toBe("secret");
  });
});
