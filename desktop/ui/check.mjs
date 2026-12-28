import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { build } from "esbuild";

const manifest = JSON.parse(await readFile("desktop/companion-version.json","utf8"));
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
  await page.addInitScript(version => {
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
    const remoteInitial = { tunnelId:null, automatic:false, phase:"not_configured", error:null, available:true };
    let remote = remoteInitial;
    let updateState={version,available:null,highlights:[],justUpdated:false,phase:"up_to_date",periodic:true,progress:0,error:null,result:null,lastChecked:null};
    window.mockUpdatedCompanion=()=>{
      updateState={...updateState,available:null,phase:"up_to_date",justUpdated:true};
      window.emit({event:"updates",data:updateState});
    };
    window.mockRequestLog = [];
    window.emit = data => listeners.forEach(listener => listener({ data }));
    window.switchAwayDuringImport=()=>{
      const stale=state;
      const active={...state.active,id:"another-fixture",label:"Outro personagem"};
      state={...state,active,activeId:active.id};
      window.emit({event:"state",data:state});
      window.emit({id:window.pendingRefresh,ok:true,data:stale});
      window.pendingRefresh=null;
      window.restoreProfile=()=>{
        state=stale;
        window.emit({event:"state",data:state});
      };
    };
    window.mockPlanUpdate = () => {
      const importedAt=state.active.reference.capturedAt;
      state={...state,active:{...state.active,focus:{source:"pob",label:"Foco de teste",treeVersion:"1_0",
        nodes:[1140,15507,48401,35987,19470],weaponNodes:[],skills:[],equipment:[]}},passivePlan:{
        edits:[{nodeId:13828,action:"remove",reason:"Recuperar um ponto.",from:0}],
        strategy:"focus",focusLevel:null,importedAt,createdAt:importedAt,points:4,attributes:[{nodeId:15507,attribute:"Intelligence"}],priorities:[
          {nodeId:35987,path:[1140,15507,48401,35987],points:3,reason:"Mobilidade e defesa na primeira etapa."},
          {nodeId:19470,path:[35987,19470],points:1,reason:"Finalize o grupo após Blur."},
        ],
      }};
      window.emit({event:"state",data:state});
    };
    window.mockLongPlan = priorities => {
      const importedAt=state.active.reference.capturedAt;
      state={...state,active:{...state.active,effectiveRevision:"witch-layout"},passivePlan:{
        strategy:"independent",focusLevel:null,importedAt,createdAt:importedAt,points:priorities.length,priorities,
      }};
      window.emit({event:"state",data:state});
    };
    const at = new Date().toISOString();
    let refreshes = 0;
    let upgrades=[],collection=[],ledger=[];
    window.chrome ??= {};
    window.chrome.webview = {
      addEventListener(event, listener) {
        if (event === "message") listeners.push(listener);
      },
      postMessage({ id, action, payload }) {
        window.mockRequestLog.push({ action, payload });
        queueMicrotask(() => {
          let data = state;
          if(action==="mcp.catalog") {
            const tools=["search_passive_nodes","publish_passive_plan"];
            data={ok:true,version,local:tools,remote:tools};
          } else if (action.startsWith("updates.")) {
            if(action === "updates.periodic") updateState={...updateState,periodic:payload.enabled};
            if(action === "updates.check") updateState={...updateState,phase:"available",available:"1.8.1",highlights:["Uma novidade da próxima versão."]};
            if(action === "updates.install") {
              updateState={...updateState,phase:"downloading",progress:40};
              window.emit({event:"updates",data:updateState});
              setTimeout(()=>{
                updateState={...updateState,phase:"restarting",progress:100};
                window.emit({event:"updates",data:updateState});
                window.emit({id,ok:true,data:updateState});
              },300);
              return;
            }
            data=updateState;
          } else if (action.startsWith("remote.")) {
            if (action === "remote.configure") remote = { ...remote, tunnelId:payload.tunnelId, phase:"disconnected" };
            if (action === "remote.automatic") remote = { ...remote, automatic:payload.enabled };
            if (action === "remote.connect") remote = { ...remote, phase:"connecting", processRunning:true };
            if (action === "remote.disconnect") remote = { ...remote, phase:"disconnected", automatic:false, processRunning:false };
            if (action === "remote.remove") remote = remoteInitial;
            data = remote;
          } else if (action === "characterCreate") {
            const profile = { label: payload.label, id: "test-profile" };
            state = { ...state, activeId: profile.id, profiles: [profile], active: {
              ...profile, reference: null, effectiveRevision:"fixture-initial",
            } };
            data = state;
          } else if (action === "characterDelete" && payload.id === state.activeId) {
            state = { ...state, activeId:null, active:null, accessEnabled:false, profiles:[], notice:"Perfil excluído do Companion." };
            data = state;
          } else if (action === "characterAccess") {
            state = { ...state, accessEnabled: payload.enabled, analysisEnabled:payload.enabled,
              refreshEnabled:payload.enabled && state.refreshEnabled };
            data = state;
          } else if (action === "characterRefreshAccess") {
            state = { ...state, refreshEnabled:payload.enabled };
            data = state;
          } else if (action === "characterPassivePlanAccess") {
            state = { ...state, passivePlanEnabled:payload.enabled };
            data = state;
          } else if (action === "characterGearPlanAccess") {
            state = { ...state, gearPlanEnabled:payload.enabled };
            data = state;
          } else if (action === "characterClearPassivePlan") {
            state = { ...state, passivePlan:null };
            data = state;
          } else if (action === "characterPobLink") {
            state = { ...state, active:{...state.active,pobCharacter:payload.name} };
            data = state;
          } else if(action==="focus.open"){data={text:"planner"};
          } else if(action==="focus.preview"){data={source:payload.text==="planner"?"planner":"pob",label:"Ice Shot",skills:["Ice Shot"],variants:[],nodes:3,equipment:2};
          } else if (["characterSetFocus","characterClearFocus"].includes(action)) {
            const focus=action==="characterClearFocus" ? undefined : {source:payload.text==="planner"?"planner":"pob",label:"Ice Shot alvo",ascendancy:"Deadeye",targetLevel:null,skills:[{name:"Ice Shot",supports:[]}],passives:[],nodes:[],equipment:[]};
            state={...state,active:{...state.active,focus}};
            data=state;
          } else if (action === "pob.install") {
            if (window.mockPobInstallError) {
              window.emit({ id, ok:false, error:window.mockPobInstallError });
              return;
            }
            state = { ...state, pobConfigured:true };
            data = state;
          } else if(action==="build.cancel"&&window.pendingRefresh){
            window.emit({id:window.pendingRefresh,ok:false,error:"Atualização do PoB2 cancelada."});
            window.pendingRefresh=null;
            return;
          } else if (action === "build.update") {
            if(window.deferRefresh){window.pendingRefresh=id;return;}
            const capturedAt = new Date(Date.parse(at) + 1000 * ++refreshes).toISOString();
            state = { ...state, active:{...state.active,reference:{sheet:"Referência da ponte",capturedAt,equipment:[{slot:"Helmet"}]}} };
            data = state;
          } else if (action === "recommendations.read") {
            const importedAt=state.active?.reference?.capturedAt;
            data={profileId:state.activeId,report:state.analysisEnabled && importedAt && window.mockReport ? {
              ...window.mockReport, importedAt, createdAt:at,
            }:null};
          } else if (action === "corrections.status") {
            data={profileId:state.activeId,view:window.mockCorrection??null};
          } else if (action === "buildApprove") {
            state={...state,active:{...state.active,effectiveRevision:"fixture-corrected"}};
            window.mockCorrection={...window.mockCorrection,revision:"fixture-corrected",pending:null,active:[{kind:"gear",slot:"Helmet"}]};
            data=state;
          } else if (action === "build.analysis") {
            data = {
              profileId:payload.profileId, importedAt:state.active.reference.capturedAt, engineAvailable:true,
              version:"0.28.0", level:44, skill:"Ice Shot", skillKey:"1", skills:[{id:"1",label:"Ice Shot"}],
              weaponSet:1, gear:[{slot:"Helmet",description:"Test Hat · 49 Life"}], metrics:{Life:669,TotalDPS:1200,FireResist:-33},
              className:state.active.effectiveRevision==="witch-layout"?"Witch":"Ranger",
              tree:{id:"1",title:"Principal",version:"1_0",nodes:state.active.effectiveRevision==="witch-layout"?[54447,7855]:[1140,13828],weapons:{1:[],2:[],3:[]},jewels:[],overrides:[],attributes:{}},
            };
          } else if(action==="build.equipment") {
            data={ok:true,emptySlots:[],items:[{slot:"Helmet",name:"Test Hat",runeSlots:[],raw:"Rarity: Rare\nTest Hat\nShabby Hood",
              details:{name:"Test Hat",base:"Shabby Hood",rarity:"Rare",properties:[],modifiers:[],ranges:[]}}]};
          } else if(action==="ledger.list"){data={entries:ledger,shared:false};
          } else if(action==="ledger.add"){ledger.push({...payload.entry,id:String(ledger.length),at});
          } else if(action==="market.leagues"){data={leagues:["Early Access","Conquerors of Wraeclast"]};
          } else if(action==="market.quote"){data={history:[{from:"ex",rate:0.05,volumeFrom:200,volumeTo:10,asOf:at}]};
          } else if(action==="budget.plan"){
            data={metric:"Life",reason:"Plano calculado",recommended:["0"],ranked:[{ids:["0"],cost:1,gain:37,costPerGain:1/37,changes:{Life:37},sequence:["0"],partialSlots:[]}],excluded:[]};
          } else if(action==="collection.list"){data={items:collection};
          } else if(action==="collection.add"){
            collection=[{...payload,id:String(collection.length),label:payload.raw.split("\n")[2]},...collection];
          } else if(action==="collection.favorite"){
            collection.find(i=>i.id===payload.id).favorite=payload.favorite;
          } else if(action==="collection.remove"){
            collection=collection.filter(i=>i.id!==payload.id);
          } else if(action==="history.save"){
            upgrades=[{...payload,id:"upgrade",importedAt:at,label:"Novo elmo"}];
          } else if(action==="history.remove"){
            upgrades=upgrades.filter(row=>row.id!==payload.id);
          } else if(action==="build.history"){
            data=payload.id?{comparison:{before:{Life:530},after:{Life:669}}}:{
              retention:3,entries:[{id:"earlier",gear:["Helmet · Test Hat"],tree:2,skills:1,at,level:43}],
              milestones:[{stage:48,missing:6,total:43}],upgrades,
            };
          } else if (action === "build.compare") {
            data = {before:{Life:669,FireResist:-33},after:{Life:706,FireResist:-42},delta:{TotalDPS:payload.raw.includes("Second Hood")?120:80,Life:37,FireResist:-9}};
          } else if (action === "build.tree") {
            data = {status:"calculated",examined:20,eligible:20,limitations:"Cenário de teste.",
              paths:[{nodeId:35987,path:[1140,15507,48401,35987],points:3,attributes:[],changes:{TotalDPS:100,Life:21},
                metric:"TotalDPS",percent:8.33,percentPerPoint:2.77,dpsPercent:8.33,dpsPercentPerPoint:2.77}]};
          }
          window.emit({ id, ok: true, data });
        });
      },
    };
  },manifest.version);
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
  const profiles=page.getByRole("button",{name:"Personagens",exact:true});
  await profiles.click();
  await assertClearance(page.getByRole("combobox", { name: "Personagem" }),
    page.getByRole("button", { name: "Novo personagem" }));
  const characterSelect=page.getByRole("combobox",{name:"Personagem"});
  const currentChoice=page.getByRole("option",{name:"Deadeye de teste"});
  const chevron=characterSelect.locator(".select-chevron");
  const waitForChevron=up=>page.waitForFunction(expected=>{
    const arrow=document.querySelector(".manage-profiles .select-chevron");
    return arrow && new DOMMatrix(getComputedStyle(arrow).transform).m22===expected;
  },up?-1:1);
  await characterSelect.click();
  await currentChoice.waitFor();
  await waitForChevron(true);
  assert.equal(await chevron.evaluate(el=>getComputedStyle(el).transitionDuration),"0s");
  assert.ok(await currentChoice.evaluate(option=>{
    const r=option.getBoundingClientRect();
    return option.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }),"The profile dropdown must receive clicks above its dialog");
  await page.screenshot({path:resolve(out,"profile-select.png")});
  await currentChoice.click();
  await currentChoice.waitFor({state:"hidden"});
  await waitForChevron(false);
  await page.emulateMedia({reducedMotion:"no-preference"});
  await characterSelect.focus();
  await page.keyboard.press("Enter");
  await currentChoice.waitFor();
  assert.notEqual(await chevron.evaluate(el=>getComputedStyle(el).transitionDuration),"0s");
  await waitForChevron(true);
  await page.keyboard.press("Escape");
  await currentChoice.waitFor({state:"hidden"});
  await page.waitForFunction(()=>document.activeElement?.matches(".select-trigger"));
  await waitForChevron(false);
  await page.emulateMedia({reducedMotion:"reduce"});
  assert.ok(await page.getByRole("dialog",{name:"Personagens"}).isVisible());
  await page.getByRole("button",{name:"Fechar personagens"}).click();
  const connectPob = page.getByRole("button",{name:"Conectar PoB2"});
  await page.evaluate(() => { window.mockPobInstallError = "O backup do Launch.lua precisa ser conferido."; });
  await connectPob.click();
  const alert = page.getByRole("alert").filter({hasText:"O backup do Launch.lua"});
  await alert.waitFor();
  const iconBox = await alert.locator("svg").boundingBox();
  const textBox = await alert.locator("span").boundingBox();
  assert.ok(iconBox && textBox && Math.abs(iconBox.y + iconBox.height / 2 - textBox.y - textBox.height / 2) <= 1,
    "The alert icon should align with the center of the text line");
  await page.evaluate(() => { window.mockPobInstallError = null; });
  await connectPob.click();
  await alert.waitFor({state:"hidden"});
  await page.getByRole("button",{name:"Importar e avaliar"}).click();
  await page.getByRole("heading",{name:"Resultados da simulação"}).waitFor();
  await page.getByRole("tab",{name:"Ajustes"}).click();
  await page.getByRole("tab",{name:"PoB2",exact:true}).click();
  await page.getByRole("button",{name:"Configuração do PoB2"}).click();
  await page.getByRole("textbox",{name:"Nome exato do personagem no jogo"}).fill("Ranger_com_nome_longo_para_teste_de_layout");
  await page.getByRole("button",{name:"Salvar nome",exact:true}).click();
  await assertClearance(page.getByRole("button",{name:"Salvar nome",exact:true}),
    page.getByRole("button",{name:"Reconectar instalação"}));
  await page.setViewportSize({ width: 760, height: 690 });
  await page.getByRole("tab", { name: "MCP",exact:true }).click();
  const mcpSwitch=page.getByRole("switch",{name:"Ativar MCP"});
  await mcpSwitch.click();
  await page.locator('[role="switch"][aria-labelledby="mcp-activate"][aria-checked="true"]').waitFor();
  await page.getByRole("switch",{name:"Atualização pelo MCP"}).click();
  await page.locator('[role="switch"][aria-labelledby="mcp-refresh-title"][aria-checked="true"]').waitFor();
  await page.getByRole("switch",{name:"Sugestões de equipamento"}).click();
  await page.locator('[role="switch"][aria-labelledby="mcp-gear-title"][aria-checked="true"]').waitFor();
  await page.getByRole("button",{name:"Configurar no Codex"}).click();
  await page.getByText(/mcp_servers.regexile_character/).waitFor();
  const remote = page.getByRole("region", { name:"MCP remoto" });
  await remote.getByText("Não configurado", { exact:true }).waitFor();
  await remote.getByRole("button", { name:"Configurar na OpenAI e no ChatGPT" }).click();
  await remote.getByText(/Explorar catálogo → Adicionar/).waitFor();
  await remote.getByText("Sem autenticação", { exact:true }).waitFor();
  await remote.getByRole("button", { name:"Abrir Plugins" }).click();
  assert.deepEqual(await page.evaluate(() => window.mockRequestLog.find(event => event.action==="remote.help")?.payload),
    { page:"plugins" });
  await remote.getByRole("button", { name:"Configurar na OpenAI e no ChatGPT" }).click();
  const tunnelId = "tunnel_demo_00000000000000000000000000000000";
  await remote.getByRole("textbox", { name:"Tunnel ID" }).fill(tunnelId);
  await remote.getByRole("button", { name:"Cadastrar chave" }).click();
  await remote.getByRole("switch", { name:"Conectar ao abrir o Companion" }).click();
  await remote.getByRole("button", { name:/^Conectar / }).click();
  await remote.getByText("Aguardando resposta da OpenAI.", { exact:false }).waitFor();
  assert.equal(await remote.getByText("Conectado à OpenAI", { exact:true }).count(), 0);
  await remote.screenshot({ path:resolve(out,"mcp-remote-settings.png") });
  const settingsAxe=await new AxeBuilder({page}).include("#remote-mcp-title, section[aria-labelledby='remote-mcp-title']").analyze();
  assert.deepEqual(settingsAxe.violations.map(({id})=>id),[]);
  await remote.getByRole("button", { name:"Desconectar" }).click();
  await remote.getByRole("button", { name:"Remover credenciais" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name:"Remover", exact:true }).click();
  await remote.getByText("Não configurado", { exact:true }).waitFor();
  assert.equal(await page.locator("input[type=password]").count(), 0);
  assert.deepEqual(await page.evaluate(() => window.mockRequestLog.find(event => event.action === "remote.configure").payload), { tunnelId });
  await page.setViewportSize({width:330,height:390});
  assert.equal(await page.locator(".scroll-viewport").evaluate(view=>view.scrollWidth<=view.clientWidth),true);
  await page.setViewportSize({width:760,height:690});
  await mcpSwitch.click();
  await page.locator('[role="switch"][aria-labelledby="mcp-activate"][aria-checked="false"]').waitFor();
  await page.locator('[role="switch"][aria-labelledby="mcp-refresh-title"][aria-checked="false"]').waitFor();
  await mcpSwitch.click();
  await page.setViewportSize({ width: 1080, height: 830 });
  await page.getByRole("tab", { name: "Build", exact:true }).click();
  await page.evaluate(()=>{
    window.mockCorrection={revision:"fixture-initial",active:[],review:[],history:[],canApprove:true,
      pending:{id:"fixture-proposal",changes:[{target:{kind:"gear",slot:"Helmet"},
        before:"Elmo anterior",after:"Elmo corrigido",beforeText:"Rarity: Rare\nElmo anterior",
        afterText:"Rarity: Rare\nElmo corrigido"}]}};
  });
  await page.getByRole("button",{name:"Revisar proposta do MCP local"}).click();
  await page.getByText("Elmo anterior",{exact:true}).waitFor();
  await page.getByText("Elmo corrigido",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Aprovar alterações"}).click();
  await page.getByRole("button",{name:"Correções e histórico"}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.mockRequestLog.find(entry=>entry.action==="buildApprove")?.payload),
    {profileId:"test-profile",revision:"fixture-initial",id:"fixture-proposal"});
  const focus=page.getByRole("button",{name:"Definir foco da build"});
  const corrections=page.getByRole("button",{name:"Correções e histórico"});
  const positioning=()=>page.locator(".context-header button").evaluateAll(buttons=>buttons.map(b=>{
    const {x,y}=b.getBoundingClientRect();
    return [x,y];
  }));
  const skill=page.getByRole("combobox",{name:"Habilidade simulada"});
  const refreshAction=page.getByRole("button",{name:"Atualizar e reavaliar"});
  if(await corrections.getAttribute("aria-expanded")==="true") await corrections.click();
  for(const width of [440,760,1920]){
    await page.setViewportSize({width,height:850});
    await page.locator(".scroll-viewport").evaluate(el=>el.scrollTop=0);
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('[role="tablist"]'))
      .filter(list=>list.offsetWidth).every(list=>{
        const tab=list.querySelector('[aria-selected="true"]').getBoundingClientRect();
        const mark=list.querySelector(".tab-indicator").getBoundingClientRect();
        return Math.abs(tab.left-mark.left)<1 && Math.abs(tab.width-mark.width)<1 && Math.abs(tab.bottom-mark.bottom)<1;
      }));
    const choice=await skill.boundingBox(), button=await refreshAction.boundingBox();
    assert.ok(choice&&button&&Math.abs(choice.y+choice.height-button.y-button.height)<1,"Align refresh with the skill input");
    const before=await positioning();
    assert.equal(before.length,2);
    await corrections.click();
    assert.deepEqual(await positioning(),before,"Opening corrections must not shift the header");
    await focus.click();
    assert.deepEqual(await positioning(),before,"Switching to focus must not shift the header");
    assert.equal(await corrections.getAttribute("aria-expanded"),"false");
    await page.screenshot({path:resolve(out,"context-"+width+".png")});
    await focus.click();
  }
  await page.setViewportSize({width:1080,height:830});
  await focus.hover();
  assert.equal(await focus.evaluate(element=>getComputedStyle(element).borderTopColor),"rgba(0, 0, 0, 0)");
  await focus.press("Tab");
  await page.keyboard.press("Shift+Tab");
  assert.equal(await focus.evaluate(element=>element.matches(":focus-visible")),true);
  await focus.click();
  await page.getByRole("button",{name:"Abrir arquivo"}).click();
  await page.getByRole("button",{name:"Confirmar foco"}).click();
  await page.getByText(/Plano de progressão/).waitFor();
  await page.getByRole("textbox",{name:"Código do PoB2"}).fill("example");
  await page.getByRole("button",{name:"Prévia do código"}).click();
  await page.getByRole("button",{name:"Confirmar foco"}).click();
  await page.getByText(/Referência do PoB2/).waitFor();
  await page.getByRole("button",{name:"Remover foco"}).click();
  await focus.waitFor();
  await page.getByRole("heading",{name:"Resultados da simulação"}).waitFor();
  assert.equal(await page.getByText(/Referência do PoB2/).count(),0);
  await focus.click();
  const refresh = page.getByRole("button", { name: "Atualizar e reavaliar" });
  await page.getByRole("heading", { name: "Resultados da simulação" }).waitFor();
  const previousAnalysis = await page.evaluate(() => window.mockRequestLog.filter(event => event.action === "build.analysis").length);
  await page.evaluate(()=>{window.deferRefresh=true;});
  await refresh.click();
  await page.getByText(/Exibindo a última importação/).waitFor();
  await page.getByRole("heading",{name:"Resultados da simulação"}).waitFor();
  await page.getByRole("button",{name:"Cancelar atualização"}).click();
  await page.getByRole("alert").getByText("Atualização do PoB2 cancelada.").waitFor();
  await refresh.click();
  await page.getByRole("button",{name:"Cancelar atualização"}).waitFor();
  await page.evaluate(()=>window.switchAwayDuringImport());
  await page.getByRole("heading",{name:"Outro personagem"}).waitFor();
  await page.getByRole("heading",{name:"Resultados da simulação"}).waitFor();
  await page.evaluate(()=>window.restoreProfile());
  await page.getByRole("heading",{name:"Deadeye de teste"}).waitFor();
  await page.getByRole("heading",{name:"Resultados da simulação"}).waitFor();
  await page.evaluate(()=>{window.deferRefresh=false;});
  const refreshedAnalysis=await page.evaluate(()=>window.mockRequestLog.filter(event=>event.action==="build.analysis").length);
  assert.ok(refreshedAnalysis>=previousAnalysis+2);
  await refresh.click();
  await page.waitForFunction(previous => window.mockRequestLog.filter(event => event.action === "build.analysis").length === previous + 1, refreshedAnalysis);
  await page.getByRole("heading", { name: "Resultados da simulação" }).waitFor();
  await page.evaluate(()=>{ window.mockReport={
    summary:"Priorize vida antes de trocar a arma.",
    passives:[{nodeId:35987,name:"Blur",reason:"Rota simulada de três pontos."}],
    gear:[{slot:"Elmo",upgrade:"Vida e resistência a fogo",reason:"Melhora a sobrevivência."}],
  }; });
  await page.getByText("Priorize vida antes de trocar a arma.").waitFor();
  await page.setViewportSize({width:1080,height:970});
  await page.screenshot({ path: resolve(out, "build-overview.png") });
  assert.equal(await page.getByRole("button",{name:"Compacto",exact:true}).count(),0);
  await page.setViewportSize({width:330,height:660});
  assert.equal(await page.locator(".scroll-viewport").evaluate(view=>view.scrollWidth<=view.clientWidth),true);
  const overviewAxe=await new AxeBuilder({page}).analyze();
  assert.deepEqual(overviewAxe.violations.map(issue=>issue.id),[]);
  await page.screenshot({path:resolve(out,"build-overview-narrow.png")});
  await page.setViewportSize({width:1080,height:830});
  const copyAnalysis=page.getByRole("button",{name:"Copiar pedido de análise"});
  const beforeCopy=await copyAnalysis.boundingBox();
  await copyAnalysis.click();
  await page.locator('.copy-button[data-state="copied"]').waitFor();
  assert.equal((await copyAnalysis.boundingBox()).width,beforeCopy.width,"Copy feedback should keep the action width");
  assert.match(await page.evaluate(()=>window.copiedText),/publish_build_recommendations/);
  await page.getByRole("region",{name:"Sugestões do Codex"}).getByRole("button",{name:"Elmo"}).click();
  assert.equal(await page.getByRole("tab",{name:"Equipamento",exact:true}).getAttribute("aria-selected"),"true");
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
  await page.getByRole("button",{name:"Salvar para depois"}).click();
  await page.getByRole("button",{name:"Salvo no histórico"}).waitFor();
  const add=page.getByRole("button",{name:"Adicionar à coleção"});
  await add.click();
  await page.getByRole("button",{name:"Favoritar Novo elmo"}).click();
  await page.getByRole("textbox",{name:"Item proposto"}).fill("Item Class: Helmets\nRarity: Rare\nSecond Hood\nShabby Hood\nItem Level: 43");
  await page.getByRole("textbox",{name:"Item proposto"}).press("Control+Enter");
  await page.getByRole("button",{name:"Comparar selecionados (2/4)"}).click();
  await page.getByText(/Maior ganho primeiro/).waitFor();
  assert.deepEqual(await page.locator(".collection-score").allTextContents(),["+120","+80"]);
  await page.getByRole("combobox",{name:"Ordenar por ganho"}).click();
  await page.getByRole("option",{name:"Fogo",exact:true}).click();
  assert.match(await page.locator(".collection-score").first().innerText(),/9 p\.p\./);
  await page.getByRole("button",{name:"Planejar compras"}).click();
  await page.getByLabel("Orçamento",{exact:true}).fill("5");
  await page.getByRole("button",{name:"Calcular plano"}).click();
  await page.getByText("Plano calculado").waitFor();
  await page.locator(".gear-collection").screenshot({path:resolve(out,"collection.png")});
  await page.setViewportSize({width:340,height:580});
  assert.equal(await page.locator(".scroll-viewport").evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await page.getByRole("tab",{name:"Economia",exact:true}).click();
  await page.getByRole("combobox",{name:"Liga",exact:true}).click();
  await page.getByRole("option",{name:"Conquerors of Wraeclast"}).click();
  await page.getByLabel("Saldo atual em div").fill("25");
  await page.getByRole("button",{name:"Definir saldo",exact:true}).click();
  await page.getByText("25 div",{exact:true}).waitFor();
  await page.getByRole("combobox",{name:"Lançamento"}).click();
  await page.getByRole("option",{name:"Sessão de farm"}).click();
  await page.getByLabel("Valor total do loot em div").fill("12");
  await page.getByLabel("Despesas em div").fill("2");
  await page.locator(".money-preview").getByText("35 div").waitFor();
  await page.getByRole("combobox",{name:"Como avaliar o loot"}).click();
  await page.getByRole("option",{name:"Quantidade × preço"}).click();
  for(const [label,value] of [["Nome do farm","Ritual"],["Quantidade de loot","3"],["Minutos ativos","30"],["Preço unitário em div","4"],["Despesas em div","2"]])
    await page.getByLabel(label,{exact:true}).fill(value);
  await page.getByRole("button",{name:"Registrar sessão",exact:true}).click();
  await page.getByText("20 div/h").waitFor();
  await page.getByRole("button",{name:"Consultar em div"}).click();
  await page.getByText(/Volume 200 ex/).waitFor();
  assert.equal(await page.locator(".scroll-viewport").evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await page.locator(".money").evaluate(el=>el.scrollIntoView({block:"start"}));
  await page.screenshot({path:resolve(out,"economy-mobile.png")});
  await page.setViewportSize({width:1280,height:800});
  await page.setViewportSize({width:1280,height:1450});
  await page.locator(".money").screenshot({path:resolve(out,"economy.png")});
  await page.getByRole("combobox",{name:"Como avaliar o loot"}).click();
  await page.getByRole("option",{name:"Valor total"}).click();
  await page.getByLabel("Valor total do loot em div").fill("12,5");
  await page.getByLabel("Despesas em div").fill("2,5");
  await page.getByLabel("Minutos ativos").fill("30");
  await page.getByRole("button",{name:"Registrar sessão"}).click();
  await page.locator(".money-summary").getByText("45 div").waitFor();
  await page.getByText("20 div/h").waitFor();
  await page.getByRole("combobox",{name:"Liga",exact:true}).click();
  await page.getByRole("option",{name:"Outra liga…"}).click();
  await page.getByLabel("Nome da liga").fill("Teste");
  await page.getByText("Ainda não há registros nesta liga e moeda.").waitFor();
  await page.setViewportSize({width:1280,height:800});
  await page.getByRole("tab",{name:"Histórico",exact:true}).click();
  await page.getByRole("button",{name:"Comparar com atual"}).click();
  await page.getByText("+139",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Recalcular troca"}).click();
  await page.locator(".build-timeline").getByText("+37",{exact:true}).waitFor();
  await page.screenshot({path:resolve(out,"build-history.png")});
  await page.setViewportSize({width:340,height:485});
  await page.waitForFunction(()=>{
    const view=document.querySelector(".scroll-viewport");
    return view.scrollWidth<=view.clientWidth;
  });
  assert.equal(await page.locator(".scroll-viewport").evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await page.locator(".build-timeline").getByRole("button",{name:"Remover",exact:true}).click();
  await page.getByRole("button",{name:"Confirmar exclusão"}).click();
  await page.getByText(/Salve um item após comparar/).waitFor();
  await page.setViewportSize({width:1080,height:850});
  await page.getByRole("tab",{name:"Visão geral",exact:true}).click();
  await page.getByRole("region",{name:"Sugestões do Codex"}).getByRole("button",{name:"Blur"}).click();
  await page.getByRole("button",{name:"Permitir sugestões"}).click();
  await page.getByRole("button",{name:"Permitir sugestões"}).waitFor({state:"hidden"});
  const node = page.locator(".build-tree-routes").getByRole("button",{name:/Blur/});
  await node.click();
  assert.equal(await node.getAttribute("aria-pressed"),"true");
  await page.getByRole("heading",{name:"Caminho selecionado"}).waitFor();
  await page.getByRole("button",{name:"Recolher painel"}).click();
  assert.equal(await node.isVisible(),false);
  await page.getByRole("button",{name:"Mostrar sugestões e busca"}).click();
  await page.keyboard.press("Control+k");
  const quick=page.getByRole("combobox",{name:"Buscar no Companion"});
  await quick.fill("#35987");
  await page.getByRole("option",{name:/Blur/}).waitFor();
  await page.screenshot({path:resolve(out,"search.png")});
  await quick.press("Enter");
  await page.locator('canvas[data-selected="35987"]').waitFor();
  await page.getByRole("combobox",{name:"Atributo dos pontos de viagem"}).click();
  await page.getByRole("option",{name:"Destreza"}).click();
  await page.waitForFunction(()=>window.mockRequestLog.some(event=>event.action==="build.tree"&&event.payload.travelAttribute==="Dexterity"));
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
  await page.keyboard.down("Control");
  try {
    await page.mouse.wheel(0,-140);
    await page.waitForFunction(scale=>Number(document.querySelector("[data-zoom]").dataset.zoom)>Number(scale),treeZoom);
    const zoomed=await map.getAttribute("data-zoom");
    await page.mouse.wheel(0,140);
    await page.waitForFunction(scale=>Number(document.querySelector("[data-zoom]").dataset.zoom)<Number(scale),zoomed);
  } finally {
    await page.keyboard.up("Control");
  }
  assert.equal(await viewport.evaluate(view=>view.scrollTop),prior);
  assert.ok(await viewport.evaluate(view=>!view.dispatchEvent(new WheelEvent("wheel",{
    ctrlKey:true,deltaY:140,bubbles:true,cancelable:true,
  }))),"Ctrl+wheel is canceled outside the map");
  const afterMapZoom=await map.getAttribute("data-zoom");
  await page.mouse.wheel(0,140);
  await page.waitForFunction(prior=>document.querySelector(".scroll-viewport").scrollTop>prior,prior);
  assert.equal(await map.getAttribute("data-zoom"),afterMapZoom);
  for (const size of [{width:420,height:460},{width:760,height:690},{width:1920,height:1040}]) {
    await page.setViewportSize(size);
    const bounds=await viewport.evaluate(view=>{
      view.scrollTop=view.scrollHeight;
      const end=view.querySelector('[role="tabpanel"]:not([hidden])').getBoundingClientRect().bottom;
      return {remaining:view.scrollHeight-view.clientHeight-view.scrollTop,end,bottom:view.getBoundingClientRect().bottom,
        horizontalOverflow:view.scrollWidth-view.clientWidth};
    });
    assert.ok(bounds.remaining<2 && bounds.end<=bounds.bottom,
      `Last section remains visible at ${size.width}×${size.height}`);
    assert.ok(bounds.bottom<=size.height,"The scroll viewport stays inside the renderer");
    assert.equal(bounds.horizontalOverflow,0,`No lateral clipping at ${size.width}×${size.height}`);
  }
  await page.screenshot({ path: resolve(out, "build-tree.png") });
  const buildAxe=await new AxeBuilder({page}).analyze();
  assert.deepEqual(buildAxe.violations.map(issue=>[issue.id,issue.nodes.map(node=>node.html)]),[]);
  await page.setViewportSize({width:1280,height:1000});
  await page.evaluate(()=>window.mockPlanUpdate());
  await page.getByText("Caminhos verificados. Ganhos não simulados.").waitFor();
  const focusSwitch=page.getByRole("radio",{name:"Build foco",exact:true});
  assert.equal(await focusSwitch.getAttribute("aria-checked"),"false");
  assert.equal(await page.getByText("1 fora do foco",{exact:true}).count(),0);
  await focusSwitch.click();
  await page.getByText("1 fora do foco",{exact:true}).waitFor();
  await page.getByText("4 a pegar",{exact:true}).waitFor();
  await page.getByRole("button",{name:/Blur.*3 pontos/}).click();
  await page.getByText("Mobilidade e defesa na primeira etapa.").waitFor();
  const plannedTree=page.getByRole("region",{name:"Árvore de passivas"});
  await plannedTree.screenshot({path:resolve(out,"build-tree-plan.png")});
  await plannedTree.locator('[data-edit="remove"]').click();
  await plannedTree.locator(".build-tree-inspector").getByText(/Compartilhado · #13828/).waitFor();
  await plannedTree.screenshot({path:resolve(out,"build-tree-transition.png")});
  await page.getByRole("radio",{name:"Resultado previsto"}).click();
  await plannedTree.locator(".build-tree-inspector").getByText(/Não alocado · #13828/).waitFor();
  await page.getByRole("radio",{name:"Atual",exact:true}).click();
  await plannedTree.locator(".build-tree-inspector").getByText(/Compartilhado · #13828/).waitFor();
  await page.getByRole("button",{name:/Blur.*3 pontos/}).click();
  await page.getByRole("button",{name:"Próxima prioridade"}).click();
  await page.getByText("Finalize o grupo após Blur.").waitFor();
  await page.getByRole("button",{name:/Retomar no 1/}).click();
  await page.getByText("Mobilidade e defesa na primeira etapa.").waitFor();
  await page.getByRole("list",{name:"Etapas do caminho"}).getByRole("button").nth(1).click();
  await page.locator('.build-tree-inspector').getByText(/#15507/).waitFor();
  await page.getByText("Plano · Inteligência").waitFor();
  assert.equal(await node.getAttribute("aria-pressed"),"true");
  const searchBox=page.getByRole("searchbox",{name:"Encontrar passiva"});
  await searchBox.fill("#35987");
  await page.getByRole("group",{name:"Resultados de passivas"}).getByRole("button",{name:/Blur/}).click();
  await searchBox.press("Escape");
  await page.getByRole("group",{name:"Resultados de passivas"}).waitFor({state:"hidden"});
  const planAxe=await new AxeBuilder({page}).include(".build-tree").analyze();
  assert.deepEqual(planAxe.violations.map(issue=>issue.id),[]);
  await page.setViewportSize({width:390,height:670});
  assert.equal(await viewport.evaluate(view=>view.scrollWidth<=view.clientWidth),true);
  await page.getByRole("radio",{name:"Atual",exact:true}).click();
  await page.getByText("1 fora do foco",{exact:true}).waitFor({state:"hidden"});
  await page.getByRole("button",{name:"Retirar plano"}).click();
  await page.getByText("Caminhos verificados. Ganhos não simulados.").waitFor({state:"hidden"});
  await page.setViewportSize({width:330,height:590});
  assert.equal(await page.locator(".scroll-viewport").evaluate(view=>view.scrollWidth<=view.clientWidth),true);
  // Synthetic stress case for scrolling and class names, independent of player data.
  const graph = JSON.parse(await readFile(resources["/game-assets/poe2-pob-tree-1-0.json"][0],"utf8"));
  const byId = new Map(graph.nodes.map(node=>[node.id,node]));
  const visited = new Set([54447]);
  const priorities = [];
  for (const from of visited) {
    for (const nodeId of byId.get(from).links) {
      if (!byId.get(nodeId)?.planEligible || visited.has(nodeId)) continue;
      visited.add(nodeId);
      priorities.push({nodeId,path:[from,nodeId],points:1,reason:"Etapa de teste."});
      if (priorities.length===109) break;
    }
    if (priorities.length===109) break;
  }
  assert.equal(priorities.length,109);
  await page.setViewportSize({width:1060,height:760});
  await page.evaluate(data=>window.mockLongPlan(data),priorities);
  const priorityList = page.locator(".build-tree-routes");
  await priorityList.getByRole("button").nth(108).click();
  assert.equal(await priorityList.evaluate(el=>el.scrollTop>0 && el.scrollHeight>el.clientHeight),true);
  await page.getByRole("button",{name:/Retomar no 1/}).click();
  assert.equal(await priorityList.getByRole("button").first().getAttribute("aria-pressed"),"true");
  assert.ok(await priorityList.evaluate(el=>el.scrollTop<8));
  await searchBox.fill("Raw Power");
  await page.getByRole("group",{name:"Resultados de passivas"}).getByRole("button",{name:/Raw Destruction/}).click();
  await page.locator(".build-tree-inspector").getByText(/#51184/).waitFor();
  await searchBox.press("Escape");
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem("regexile:workspace:test-profile:tree"))?.selected===51184);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("regexile:workspace:test-profile:tab"))),"tree");
  await plannedTree.screenshot({path:resolve(out,"build-tree-long-plan.png")});
  await page.setViewportSize({width:330,height:590});
  assert.equal(await viewport.evaluate(view=>view.scrollWidth<=view.clientWidth),true);
  await profiles.click();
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
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(key=>key.startsWith("regexile:workspace:test-profile:"))),false);
  assert.equal(await remove.count(),0);
  assert.deepEqual(await page.evaluate(() => window.mockRequestLog.filter(event => event.action === "characterDelete").map(event => event.payload)), [{ id:"test-profile" }]);
  await page.setViewportSize({width:760,height:690});
  await page.getByRole("tab",{name:"Ajustes"}).click();
  const updater=page.getByRole("region",{name:"Atualizações"});
  await updater.getByText(`Versão instalada ${manifest.version}`).waitFor();
  const periodic=updater.getByRole("switch",{name:"Verificar a cada hora"});
  await periodic.click();
  await updater.locator('[aria-labelledby="updates-periodic"][aria-checked="false"]').waitFor();
  await updater.getByRole("button",{name:"Verificar agora"}).click();
  await updater.getByText("Uma novidade da próxima versão.").waitFor();
  for (const width of [360, 760]) {
    await page.setViewportSize({width,height:690});
    const gap=await updater.locator(".update-highlights").evaluate(element=>
      element.nextElementSibling.getBoundingClientRect().top-element.getBoundingClientRect().bottom);
    assert.ok(gap>=12,`Novidades and periodic checks are only ${gap}px apart at ${width}px`);
  }
  await updater.screenshot({path:resolve(out,"update-settings.png")});
  const upgrade=page.getByRole("button",{name:"Nova versão 1.8.1 disponível"});
  await upgrade.click();
  const confirm=page.getByRole("alertdialog",{name:"Atualizar para 1.8.1?"});
  await confirm.getByText(/reiniciar assim que/).waitFor();
  await confirm.getByText("Uma novidade da próxima versão.").waitFor();
  await confirm.screenshot({path:resolve(out,"update-confirmation.png")});
  await confirm.getByRole("button",{name:"Agora não"}).click();
  assert.equal(await page.evaluate(()=>window.mockRequestLog.some(event=>event.action==="updates.install")),false);
  await upgrade.click();
  await confirm.getByRole("button",{name:"Atualizar e reiniciar"}).click();
  await confirm.getByRole("progressbar",{name:"Progresso do download"}).waitFor();
  await confirm.getByText("Reiniciando o Companion…").waitFor();
  assert.deepEqual(await page.evaluate(()=>window.mockRequestLog.filter(event=>event.action==="updates.install").map(event=>event.payload)),[{version:"1.8.1"}]);
  // Simulate a fresh renderer seeing the successful update receipt at startup.
  await page.reload();
  await page.getByRole("button",{name:"Novo personagem"}).waitFor();
  await page.evaluate(()=>window.mockUpdatedCompanion());
  const installed=page.getByRole("alertdialog",{name:`Regexile Companion ${manifest.version}`});
  await installed.getByText(manifest.highlights[0],{exact:true}).waitFor();
  await installed.getByRole("button",{name:"Tudo certo"}).click();
  await installed.waitFor({state:"hidden"});
  assert.deepEqual(issues, []);
  console.log("Companion · MCP, importação, equipamento, histórico, busca, árvore e Axe");
} finally {
  await browser.close();
}
