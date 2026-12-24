import { test, expect } from "@playwright/test";
import {
  AWALLET_LOGO,
  BIATEC_WALLET_LOGO,
  isBiatecDomain,
  isBiatecLogo,
} from "../../src/scripts/branding";

test.describe("branding", () => {
  test("the v2 badge and the retired v1 path both select the Biatec logo", () => {
    expect(isBiatecLogo(BIATEC_WALLET_LOGO)).toBe(true);
    // Still named by runtime configs written before the rebranding.
    expect(isBiatecLogo("/img/biatec-wallet.svg")).toBe(true);
  });

  test("other logos are not the Biatec logo", () => {
    expect(isBiatecLogo(AWALLET_LOGO)).toBe(false);
    expect(isBiatecLogo("")).toBe(false);
  });

  test("only biatec.io and its subdomains are Biatec domains", () => {
    expect(isBiatecDomain("biatec.io")).toBe(true);
    expect(isBiatecDomain("wallet.biatec.io")).toBe(true);
    expect(isBiatecDomain("notbiatec.io")).toBe(false);
    expect(isBiatecDomain("www.a-wallet.net")).toBe(false);
  });
});
