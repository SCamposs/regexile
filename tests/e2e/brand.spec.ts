import { expect, test } from "@playwright/test";

test("Regexile uses the new mark in desktop and mobile navigation and resolves its metadata", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/maps");
  const logo = page.getByRole("complementary").getByRole("img", { name: "Regexile", exact: true });
  await expect(logo).toHaveAttribute("src", "/brand/regexile-lockup-v1.1.svg");
  await logo.evaluate((image: HTMLImageElement) => image.decode());
  const rendered = await logo.boundingBox();
  expect(rendered!.width / rendered!.height).toBeCloseTo(439.46 / 112, 2);

  const svgIcon = page.locator('link[rel="icon"][type="image/svg+xml"]');
  await expect(svgIcon).toHaveAttribute("href", "/brand/regexile-symbol-v1.svg");
  await expect(await page.request.get((await svgIcon.getAttribute("href"))!)).toBeOK();
  await expect(page.locator('link[rel="icon"][href^="/favicon.ico"]')).toHaveCount(1);
  const ico = await page.request.get("/favicon.ico");
  await expect(ico).toBeOK();
  const icoBody = await ico.body();
  const icoWidths = Array.from({ length: icoBody.readUInt16LE(4) }, (_, index) => icoBody[6 + index * 16] || 256);
  expect(icoWidths).toEqual(expect.arrayContaining([16, 32, 48, 256]));

  async function expectPng(path: string, side: string) {
    const response = await page.request.get(path);
    await expect(response).toBeOK();
    expect(response.headers()["content-type"]).toContain("image/png");
    const bytes = await response.body();
    expect(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`).toBe(side);
  }

  const apple = page.locator('link[rel="apple-touch-icon"]');
  await expect(apple).toHaveAttribute("href", "/brand/regexile-apple-touch-180-v1.png");
  await expect(apple).toHaveAttribute("sizes", "180x180");
  await expectPng((await apple.getAttribute("href"))!, "180x180");

  const manifestLink = page.locator('link[rel="manifest"]');
  const response = await page.request.get((await manifestLink.getAttribute("href"))!);
  await expect(response).toBeOK();
  const manifest = await response.json();
  expect(manifest.icons).toEqual([
    { src: "/brand/regexile-icon-192-v1.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/brand/regexile-icon-512-v1.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/brand/regexile-maskable-512-v1.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ]);
  for (const icon of manifest.icons) await expectPng(icon.src, icon.sizes);

  const sharing = new URL((await page.locator('meta[property="og:image"]').getAttribute("content"))!);
  expect(sharing.protocol).toBe("https:");
  expect(sharing.pathname).toBe("/brand/regexile-share-v1.1.png");
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute("content", sharing.href);
  await expectPng(sharing.pathname, "1200x630");

  await page.setViewportSize({ width: 320, height: 720 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  const mobile = page.getByRole("dialog", { name: "Regexile navigation" });
  const mobileLogo = mobile.getByRole("img", { name: "Regexile", exact: true });
  await expect(mobileLogo).toBeVisible();
  await expect(mobileLogo).toHaveAttribute("src", "/brand/regexile-lockup-v1.1.svg");
  await mobileLogo.evaluate((image: HTMLImageElement) => image.decode());
  const mobileBrandBox = await mobileLogo.boundingBox();
  const closeBox = await mobile.getByRole("button", { name: "Close navigation" }).boundingBox();
  expect(mobileBrandBox!.x + mobileBrandBox!.width).toBeLessThan(closeBox!.x);
});
