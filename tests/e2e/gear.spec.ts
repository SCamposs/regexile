import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parsePob } from "../../src/domain/pob";
import { buildView } from "../../src/server/projections";

test.use({hasTouch:true});
test("stored gear supports hover, keyboard, touch and a narrow inspector without writing",async({page})=>{
  const raw=readFileSync("tests/pob/ice-shot.xml","utf8")
    .replace("Evasion: 15","Evasion: 15\nRequires Level 22, 15 Dex")
    .replace("Quiet Hood","Quiet Hood of the High Mountains")
    .replace("Evasion: 21","Evasion: 21\nSockets: S S\nVariant: Winter")
    .replace("+35 to maximum Life","+35 to maximum Life\n{rune}+7 to Strength\nUnrecognised source line");
  const build=buildView(parsePob(raw));
  const snapshot={id:"sample",name:"Ice Shot",kind:"character",selection:build.active,updatedAt:"2026-01-01"};
  const calls:string[]=[];
  await page.route("**/api/workspace",route=>{
    const {action}=route.request().postDataJSON();
    calls.push(action);
    return route.fulfill({json:action==="build"?build:{
      sessionId:"sample",revision:1,activeId:snapshot.id,snapshots:[snapshot],
      items:[],plans:[],sessions:[],canCalculate:false,canWrite:false,
    }});
  });
  await page.goto("/builds");
  const gear=page.getByRole("region",{name:"Equipment",exact:true});
  const hat=gear.getByRole("button",{name:/Quiet Hood/});
  const preview=page.getByRole("tooltip");
  const dialog=page.getByRole("dialog");
  await expect(hat).toBeVisible();
  await expect(gear.getByRole("img")).toHaveCount(0);
  await hat.hover();
  await expect(preview).toContainText("+35 to maximum Life");
  await page.mouse.move(1,1);
  await expect(preview).toBeHidden();
  await hat.focus();
  await expect(preview).toBeVisible();
  await hat.press("Enter");
  await expect(dialog).toContainText("Sockets S S");
  await expect(dialog).not.toContainText(/Requires level 0|Str \?|Dex \?|Int \?/i);
  await expect(dialog.getByText("Requirements",{exact:true})).toHaveCount(0);
  await expect(dialog.locator("pre").first()).toContainText("LevelReq: 0");
  await expect(dialog.locator(".gear-mods").filter({hasText:"rune"})).toContainText("+7 to Strength");
  await expect(dialog.locator("pre").first()).toContainText("Unrecognised source line");
  const copied=await page.evaluateHandle(()=>{
    const values:string[]=[];
    Object.defineProperty(navigator,"clipboard",{value:{async writeText(text:string){values.push(text);}}});
    return values;
  });
  await dialog.getByRole("button",{name:"Copy item",exact:true}).click();
  await expect(dialog.getByRole("status")).toHaveText("Text copied.");
  expect(await copied.jsonValue()).toEqual([build.items.find(item=>item.id==="2")!.raw]);
  await page.keyboard.press("Escape");
  await expect(hat).toBeFocused();
  for(const width of [1440,320]) {
    await page.setViewportSize({width,height:800});
    await page.keyboard.press("Escape");
    await expect(preview).toBeHidden();
    await gear.scrollIntoViewIfNeeded();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({path:".local/evidence/gear-"+width+".png"});
    await hat.tap();
    await expect(dialog).toBeVisible();
    await expect.poll(()=>dialog.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({path:".local/evidence/item-"+width+".png"});
    await dialog.getByRole("button",{name:"Close details"}).tap();
    await expect(dialog).toBeHidden();
  }
  await gear.getByRole("button",{name:/Frost Trail/}).tap();
  await expect(dialog.locator(".fact-row").filter({hasText:"Requirements"})).toHaveText("RequirementsLevel 22 · Dex 15");
  await expect(dialog).not.toContainText(/Sockets \?|Str \?|Int \?/);
  await dialog.getByRole("button",{name:"Close details"}).tap();
  await gear.getByText("Equipment list",{exact:true}).click();
  await expect(gear.locator(".fact-row").filter({hasText:"Body Armour"})).toContainText("Empty");
  expect(calls.every(action=>["workspace","build"].includes(action))).toBe(true);
});
