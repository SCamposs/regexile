import { expect, test, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { getDefaultEnvironment } from "@modelcontextprotocol/client/stdio";
import { readFile } from "node:fs/promises";
import { call, connectHttp } from "../mcp/client";
import { canonical } from "../../src/domain/regex";
import { getRegexEntry } from "../../src/content/regex";

const key = process.env.REGEXILE_TEST_KEY!;
const action = (page:Page,name:string) => page.getByRole("button",{name,exact:true});
const capture = async (page:Page,name:string) => {
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:".local/evidence/after/"+name+".png", animations:"disabled"});
};
async function widthCheck(page:Page, width:number){
  await page.setViewportSize({width,height:820});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
}
async function checkAxe(page:Page){
  const result=await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]).analyze();
  expect.soft(result.violations.map(v=>({id:v.id,target:v.nodes.slice(0,3).map(n=>n.target),detail:v.nodes[0]?.failureSummary}))).toEqual([]);
}
async function login(page:Page) {
  await page.goto("/builds");
  await page.getByLabel("Workspace key").fill(key);
  await action(page,"Unlock workspace").click();
  await expect(action(page,"Refresh")).toBeVisible();
}

test("catalogue keyboard search, test English text, copy verbatim, return focus and favorites",async({page,context})=>{
  await context.grantPermissions(["clipboard-read","clipboard-write"]);
  await page.goto("/maps");
  await page.waitForLoadState("networkidle");
  const search=page.getByRole("searchbox");
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await search.fill("Ritual 25");
  await expect(page).toHaveURL(/q=Ritual\+25/);
  const row=page.locator("#maps-ritual-pack-size-monster-rarity-25");
  const edit=row.getByRole("button",{name:"Test & edit"});
  await edit.click();
  const dialog=page.getByRole("dialog");
  const input=dialog.getByRole("textbox",{name:"English item text"});
  await input.fill("Pack Size: +24%\nMonster Rarity: +100%");
  await expect(dialog.getByText("No match",{exact:true})).toBeVisible();
  await input.fill("Pack Size: +25%\nMonster Rarity: +100%");
  await expect(dialog.getByText("Match",{exact:true})).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(input).toBeFocused();
  await capture(page,"workbench");
  await checkAxe(page);
  await dialog.getByRole("button",{name:/^Copy:/}).click();
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(canonical(getRegexEntry("maps-ritual-pack-size-monster-rarity-25")!));
  await action(page,"Save preset").click();
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();
  await row.getByRole("button",{name:/Favorite/}).click();
  await action(page,"Favorites").click();
  await expect(page).toHaveURL(/filter=favorites/);
  await page.reload();
  await expect(row).toBeVisible();
  const savedURL=page.url();
  await page.locator('.sidebar-nav a[href="/tablets/ritual"]').first().click();
  await expect(page).toHaveURL(/tablets\/ritual$/);
  await page.goBack();
  await expect(page).toHaveURL(savedURL);
  await expect(search).toHaveValue("Ritual 25");
  await expect(row).toBeVisible();
  await page.keyboard.press("Control+k");
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await widthCheck(page,320);
  await checkAxe(page);
});

test("Ritual header collision and portable presets",async({page})=>{
  await page.goto("/tablets/ritual");
  await page.locator("#ritual-rare-monsters").getByRole("button",{name:"Test & edit"}).click();
  const dialog=page.getByRole("dialog");
  await action(page,"Try header only").click();
  await expect(dialog.getByText("No match",{exact:true})).toBeVisible();
  await action(page,"Try example lines").click();
  await expect(dialog.getByText("Match",{exact:true})).toBeVisible();
  const waiting=page.waitForEvent("download");
  await dialog.getByRole("link",{name:"Export preset"}).click();
  const json=await readFile(await (await waiting).path());
  expect(json.toString()).not.toContain("Rarity: Rare");
  await page.keyboard.press("Escape");
  await action(page,"Build a filter").click();
  await dialog.getByLabel("Import preset").setInputFiles({name:"test.json",mimeType:"application/json",buffer:json});
  await expect(dialog.getByText(/Imported. Save/)).toBeVisible();
  await action(page,"Save preset").click();
  await expect(dialog.getByLabel("Saved in this browser")).toBeVisible();
  await dialog.getByLabel("English item text").fill("Rarity: Rare\nRitual Tablet");
  await expect(dialog.getByText("No match",{exact:true})).toBeVisible();
  await widthCheck(page,390);
  await capture(page,"tablet-preset");
});

test("PoB2 file, loadout, snapshot, combined plan, exports and same HTTP MCP workspace",async({page})=>{
  test.setTimeout(150000);
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await login(page);
  await action(page,"Import").click();
  const source=page.getByRole("textbox",{name:"PoB2 XML or share code"});
  await source.fill("invalid");
  await action(page,"Preview build").click();
  await expect(page.getByRole("alert").filter({hasText:/./}).first()).toBeVisible();
  await expect(source).toHaveValue("invalid");
  await page.locator('input[type="file"]').first().setInputFiles("tests/pob/ice-shot.xml");
  await expect(source).toHaveValue(/PathOfBuilding2/);
  await action(page,"Preview build").click();
  await expect(page.getByLabel("Item set")).toHaveValue("8");
  await page.locator('input[type="file"]').first().setInputFiles({name:"large.xml",mimeType:"application/xml",buffer:Buffer.alloc(1048577)});
  await expect(page.getByText(/File too large/)).toBeVisible();
  await expect(action(page,"Save snapshot")).toHaveCount(0);
  await expect(source).toHaveValue(/PathOfBuilding2/);
  await action(page,"Preview build").click();
  await expect(page.getByRole("combobox",{name:"Passive tree"})).toHaveValue("2");
  await page.getByRole("combobox",{name:"Linked loadout"}).selectOption("A");
  await expect(page.getByLabel("Item set")).toHaveValue("2");
  await page.getByRole("combobox",{name:"Linked loadout"}).selectOption("B");
  await expect(page.getByLabel("Item set")).toHaveValue("8");
  await page.getByLabel("Snapshot name").fill("Campaign Ice Shot");
  await capture(page,"preview");
  await action(page,"Save snapshot").click();
  await expect(page.getByRole("heading",{name:"Campaign Ice Shot"})).toBeVisible();
  await capture(page,"build");
  await checkAxe(page);
  const buildDownload=page.waitForEvent("download",{timeout:10000});
  await action(page,"Export .build").click();
  const file=await buildDownload;
  expect(file.suggestedFilename()).toMatch(/\.build$/);
  expect(JSON.parse(await readFile(await file.path(),"utf8")).passives.length).toBeGreaterThan(0);
  await action(page,"Duplicate & change sets").click();
  await expect(source).toHaveValue(/PathOfBuilding2/);
  await action(page,"Preview build").click();
  await expect(page.getByLabel("Item set")).toHaveValue("8");
  await page.locator('input[type="file"]').first().setInputFiles("tests/pob/ice-upgrade.xml");
  await expect(source).toHaveValue(/PathOfBuilding2/);
  await action(page,"Preview build").click();
  await page.getByLabel("Build role").selectOption("reference");
  await page.getByLabel("Snapshot name").fill("Reference gear");
  await action(page,"Save snapshot").click();
  await expect(page.getByRole("heading",{name:"Campaign Ice Shot"})).toBeVisible();
  const currentId=await page.getByLabel("Viewing snapshot").inputValue();
  await page.getByLabel("Viewing snapshot").selectOption({index:0});
  await expect(page.getByRole("heading",{name:"Reference gear"})).toBeVisible();
  await expect(action(page,"Make active")).toBeVisible();
  await action(page,"Make active").click();
  await expect(action(page,"Make active")).toHaveCount(0);
  await page.getByLabel("Viewing snapshot").selectOption(currentId);
  await action(page,"Make active").click();
  await expect(action(page,"Make active")).toHaveCount(0);
  await page.getByLabel("Compare with").selectOption({index:1});
  await expect(page.getByRole("region",{name:"Snapshot comparison"})).toBeVisible();
  await widthCheck(page,320);
  await widthCheck(page,1440);
  await action(page,"Passive tree").click();
  const treeSearch=page.getByRole("searchbox",{name:"Search passive nodes"});
  await treeSearch.fill("#4 shock");
  await expect(page.getByText("1 matching node",{exact:true})).toBeVisible();
  await page.getByLabel("Passive node scope").selectOption("active");
  await expect(page.getByLabel("Passive node scope")).toHaveValue("active");
  await page.getByLabel("Passive node scope").selectOption("all");
  await treeSearch.fill("Cold");
  await expect(action(page,"Zoom in")).toBeVisible();
  await action(page,"Zoom in").click();
  await page.waitForLoadState("networkidle");
  const showTree=()=>page.getByRole("region",{name:"Passive skill tree"}).evaluate(el=>window.scrollBy(0,el.getBoundingClientRect().top-82));
  await showTree();
  await capture(page,"tree");
  await widthCheck(page,320);
  await showTree();
  await capture(page,"tree-mobile");
  await action(page,"Inspect").click();
  await expect(action(page,"Close details")).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(action(page,"Inspect")).toBeFocused();
  await widthCheck(page,1440);
  await action(page,"Items & plans").click();
  const add=async(raw:string)=>{
    const input=page.getByRole("textbox",{name:"Copied item text"});
    await input.fill(raw);
    await action(page,"Save item").click();
    await expect(input).toHaveValue("");
  };
  await add("Item Class: Helmets\nRarity: Rare\nTest Hat\nShabby Hood\n--------\nItem Level: 43\n--------\n+49 to maximum Life\n+8% to Fire Resistance");
  await add("Item Class: Boots\nRarity: Rare\nTest Trail\nRawhide Boots\n--------\nItem Level: 44\n--------\n+45 to maximum Life\n+29% to Cold Resistance");
  await page.getByLabel("Equipped slot 1").selectOption("Helmet");
  await page.getByLabel("Candidate 1").selectOption({index:2});
  await action(page,"Add swap").click();
  await page.getByLabel("Equipped slot 2").selectOption("Boots");
  await page.getByLabel("Candidate 2").selectOption({index:1});
  await page.getByRole("checkbox",{name:/Already have candidate 1/}).check();
  await action(page,"Add constraint").click();
  await page.getByLabel("Current value").fill("80");
  await page.getByLabel("Minimum",{exact:true}).fill("75");
  await action(page,"Compare items").click();
  await expect(page.getByText("Direct item changes")).toBeVisible();
  await expect(page.getByText(/Fire Resistance.*71.*Unmet/)).toBeVisible();
  const focusOn=async(text:string)=>page.getByRole("heading",{name:text}).evaluate(el=>{
    window.scrollBy(0,el.getBoundingClientRect().top-90);
  });
  await focusOn("Direct item changes");
  await capture(page,"comparison");
  await checkAxe(page);
  if(process.env.REGEXILE_CHECK_ENGINE==="1"){
    await action(page,"Calculate with PoB2").click();
    const heading="Ice Shot · PoB2 0.25.0";
    await expect(page.getByRole("heading",{name:heading})).toBeVisible({timeout:36000});
    await expect(page.getByRole("row",{name:"Life 669 706 +37",exact:true})).toBeVisible();
    await focusOn(heading);
    await capture(page,"engine");
    await widthCheck(page,320);
    await focusOn(heading);
    await capture(page,"engine-mobile");
    await widthCheck(page,1440);
  }
  await page.getByLabel("Plan title").fill("Two-slot upgrade");
  await page.getByLabel("Why this upgrade?").fill("Review lost fire resistance.");
  await action(page,"Save plan").click();
  await expect(page.getByRole("heading",{name:"Two-slot upgrade"})).toBeVisible();
  const planDownload=page.waitForEvent("download",{timeout:10000});
  await action(page,"Export plan").click();
  const report=JSON.parse(await readFile(await (await planDownload).path(),"utf8"));
  expect(report.plans[0].title).toBe("Two-slot upgrade");
  expect(report.shopping).toHaveLength(2);
  expect(report.shopping[0]).toMatchObject({owned:true,base:"Shabby Hood"});
  await widthCheck(page,320);
  await widthCheck(page,1024);

  await action(page,"Review & edit").click();
  await action(page,"Compare items").click();
  await page.getByLabel("Plan title").fill("Web draft");
  const unsaved=page.getByRole("textbox",{name:"Copied item text"});
  await unsaved.fill("Unfinished candidate");
  await page.getByLabel("Viewing snapshot").selectOption({index:0});
  await expect(page.getByText(/Replace equipped items together on Reference gear/)).toBeVisible();
  await expect(unsaved).toHaveValue("Unfinished candidate");
  await expect(page.getByLabel("Equipped slot 1")).toHaveValue("");
  await page.getByLabel("Viewing snapshot").selectOption(currentId);
  await expect(page.getByLabel("Equipped slot 2")).toHaveValue("Boots");
  await expect(action(page,"Calculate with PoB2")).toHaveCount(0);
  await action(page,"Compare items").click();
  await expect(page.getByLabel("Plan title")).toHaveValue("Web draft");
  const server=spawn(process.execPath,["--import","tsx","src/mcp/http.ts"],{
    windowsHide:true,env:{...getDefaultEnvironment(),NODE_ENV:"test",REGEXILE_MCP_PORT:"0",
      REGEXILE_DB_URL:process.env.REGEXILE_DB_URL,REGEXILE_USERS:process.env.REGEXILE_USERS},
  });
  try {
    const [line]=await once(server.stderr,"data",{signal:AbortSignal.timeout(15000)});
    const url=String(line).match(/http:\/\/127\.0\.0\.1:\d+\/mcp/)?.[0];
    expect(url).toBeTruthy();
    const client=await connectHttp(url!,key);
    try {
      const listing=await call(client,"list_workspace");
      expect(listing.activeId).toBe(report.snapshot.id);
      const {data}=await call(client,"get_context",{field:"plans"});
      expect(data).toHaveLength(1);
      const p=(data as Record<string,unknown>[])[0];
      expect((await call(client,"get_context",{field:"candidates"})).total).toBe(2);
      if((listing.sessions as unknown[]).length){
        const current=(await call(client,"get_context",{field:"sessions",limit:1})).data as Record<string,unknown>[];
        expect(current[0].currentRecipe).toBe(true);
        expect((await call(client,"check_farm",{slug:current[0].slug,input:current[0].input})).status).toBe("met");
      }
      expect(p.title).toBe("Two-slot upgrade");
      await call(client,"save_plan",{planId:p.id,revision:listing.revision,snapshotId:listing.activeId,swaps:p.swaps,
        constraints:p.constraints,title:"Reviewed in MCP",reason:p.reason,status:"accepted"});
    } finally {await client.close();}
  } finally {server.kill();}
  await action(page,"Refresh").click();
  await expect(page.getByRole("heading",{name:"Reviewed in MCP"})).toBeVisible();
  await expect(action(page,"Update plan")).toBeDisabled();
  await expect(page.getByLabel("Plan title")).toHaveValue("Web draft");
  await action(page,"Keep as new proposal").click();
  await expect(action(page,"Save plan")).toBeEnabled();
  await expect(page.getByLabel("Plan status")).toHaveValue("proposed");
  await action(page,"Overview").click();
  await action(page,"Chat summary").click();
  const summary=JSON.parse(await page.getByLabel("Review before sharing").inputValue());
  expect(summary.plans[0].title).toBe("Reviewed in MCP");
  expect(summary.plans[0].reason).toBeUndefined();
  await action(page,"Backup").click();
  const backupDownload=page.waitForEvent("download",{timeout:10000});
  await action(page,"Download backup").click();
  const backup=await readFile(await (await backupDownload).path(),"utf8");
  expect(backup.includes(key)).toBe(false);
  expect(JSON.parse(backup).plans[0].title).toBe("Reviewed in MCP");
  expect(JSON.parse(backup).plans[0].impact.checks[0]).toMatchObject({projected:71,status:"unmet"});
  await action(page,"Lock").click();
  await page.getByLabel("Workspace key").fill(process.env.REGEXILE_READ_KEY!);
  await action(page,"Unlock workspace").click();
  await expect(page.getByText(/Read only/)).toBeVisible();
  await page.getByLabel("Viewing snapshot").selectOption({index:0});
  await expect(page.getByRole("heading",{name:"Reference gear"})).toBeVisible();
  await expect(action(page,"Make active")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("guide body search, fragment navigation, back and short landscape",async({page})=>{
  await page.setViewportSize({width:812,height:375});
  await page.goto("/farms/ritual");
  await page.getByRole("searchbox").fill("Wombgift");
  await expect(page).toHaveURL(/q=Wombgift/);
  const guide=page.getByRole("region",{name:"Matching farm guides"}).getByRole("link",{name:/Catalyst/});
  await expect(guide).toHaveAttribute("href",/catalyst#farm-section-/);
  await guide.click();
  await expect(page).toHaveURL(/catalyst#farm-section-/);
  const target=page.locator(new URL(page.url()).hash);
  await expect(target).toBeInViewport();
  await expect.poll(async()=> (await target.boundingBox())?.y??0).toBeGreaterThan(54);
  await page.goBack();
  await expect(page.getByRole("searchbox")).toHaveValue("Wombgift");
  await page.getByRole("searchbox").fill("Freedom of Faith");
  await page.getByRole("region",{name:"Matching farm guides"}).getByRole("link",{name:/Ritual/}).click();
  await expect(page).toHaveURL(/ritual#farm-section-/);
  await expect(page.locator(new URL(page.url()).hash)).toBeInViewport();
  await page.goto("/maps");
  await action(page,"Build a filter").click();
  await expect(action(page,"Close details")).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(action(page,"Build a filter")).toBeFocused();
  await page.goto("/farms/no-such-farm");
  await expect(page.getByRole("heading",{name:"Page not found"})).toBeVisible();
});

test("locking a shared browser session clears other tabs and refuses stale writes",async({page,context})=>{
  await login(page);
  const second=await context.newPage();
  await second.goto("/builds");
  await expect(action(second,"Lock")).toBeVisible();
  const origin=new URL(page.url()).origin;
  const read=await context.request.post(origin+"/api/workspace",{headers:{origin},data:{action:"workspace",input:{}}});
  const {sessionId}=await read.json();
  expect(read.headers()["cache-control"]).toContain("no-store");
  await action(second,"Lock").click();
  await expect(page.getByLabel("Workspace key")).toBeVisible();
  await second.getByLabel("Workspace key").fill(process.env.REGEXILE_OTHER_KEY!);
  await action(second,"Unlock workspace").click();
  await expect(second.getByText(/Read only/)).toBeVisible();
  const api=(id:string)=>context.request.post(origin+"/api/workspace",{
    headers:{origin,"x-regexile-session":id},data:{action:"saveItem",input:{raw:"Synthetic",revision:0}},
  });
  expect((await api(sessionId)).status()).toBe(401);
  const other=await context.request.post(origin+"/api/workspace",{headers:{origin},data:{action:"workspace",input:{}}});
  const workspace=await other.json();
  expect(workspace.snapshots).toEqual([]);
  expect((await api(workspace.sessionId)).status()).toBe(403);
  expect((await context.request.post(origin+"/api/workspace",{headers:{origin:"https://invalid.example"},data:{action:"workspace",input:{}}})).status()).toBe(403);
});

test("public layouts and mobile navigation",async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:720},hasTouch:true,isMobile:true});
  const page=await context.newPage();
  await page.goto("/maps");
  await action(page,"Open navigation").tap();
  await page.getByRole("dialog").getByRole("link",{name:"Ritual",exact:true}).last().tap();
  await expect(page).toHaveURL(/farms\/ritual/);
  await checkAxe(page);
  await page.goto("/maps");
  await checkAxe(page);
  await action(page,"Build a filter").tap();
  await widthCheck(page,320);
  await action(page,"Close details").tap();
  await context.close();
});
