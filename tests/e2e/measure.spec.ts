import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

test("production catalogue and farm measurements", async ({ browser }) => {
  const directory = ".local/evidence/" + (process.env.REGEXILE_BASELINE === "1" ? "before" : "after");
  mkdirSync(directory, { recursive: true });
  const samples: { path: string; width: number; overflow: number }[] = [];
  for (const path of ["/maps", "/farms/ritual"]) {
    for (const width of [1440, 390, 1440, 1440, 320, 768, 1024, 1920]) {
      const page = await browser.newPage({ viewport: { width, height: width < 750 ? 844 : 900 } });
      await page.goto(path, {waitUntil: "load"});
      await page.evaluate(() => document.fonts.ready);
      await page.waitForLoadState("networkidle");
      const metrics = await page.evaluate(() => {
        const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          jsBytes: resources.filter(r => r.name.includes(".js") && r.initiatorType === "script")
            .reduce((n,r) => n + r.encodedBodySize, 0),
          documentBytes: nav.encodedBodySize,
          loadMs: Math.round(nav.loadEventEnd),
          fcpMs: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime),
        };
      });
      const first = !samples.some(s => s.path === path && s.width === width);
      samples.push({ path, width, ...metrics });
      if (first) await page.screenshot({ path: directory + "/" + path.slice(1).replaceAll("/", "-") + "-" + width + ".png", animations: "disabled" });
      await page.close();
    }
  }
  writeFileSync(directory + "/metrics.json", JSON.stringify(samples, null, 2));
  console.table(samples);
  expect(samples.filter(sample => sample.overflow > 0)).toEqual([]);
});
