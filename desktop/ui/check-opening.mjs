// Run against the packaged renderer. Hold app.read independently of the
// animation clock so fast and slow machines exercise the same handoff.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const ui = resolve(process.argv[2] ?? "build/companion-managed", "ui");
const out = resolve("build/companion-ui-check");
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });

async function launch({ reducedMotion = "no-preference", instant = false } = {}) {
  const page = await browser.newPage({ reducedMotion, viewport: { width: 1060, height: 760 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install({ time: new Date("2025-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2025-01-01T00:01:00Z"));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "https://companion.test") return route.abort();
    return route.fulfill({ path: resolve(ui, "." + url.pathname) });
  });
  await page.addInitScript((instant) => {
    let receive;
    window.chrome ??= {};
    window.chrome.webview = {
      addEventListener(_, fn) {
        receive = fn;
      },
      postMessage({ id, action }) {
        if (action !== "app.read") return;
        window.completeRead = (error) =>
          receive({
            data: {
              id,
              ok: !error,
              error,
              data: { activeId: null, active: null, profiles: [], accessEnabled: false },
            },
          });
        if (instant) window.completeRead();
      },
    };
  }, instant);
  const logo =
    reducedMotion === "reduce"
      ? null
      : page.waitForResponse(
          (response) => response.request().resourceType() === "fetch" && response.url().endsWith(".svg"),
        );
  await page.goto("https://companion.test/index.html");
  await page.waitForFunction(() => !!window.completeRead, null, { polling: 30 });
  if (logo) await (await logo).finished();
  await page.clock.runFor(64);
  return {
    page,
    canvas: page.locator(".opening"),
    async close() {
      assert.deepEqual(errors, []);
      await page.close();
    },
  };
}

try {
  {
    const { page, canvas, close } = await launch();
    await page.clock.runFor(240);
    assert.equal(await canvas.count(), 1);
    assert.equal(await canvas.evaluate((c) => getComputedStyle(c).pointerEvents), "none");
    await page.screenshot({ path: resolve(out, "opening-cut.png") });
    await page.clock.runFor(480);
    await page.screenshot({ path: resolve(out, "opening-reveal.png") });
    await page.clock.runFor(370);
    assert.equal(await canvas.count(), 0);
    assert.ok(await page.getByText("Carregando o estado local…").isVisible());
    await page.evaluate(() => window.completeRead());
    await page.getByRole("button", { name: "Novo personagem" }).waitFor();
    assert.equal(await canvas.count(), 0);
    await close();
  }
  {
    const { page, canvas, close } = await launch({ instant: true });
    assert.ok(await page.getByRole("button", { name: "Novo personagem" }).isVisible());
    assert.equal(await canvas.getAttribute("data-ready"), "true");
    await page.clock.runFor(650);
    await page.screenshot({ path: resolve(out, "opening-warm.png") });
    await page.getByRole("tab", { name: "Ajustes" }).click();
    assert.equal(await canvas.count(), 0);
    assert.equal(await page.getByRole("tab", { name: "Ajustes" }).getAttribute("aria-selected"), "true");
    await close();
  }
  {
    const { page, canvas, close } = await launch();
    await page.clock.runFor(440);
    await page.evaluate(() => window.completeRead());
    await page.getByRole("button", { name: "Novo personagem" }).waitFor();
    await page.clock.runFor(220);
    const distance = await canvas.evaluate((c) => {
      const rect = c.getBoundingClientRect();
      const mark = document.querySelector(".title-drag picture").getBoundingClientRect();
      return Math.hypot(rect.x + rect.width / 2 - mark.x - mark.width / 2,
        rect.y + rect.height / 2 - mark.y - mark.height / 2);
    });
    assert.ok(distance < 1, "Late read should hand off to the header");
    await page.clock.runFor(440);
    assert.equal(await canvas.count(), 0);
    await close();
  }
  {
    const { page, canvas, close } = await launch();
    await page.evaluate(() => window.completeRead("Falha de leitura"));
    await page.getByRole("alert").waitFor();
    assert.ok(await canvas.isHidden());
    await page.clock.runFor(32);
    assert.equal(await canvas.count(), 0);
    await close();
  }
  {
    const { page, canvas, close } = await launch({ reducedMotion: "reduce" });
    assert.equal(await canvas.count(), 0);
    assert.ok(await page.getByAltText("Regexile").isVisible());
    await close();
  }
  console.log("Opening: slow and instant reads, first click, errors and reduced motion passed.");
} finally {
  await browser.close();
}
