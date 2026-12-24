import { test, expect } from "@playwright/test";

test.describe("Branding", () => {
  // The second path is the retired v1 name that deployed configs may still use.
  for (const logo of ["/img/wallet-v2-color.svg", "/img/biatec-wallet.svg"]) {
    test(`Biatec badge is shown for LOGO ${logo}`, async ({ page }) => {
      await page.route("**/config.json", (route) =>
        route.fulfill({ json: { LOGO: logo } })
      );
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/faq");
      const badge = page.getByTestId("biatec-logo");
      await expect(badge).toBeVisible();
      await expect(badge).toHaveAttribute("alt", "Biatec Wallet");
      await expect(page.getByTestId("awallet-logo")).toHaveCount(0);
      await expect
        .poll(() =>
          badge.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)
        )
        .toBeGreaterThan(0);
      // Undistorted (701.4 x 180), wide enough to be legible, inside a phone screen.
      const box = await badge.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width / box!.height).toBeCloseTo(701.4 / 180, 1);
      expect(box!.width).toBeGreaterThanOrEqual(120);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    });
  }

  test("AWallet logo stays the default outside biatec.io", async ({ page }) => {
    await page.goto("/faq");
    await expect(page.getByTestId("awallet-logo")).toBeVisible();
    await expect(page.getByTestId("biatec-logo")).toHaveCount(0);
  });

  test("every icon in the web app manifest exists with its declared size", async ({
    page,
  }) => {
    await page.goto("/faq");
    const icons: { src: string; sizes: string }[] = (
      await (await page.request.get("/manifest.json")).json()
    ).icons;
    expect(icons.length).toBeGreaterThan(0);
    for (const icon of icons) {
      const size = await page.evaluate(async (src) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        return `${img.naturalWidth}x${img.naturalHeight}`;
      }, icon.src);
      expect(size).toBe(icon.sizes);
    }
  });
});
