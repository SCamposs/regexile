import {build} from "esbuild";
import {chromium} from "@playwright/test";
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {itemDetails} from "../../src/companion/item-details.ts";

const out=resolve("build/companion-gear-preview");
await mkdir(out,{recursive:true});
const preview=await build({
  stdin:{contents:`
    import {createRoot} from 'react-dom/client';
    import {GearCompare} from './gear-compare';
    import './styles.css';
    createRoot(document.getElementById('root')).render(<GearCompare analysis={window.model} disabled={false}/>);
  `,loader:"tsx",resolveDir:resolve("desktop/ui")},
  bundle:true,jsx:"automatic",outfile:resolve(out,"app.js"),write:false,external:["./fonts/*"],
  define:{"process.env.NODE_ENV":'"production"'},
});
const slots=[
  ["Weapon 1 Swap","Rare","Bramble Song","Dualstring Bow"],
  ["Helmet","Unique","Crown of the Pale King","Shabby Hood"],
  ["Weapon 2 Swap","Normal","Primed Quiver",""],
  ["Gloves","Magic","Superior Gloves of the Fire",""],
  ["Body Armour","Unique","Reverie","Silk Robe"],
  ["Boots","Rare","Stone Stride","Sandsworn Sandals"],
  ["Ring 1","Rare","Phoenix Loop","Gold Ring"],
  ["Amulet","Unique","The Eternal Flame","Gold Amulet"],
  ["Belt","Rare","Essence Strap","Fine Belt"],
  ["Flask 1","Magic","Powerful Life Flask",""],
  ["Flask 2","Normal","Mana Flask",""],
  ["Charm 1","Unique","The Fall of the Axe","Thawing Charm"],
  ["Charm 2","Magic","Sunburst Thawing Charm of the Perpetual",""],
  ["Charm 3","Magic","Flooded Dousing Charm of the Endless",""],
  ["Jewel 11184","Rare","Azure Fragment","Sapphire"],
];
const items=slots.map(([slot,rarity,name,base])=>{
  const raw=["Rarity: "+rarity,name,base,"Item Level: 82","Variant: Original","Quality: 20%","Requires Level 55, 46 Strength","Sockets: S S","Implicits: 1","+40 to maximum Mana","{rune}12% increased Fire Damage","{desecrated}+47 to maximum Energy Shield","+12% to all Elemental Resistances","+70 to maximum Life","An unrecognized line"].filter(Boolean).join("\n");
  return {slot,name,raw,socketName:slot.startsWith("Jewel")?"Zarokh's Gift":undefined,nodeId:slot.startsWith("Jewel")?11184:null,details:itemDetails({raw,modRanges:[]})};
});
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1280,height:900},hasTouch:true});
  page.setDefaultTimeout(4000);
  const errors=[];
  page.on("pageerror", e=>errors.push(e.message));
  await page.route("**/*",route=>route.fulfill({contentType:"text/html",body:'<html lang="pt-BR"><body style="padding:20px"><div id="root"></div></body></html>'}));
  await page.goto("https://companion.test");
  await page.evaluate(items=>{
    const gear=items.filter(i=>!i.nodeId).map(i=>({slot:i.slot,description:i.name}));
    window.model={profileId:'synthetic',skillKey:'1',engineAvailable:true,weaponSet:2,gear,skill:"Ice Shot"};
    window.chrome ??= {}; window.chrome.webview={
      addEventListener(type,fn){window.reply=fn},
      postMessage({action,id}) {
        const data=action==="build.equipment"?{items,emptySlots:["Ring 2"]}:{before:{TotalDPS:1340,Life:670,FireResist:72},after:{TotalDPS:1520,Life:700,FireResist:69},delta:{TotalDPS:180,Life:30,FireResist:-3}};
        window.reply({data:{id,ok:true,data}});
      }
    };
  },items);
  for(const f of preview.outputFiles) if(f.path.endsWith(".css"))await page.addStyleTag({content:f.text});else await page.addScriptTag({content:f.text});
  const inspector=page.locator(".equipment-inspector").first();
  await page.getByText("Vazio").waitFor();
  await page.screenshot({path:resolve(out,"gear.png"),fullPage:true});
  const helmet=page.getByRole("button",{name:/Elmo · Crown/});
  await helmet.focus();
  await inspector.getByText("Crown of the Pale King").waitFor();
  await page.keyboard.press("Escape");
  await inspector.getByText("Bramble Song").waitFor();
  await page.getByRole("button",{name:/Zarokh/}).tap();
  await inspector.getByText("Azure Fragment").waitFor();
  await inspector.getByText("Encaixes · 2").waitFor();
  await inspector.getByText("Original",{exact:true}).waitFor();
  await inspector.getByRole("button",{name:"Texto original"}).click();
  await inspector.locator("pre").getByText(/An unrecognized line/).waitFor();
  await page.getByRole("button",{name:/Botas · Stone/}).click();
  await page.getByRole("textbox",{name:"Item proposto"}).fill("Item Class: Helmets\nRarity: Rare\nFire Guard\nShabby Hood\n+70 to maximum Life\n+40% to Fire Resistance");
  assert.equal(await helmet.getAttribute("aria-pressed"),"true");
  await page.getByRole("button",{name:"Comparar com o equipado"}).click();
  await page.getByRole("row",{name:/Resistência a fogo/}).waitFor();
  await page.screenshot({path:resolve(out,"comparison.png"),fullPage:true});
  for (const width of [760,560,360]) {
    await page.setViewportSize({width,height:720});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),"Overflow at "+width);
    await page.screenshot({path:resolve(out,"comparison-"+width+".png"),fullPage:true});
  }
  await page.getByRole("textbox",{name:"Item proposto"}).fill("Rarity: Rare\nFire Ring\nGold Ring");
  assert.equal(await helmet.getAttribute("aria-pressed"),"true","Ambiguous rings should not change the slot.");
  assert.equal(await page.getByRole("row").count(),0,"An edited item clears obsolete deltas.");
  assert.deepEqual(errors,[]);
  console.log("Equipment flow OK.");
} finally { await browser.close(); }
