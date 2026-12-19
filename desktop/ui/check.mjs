import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { build } from "esbuild";

const out = resolve("build/companion-ui-check");
const packageDir = resolve(process.argv[2] ?? "build/companion-managed");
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
  "/game-assets/poe2-tree-1-0.json": ["public/game-assets/poe2-tree-1-0.json", "application/json"],
  "/game-assets/poe2-pob-tree-1-0.json": [resolve(packageDir, "ui/game-assets/poe2-pob-tree-1-0.json"), "application/json"],
  "/game-assets/poe2-passives-1-0.webp": ["public/game-assets/poe2-passives-1-0.webp", "image/webp"],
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
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async text => {
        if (window.denyClipboardWrite) throw new Error("Clipboard API denied by host");
        window.copiedText = text;
      } },
    });
    document.execCommand = command => {
      const selected = document.activeElement;
      if (command !== "copy" || !(selected instanceof HTMLTextAreaElement)) return false;
      window.copiedText = selected.value.slice(selected.selectionStart, selected.selectionEnd);
      return true;
    };
    let state = { activeId: null, active: null, accessEnabled: false, analysisEnabled:false, profiles: [],
      mcpCommand: '[mcp_servers.regexile_character]\ncommand = "node"\nargs = ["mcp.cjs"]' };
    window.mockRequestLog = [];
    window.emit = data => listeners.forEach(listener => listener({ data }));
    const at = new Date().toISOString();
    let refreshes = 0;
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
              ...profile, reference: null,
            } };
            data = state;
          } else if (action === "characterDelete" && payload.id === state.activeId) {
            state = { ...state, activeId:null, active:null, accessEnabled:false, profiles:[], notice:"Perfil excluído do Companion." };
            data = state;
          } else if (action === "characterAccess") {
            state = { ...state, accessEnabled: payload.enabled, analysisEnabled:payload.enabled };
            data = state;
          } else if (action === "characterPobLink") {
            state = { ...state, active:{...state.active,pobCharacter:payload.name} };
            data = state;
          } else if (["focus.open","characterSetFocus","characterClearFocus"].includes(action)) {
            const focus=action==="characterClearFocus" ? undefined : {source:action==="focus.open"?"planner":"pob",label:"Ice Shot alvo",ascendancy:"Deadeye",targetLevel:null,skills:[{name:"Ice Shot",supports:[]}],passives:[],nodes:[],equipment:[]};
            state={...state,active:{...state.active,focus}};
            data=state;
          } else if (action === "pob.install") {
            state = { ...state, pobConfigured:true };
            data = state;
          } else if (action === "build.update") {
            const capturedAt = new Date(Date.parse(at) + 1000 * ++refreshes).toISOString();
            state = { ...state, active:{...state.active,reference:{sheet:"Referência da ponte",capturedAt,equipment:[]}} };
            data = state;
          } else if (action === "recommendations.read") {
            const importedAt=state.active?.reference?.capturedAt;
            data={profileId:state.activeId,report:state.analysisEnabled && importedAt && window.mockReport ? {
              ...window.mockReport, importedAt, createdAt:at,
            }:null};
          } else if (action === "build.analysis") {
            data = {
              profileId:payload.profileId, importedAt:state.active.reference.capturedAt, engineAvailable:true,
              version:"0.26.0", level:44, skill:"Ice Shot", skillKey:"1", skills:[{id:"1",label:"Ice Shot"}],
              weaponSet:1, gear:[{slot:"Helmet",description:"Test Hat · 49 Life"}], metrics:{Life:669,TotalDPS:1200,FireResist:-33},
              tree:{id:"1",title:"Principal",version:"1_0",nodes:[1140],weapons:{1:[],2:[],3:[]},jewels:[],overrides:[],attributes:{}},
            };
          } else if (action === "build.compare") {
            data = {before:{Life:669,FireResist:-33},after:{Life:706,FireResist:-42},delta:{Life:37,FireResist:-9}};
          } else if (action === "build.tree") {
            data = {status:"calculated",examined:20,eligible:20,limitations:"Cenário de teste.",
              paths:[{nodeId:35987,path:[1140,15507,48401,35987],points:3,attributes:[],changes:{TotalDPS:100,Life:21},
                metric:"TotalDPS",percent:8.33,percentPerPoint:2.77,dpsPercent:8.33,dpsPercentPerPoint:2.77}]};
          }
          window.emit({ id, ok: true, data });
        });
      },
    };
  });
  await page.goto("https://companion.test/");
  const navigation=page.getByRole("tablist",{name:"Seções do Companion"});
  assert.deepEqual(await navigation.getByRole("tab").allTextContents(),["Build","Ajustes"]);
  assert.equal(await navigation.locator("svg").count(),0);
  const brand = page.locator(".title-drag img");
  await brand.evaluate(image => image.decode());
  assert.match(await brand.evaluate(image => image.currentSrc), /\/regexile-lockup-v1\.1\.svg$/);
  await page.getByRole("button", { name: "Novo personagem" }).click();
  await page.getByRole("textbox", { name: "Nome do personagem" }).fill("Deadeye de teste");
  await page.getByRole("button", { name: "Criar perfil" }).click();
  await assertClearance(page.getByRole("combobox", { name: "Personagem" }),
    page.getByRole("button", { name: "Novo personagem" }));
  await page.getByRole("button",{name:"Conectar PoB2"}).click();
  await page.getByRole("button",{name:"Importar e avaliar"}).click();
  await page.getByRole("heading",{name:"Resultados da simulação"}).waitFor();
  await page.getByRole("button",{name:"Configuração do PoB2"}).click();
  await page.getByRole("textbox",{name:"Nome exato do personagem no jogo"}).fill("Ranger_com_nome_longo_para_teste_de_layout");
  await page.getByRole("button",{name:"Salvar nome",exact:true}).click();
  await assertClearance(page.getByRole("button",{name:"Salvar nome",exact:true}),
    page.getByRole("button",{name:"Reconectar instalação"}));
  await page.setViewportSize({ width: 760, height: 690 });
  await page.getByRole("tab", { name: "Ajustes" }).click();
  const mcpSwitch=page.getByRole("switch",{name:"Ativar MCP"});
  await mcpSwitch.click();
  await page.waitForFunction(()=>document.querySelector('[role="switch"]').getAttribute("aria-checked")==="true");
  await page.getByRole("button",{name:"Configurar no Codex"}).click();
  await page.getByText(/mcp_servers.regexile_character/).waitFor();
  await page.setViewportSize({width:330,height:390});
  assert.equal(await page.locator(".scroll-viewport").evaluate(view=>view.scrollWidth<=view.clientWidth),true);
  await page.setViewportSize({width:760,height:690});
  await mcpSwitch.click();
  await page.waitForFunction(()=>document.querySelector('[role="switch"]').getAttribute("aria-checked")==="false");
  await mcpSwitch.click();
  await page.setViewportSize({ width: 1080, height: 830 });
  await page.getByRole("tab", { name: "Build", exact:true }).click();
  const focus=page.getByRole("button",{name:"Definir foco da build"});
  await focus.hover();
  assert.equal(await focus.evaluate(element=>getComputedStyle(element).borderTopColor),"rgba(0, 0, 0, 0)");
  await focus.press("Tab");
  await page.keyboard.press("Shift+Tab");
  assert.equal(await focus.evaluate(element=>element.matches(":focus-visible")),true);
  await focus.click();
  await page.getByRole("button",{name:"Abrir arquivo"}).click();
  await page.getByText(/Plano de progressão/).waitFor();
  await page.getByRole("textbox",{name:"Código do PoB2"}).fill("example");
  await page.getByRole("button",{name:"Importar código"}).click();
  await page.getByText(/Referência do PoB2/).waitFor();
  await page.getByRole("button",{name:"Remover foco"}).click();
  await focus.waitFor();
  await page.getByRole("heading",{name:"Resultados da simulação"}).waitFor();
  assert.equal(await page.getByText(/Referência do PoB2/).count(),0);
  await focus.click();
  const refresh = page.getByRole("button", { name: "Atualizar e reavaliar" });
  await page.getByRole("heading", { name: "Resultados da simulação" }).waitFor();
  const previousAnalysis = await page.evaluate(() => window.mockRequestLog.filter(event => event.action === "build.analysis").length);
  await refresh.click();
  await page.waitForFunction(previous => window.mockRequestLog.filter(event => event.action === "build.analysis").length === previous + 1, previousAnalysis);
  await page.getByRole("heading", { name: "Resultados da simulação" }).waitFor();
  await page.evaluate(()=>{ window.mockReport={
    summary:"Priorize vida antes de trocar a arma.",
    passives:[{nodeId:35987,name:"Blur",reason:"Rota simulada de três pontos."}],
    gear:[{slot:"Elmo",upgrade:"Vida e resistência a fogo",reason:"Melhora a sobrevivência."}],
  }; });
  await page.getByText("Priorize vida antes de trocar a arma.").waitFor();
  await page.setViewportSize({width:1080,height:970});
  await page.screenshot({ path: resolve(out, "build-overview.png") });
  await page.setViewportSize({width:330,height:660});
  assert.equal(await page.locator(".scroll-viewport").evaluate(view=>view.scrollWidth<=view.clientWidth),true);
  const overviewAxe=await new AxeBuilder({page}).analyze();
  assert.deepEqual(overviewAxe.violations.map(issue=>issue.id),[]);
  await page.screenshot({path:resolve(out,"build-overview-narrow.png")});
  await page.setViewportSize({width:1080,height:830});
  await page.getByRole("button",{name:"Copiar pedido de análise"}).click();
  assert.match(await page.evaluate(()=>window.copiedText),/publish_build_recommendations/);
  await page.getByRole("tab",{name:"Equipamento",exact:true}).click();
  const paperdoll=page.locator(".gear-paperdoll");
  assert.equal(await paperdoll.evaluate(element=>getComputedStyle(element).display),"grid");
  const mainHand=await paperdoll.locator('[data-position="main"]').boundingBox();
  const secondHand=await paperdoll.locator('[data-position="secondary"]').boundingBox();
  assert.ok(secondHand.x>mainHand.x && secondHand.y===mainHand.y,"Hands must use opposite sides of the gear grid");
  await page.getByRole("button",{name:/Elmo · Test Hat/}).click();
  assert.equal(await page.getByRole("button",{name:/Elmo · Test Hat/}).getAttribute("aria-pressed"),"true");
  await page.getByRole("textbox",{name:"Item proposto"}).fill("Item Class: Helmets\nRarity: Rare\nNovo elmo\nShabby Hood\nItem Level: 43");
  await page.getByRole("button",{name:"Comparar com o equipado"}).click();
  await page.getByRole("heading",{name:"Novo elmo"}).waitFor();
  assert.match(await page.getByRole("row",{name:/Resistência a fogo/}).innerText(), /[-−]9 p\.p\./);
  await page.screenshot({ path: resolve(out, "build-gear.png") });
  await page.getByRole("tab",{name:"Visão geral",exact:true}).click();
  await page.getByRole("region",{name:"Sugestões do Codex"}).getByRole("button",{name:"Blur"}).click();
  const node = page.getByRole("button",{name:/Blur/});
  await node.click();
  assert.equal(await node.getAttribute("aria-pressed"),"true");
  await page.getByRole("heading",{name:"Caminho selecionado"}).waitFor();
  const map=page.getByRole("group",{name:"Mapa da árvore de passivas"});
  await map.focus();
  const initialZoom=await map.getAttribute("data-zoom");
  await page.getByRole("button",{name:"Diminuir zoom"}).click();
  assert.notEqual(await map.getAttribute("data-zoom"),initialZoom);
  await page.setViewportSize({width:1080,height:690});
  await map.scrollIntoViewIfNeeded();
  await map.hover();
  const treeZoom=await map.getAttribute("data-zoom");
  const viewport=page.locator(".scroll-viewport");
  const prior=await viewport.evaluate(view=>view.scrollTop);
  await page.mouse.wheel(0,140);
  await page.waitForFunction(prior=>document.querySelector(".scroll-viewport").scrollTop>prior,prior);
  assert.equal(await map.getAttribute("data-zoom"),treeZoom);
  await viewport.evaluate(view=>view.scrollTop=view.scrollHeight);
  assert.ok(await viewport.evaluate(view=>view.scrollHeight-view.clientHeight-view.scrollTop<2));
  await page.screenshot({ path: resolve(out, "build-tree.png") });
  const buildAxe=await new AxeBuilder({page}).analyze();
  assert.deepEqual(buildAxe.violations.map(issue=>issue.id),[]);
  await page.setViewportSize({width:330,height:590});
  assert.equal(await page.locator(".scroll-viewport").evaluate(view=>view.scrollWidth<=view.clientWidth),true);
  const remove = page.getByRole("button", { name:"Excluir perfil", exact:true });
  await remove.click();
  const dialog = page.getByRole("alertdialog", { name:/Excluir perfil de/ });
  const cancel = dialog.getByRole("button", { name:"Cancelar" });
  await cancel.waitFor();
  await page.waitForFunction(() => document.activeElement?.textContent === "Cancelar");
  await cancel.press("Enter");
  await dialog.waitFor({ state:"hidden" });
  assert.equal(await page.evaluate(() => window.mockRequestLog.some(event => event.action === "characterDelete")),false);
  await remove.click();
  await dialog.getByRole("button", { name:"Excluir definitivamente" }).click();
  await page.getByText("Perfil excluído do Companion.").waitFor();
  assert.equal(await remove.count(),0);
  assert.deepEqual(await page.evaluate(() => window.mockRequestLog.filter(event => event.action === "characterDelete").map(event => event.payload)), [{ id:"test-profile" }]);
  assert.deepEqual(issues, []);
  console.log("Companion · foco de build, equipamento, navegação, rolagem da árvore e Axe");
} finally {
  await browser.close();
}
