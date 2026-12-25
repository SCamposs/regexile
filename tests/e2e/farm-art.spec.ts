import { expect, test } from "@playwright/test";
import { gameAssets } from "../../src/content/game-assets";

test("current Ritual uses the illustrated altar and farm symbols decode on transparent backgrounds", async ({ page }) => {
  const symbols = Object.values(gameAssets).filter(({ src }) => src.startsWith("/reference/farms/"));
  expect(symbols).toHaveLength(8);
  await page.goto("/farms/current/ritual");
  const hero = page.locator(".farm-hero-art img");
  await expect(hero).toHaveAttribute("src", "/reference/farms/ritual-altar.svg");
  await expect(hero).toHaveAttribute("alt", "");
  for (const { src } of symbols) {
    const bounds = await page.evaluate(async path => {
      const image = new Image();
      image.src = path;
      await image.decode();
      const { naturalWidth: width, naturalHeight: height } = image;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, width, height).data;
      let opaque = 0;
      let clipped = false;
      for (let i = 0; i < width * height; i++) {
        const alpha = pixels[i * 4 + 3];
        if (alpha === 255) opaque++;
        if (alpha && (i < width || i >= width * (height - 1) || i % width === 0 || i % width === width - 1)) clipped = true;
      }
      return { width, height, clipped, visible: opaque > 0 };
    }, src);
    expect(bounds, src).toEqual({ width: 96, height: 96, clipped: false, visible: true });
  }
});
