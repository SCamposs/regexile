import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { build } from "esbuild";

const out = resolve("build/companion-ui-check");
await mkdir(out, { recursive: true });
await build({
  entryPoints: ["desktop/ui/index.tsx"], bundle: true, outfile: resolve(out, "app.js"),
  external: ["./fonts/*"], define: { "process.env.NODE_ENV": '"production"' }, jsx: "automatic",
});

const resources = {
  "/": ["desktop/ui/index.html", "text/html"],
  "/app.js": [resolve(out, "app.js"), "text/javascript"],
  "/app.css": [resolve(out, "app.css"), "text/css"],
  "/regexile-lockup-v1.1.svg": ["public/brand/regexile-lockup-v1.1.svg", "image/svg+xml"],
  "/regexile-symbol-v1.svg": ["public/brand/regexile-symbol-v1.svg", "image/svg+xml"],
  "/fonts/dignitary-grandeur-regular.ttf": ["public/fonts/dignitary-grandeur-regular.ttf", "font/ttf"],
};

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 760, height: 690 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const issues = [];
  page.on("pageerror", error => issues.push(error.message));
  async function assertClearance(first, second) {
    await first.waitFor();
    await second.waitFor();
    const a = await first.boundingBox();
    const b = await second.boundingBox();
    assert.ok(a && b, "Both neighbors must be visible");
    const gap = Math.max(b.x - a.x - a.width, a.x - b.x - b.width,
      b.y - a.y - a.height, a.y - b.y - b.height);
    assert.ok(gap >= 8, `Controls need clearance for hover and focus outlines, got ${gap}px`);
  }
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    const asset = url.hostname === "companion.test" && resources[url.pathname];
    if (!asset) return route.abort();
    return route.fulfill({ contentType: asset[1], body: await readFile(asset[0]) });
  });
  await page.addInitScript(() => {
    const listeners = [];
    let state = { activeId: null, active: null, accessEnabled: false, profiles: [],
      mcpCommand: '[mcp_servers.regexile_character]\ncommand = "node"\nargs = ["mcp.cjs"]' };
    window.mockRequestLog = [];
    window.emit = data => listeners.forEach(listener => listener({ data }));
    const at = new Date().toISOString();
    const fields = {
      level: { value: 42, unit: "points" }, life: { value: 812, unit: "points" }, maximumLife: { value: 840, unit: "points" },
      mana: { value: 214, unit: "points" }, spirit: { value: 60, unit: "points" },
      fireResistance: { value: 34, unit: "percent" }, coldResistance: { value: -12, unit: "percent" },
      lightningResistance: { value: 21, unit: "percent" },
    };
    window.chrome ??= {};
    window.chrome.webview = {
      addEventListener(event, listener) {
        if (event === "message") listeners.push(listener);
      },
      postMessage({ id, action, payload }) {
        window.mockRequestLog.push({ action, payload });
        queueMicrotask(() => {
          let data = state;
          if (action === "characterCreate") {
            const profile = { label: payload.label, id: "test-profile" };
            state = { ...state, activeId: profile.id, profiles: [profile], active: {
              ...profile, observations: {}, unknownFields: ["maximumLife", "maximumMana", "energyShield", "spirit"], lastCaptureAt: null,
              session: [], candidates: [], reference: null,
            } };
            data = state;
          } else if (action === "capture.confirm") {
            state = { ...state, active: { ...state.active,
              observations: Object.fromEntries(Object.entries(fields).map(([key, val]) => [key, { ...val, source: "panel", capturedAt: at }])),
              unknownFields: ["maximumMana", "energyShield", "chaosResistance"],
              lastCaptureAt: at,
            } };
            data = { ...state, updatedFields: ["life"] };
          } else if (action === "capture.hotkey") {
            data = { key: payload.key };
          } else if (action === "characterAccess") {
            state = { ...state, accessEnabled: payload.enabled };
            data = state;
          } else if (action === "characterPobLink") {
            state = { ...state, active:{...state.active,pobCharacter:payload.name} };
            data = state;
          } else if (action === "build.refreshPob") {
            state = { ...state, active:{...state.active,reference:{sheet:"Referência da ponte",capturedAt:at,equipment:[]}} };
            data = {...state,pobNotice:"Referência atualizada pelo PoB2."};
          } else if (action === "item.add") {
            state = { ...state, active: { ...state.active, candidates: [{
              id: "test-item", label: "Elmo de teste", description: payload.text, capturedAt: at,
            }] } };
            data = state;
          } else if (["build.import", "build.reload", "build.paste"].includes(action)) {
            const sheet = action === "build.paste" ? "Referência colada 840" :
              action === "build.import" ? "Referência inicial 669" : "Referência atualizada 706";
            state = { ...state, referenceReloadAvailable: action !== "build.paste", active: {
              ...state.active, reference: { sheet, capturedAt: at, equipment: [] },
            } };
            data = state;
          } else if (action === "session.open") {
            return window.emit({ id, ok: false, error: "Leitura do registro indisponível." });
          } else if (action === "window.compact") {
            window.emit({ event: "window", data: { compact: payload.compact, pinned: true, maximized: false } });
          }
          window.emit({ id, ok: true, data });
        });
      },
    };
  });
  await page.goto("http://companion.test/");
  const brand = page.locator(".title-drag img");
  await brand.evaluate(image => image.decode());
  assert.match(await brand.evaluate(image => image.currentSrc), /\/regexile-lockup-v1\.1\.svg$/);
  const settings = page.getByRole("button", { name: "Configurar atalho" });
  await settings.click().catch(async error => {
    throw new Error([error.message, await page.locator("body").innerText(), ...issues].join("\n"));
  });
  await page.getByRole("combobox", { name: "Combinação" }).click();
  await page.getByRole("option", { name: "Alt + Shift + C", exact: true }).click();
  await page.getByText("O atalho fica ativo até fechar o Companion.").waitFor();
  await page.evaluate(() => {
    window.emit({ event: "state", data: { activeId: null, active: null, accessEnabled: false, profiles: [],
      pendingCapture: { observedLabel: null, fields: { life: { value: 812, unit: "points" } }, conflicts: [] },
    } });
    window.emit({ event: "capture", data: { status: "done", message: "Associe a captura ao personagem." } });
  });
  await page.getByRole("heading", { name: "Associe esta captura" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Selecione ou crie um personagem" }).isDisabled(), true);
  await page.getByRole("button", { name: "Novo personagem" }).click();
  await page.getByRole("textbox", { name: "Nome do personagem" }).fill("Deadeye de teste");
  await page.getByRole("button", { name: "Criar perfil" }).click();
  await page.getByRole("button", { name: "Salvar em Deadeye de teste" }).click();
  await page.getByText("812", { exact: true }).waitFor();
  assert.equal(await page.getByRole("heading", { name: "Associe esta captura" }).count(), 0);
  await page.getByText(/Painel ·/).first().waitFor();
  await assertClearance(page.getByRole("combobox", { name: "Personagem" }),
    page.getByRole("button", { name: "Novo personagem" }));
  await page.getByRole("tab", { name: "Personagem" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await page.getByRole("heading", { name: "Referência do PoB2" }).waitFor();
  await page.getByRole("button", { name: "Importar build" }).click();
  await page.getByRole("button", { name: "Recarregar arquivo salvo" }).click();
  await page.getByRole("button", { name: "Ver referência do PoB2" }).click();
  await page.getByText("Referência atualizada 706").waitFor();
  assert.deepEqual(await page.evaluate(() => window.mockRequestLog.find(event => event.action === "build.reload")?.payload),
    { profileId: "test-profile" });
  await page.getByRole("button", { name: "Colar código do PoB2" }).click();
  await page.getByText("Referência colada 840").waitFor();
  assert.equal(await page.getByRole("button", { name: "Recarregar arquivo salvo" }).count(), 0);
  assert.deepEqual(await page.evaluate(() => window.mockRequestLog.find(event => event.action === "build.paste")?.payload),
    { profileId: "test-profile" });
  await page.getByRole("button", { name: "Vincular personagem do PoB2" }).click();
  await page.getByRole("textbox", { name: "Nome exato do personagem no jogo" }).fill("Ranger_com_nome_longo_para_teste_de_layout");
  await page.getByRole("button", { name: "Vincular personagem", exact: true }).click();
  await page.getByRole("button", { name: "Atualizar do PoB2" }).click();
  await page.getByText("Referência atualizada pelo PoB2.").waitFor();
  const refreshPob = page.getByRole("button", { name: "Atualizar do PoB2" });
  const configurePob = page.getByRole("button", { name: "Configurar ponte do PoB2" });
  for (const width of [760, 410, 330]) {
    await page.setViewportSize({ width, height: 550 });
    await refreshPob.focus();
    await page.keyboard.press("Tab");
    await configurePob.hover();
    assert.equal(await configurePob.evaluate(element => element.matches(":focus-visible:hover")), true);
    await assertClearance(refreshPob, configurePob);
    await assertClearance(page.getByText(/^Vinculado a /), configurePob);
    assert.equal(await page.locator(".scroll-viewport").evaluate(view => view.scrollWidth <= view.clientWidth), true);
  }
  await page.screenshot({ path: resolve(out, "equipment-hover.png") });
  if (await configurePob.getAttribute("aria-expanded") !== "true") await configurePob.click();
  await assertClearance(page.getByRole("button", { name: "Vincular personagem", exact: true }),
    page.getByRole("button", { name: "Instalar ponte no PoB2" }));
  await page.getByRole("textbox", { name: "Texto do item" }).fill("Descrição de teste");
  await page.getByRole("button", { name: "Registrar item" }).click();
  await assertClearance(page.getByRole("button", { name: "Elmo de teste" }),
    page.getByRole("button", { name: "Remover item" }));
  await page.setViewportSize({ width: 760, height: 690 });
  await page.getByRole("tab", { name: "Ajustes" }).click();
  await page.getByRole("button", { name: "Liberar leitura" }).click();
  await page.getByText("Leitura liberada").waitFor();
  await page.getByRole("button", { name: "Configurar no Codex" }).click();
  await page.getByText(/mcp_servers.regexile_character/).waitFor();
  await page.getByRole("button", { name: "Configurar no ChatGPT web" }).click();
  await page.getByRole("button", { name: "Copiar pedido de configuração web" }).waitFor();
  await page.setViewportSize({ width: 330, height: 390 });
  const webSetup = page.getByRole("button", { name: "Configurar no ChatGPT web" });
  await assertClearance(page.getByRole("button", { name: "Copiar configuração", exact: true }), webSetup);
  const separation = await webSetup.evaluate(trigger => {
    const panel = document.getElementById(trigger.getAttribute("aria-controls"));
    const intro = panel.querySelector("p").getBoundingClientRect();
    const action = panel.querySelector("button").getBoundingClientRect();
    return {
      triggerToText: intro.top - trigger.getBoundingClientRect().bottom,
      textToAction: action.top - intro.bottom,
      horizontalOverflow: document.body.scrollWidth > document.body.clientWidth,
    };
  });
  assert.ok(separation.triggerToText >= 12);
  assert.ok(separation.textToAction >= 10);
  assert.equal(separation.horizontalOverflow, false);
  await page.setViewportSize({ width: 760, height: 690 });
  await page.getByRole("button", { name: "Retirar acesso" }).click();
  await page.getByText("Leitura bloqueada").waitFor();
  await page.getByRole("button", { name: "Abrir Client.txt" }).click();
  await page.getByRole("alert").getByText("Leitura do registro indisponível.").waitFor();
  await page.getByRole("tab", { name: "Personagem" }).click();
  await page.getByRole("heading", { name: "Resistências" }).waitFor();
  await page.getByText("-12%", { exact: true }).waitFor();
  await page.screenshot({ path: resolve(out, "profile.png") });
  const desktopAxe = await new AxeBuilder({ page }).analyze();
  assert.deepEqual(desktopAxe.violations.map(issue => issue.id), []);
  await page.getByRole("button", { name: /Campos sem leitura/ }).click();
  await page.setViewportSize({ width: 330, height: 390 });
  await page.waitForFunction(() => document.querySelector(".title-drag img").currentSrc.endsWith("/regexile-symbol-v1.svg"));
  await brand.evaluate(image => image.decode());
  await page.screenshot({ path: resolve(out, "small.png") });
  assert.equal(await page.locator("body").evaluate(body => body.scrollWidth <= body.clientWidth), true);
  assert.equal(await page.locator(".scroll-viewport").evaluate(view => view.scrollHeight > view.clientHeight), true);
  await page.setViewportSize({ width: 430, height: 218 });
  await page.evaluate(() => window.emit({ event: "window", data: { compact: true, pinned: true, maximized: false } }));
  await page.getByRole("button", { name: "Ver detalhes" }).waitFor();
  await page.screenshot({ path: resolve(out, "capture.png") });
  await page.getByRole("button", { name: "Ver detalhes" }).click();
  await page.getByRole("tab", { name: "Personagem" }).waitFor();
  const confirmation = await page.evaluate(() => window.mockRequestLog.find(event => event.action === "capture.confirm")?.payload);
  assert.deepEqual(confirmation, { profileId: "test-profile" });
  assert.deepEqual(issues, []);
  console.log("Base UI · atalho, captura, seleção de perfil, revogação, teclado, rolagem, Axe e modo compacto");
} finally {
  await browser.close();
}
