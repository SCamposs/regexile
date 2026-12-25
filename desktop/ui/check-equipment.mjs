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
    createRoot(document.getElementById('root')).render(<GearCompare analysis={window.model} disabled={false}
      focus={{label:"Deadeye 80"}} gearPlanId="active-plan" act={async(action,payload)=>{window.action={action,payload};return true;}}/>);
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
  const raw=["Rarity: "+rarity,name,base,"Item Level: 82","Variant: Original","Quality: 20%","Requires Level 55, 46 Strength","Sockets: S S",
    ...(slot==="Helmet"?["Rune: Iron Rune","Rune: None"]:[]),
    "Implicits: 1","+40 to maximum Mana","{rune}12% increased Fire Damage","{desecrated}+47 to maximum Energy Shield","+12% to all Elemental Resistances","+70 to maximum Life","{range:0.75}(8-12)% increased Damage","An unrecognized line"].filter(Boolean).join("\n");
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
    window.model={profileId:'synthetic',effectiveRevision:"a",level:48,metrics:{Str:36},skillKey:'1',engineAvailable:true,weaponSet:2,gear,skill:"Ice Shot"};
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=48;
    const pen=canvas.getContext("2d");
    pen.fillStyle="#c9a85e";pen.fillRect(8,8,32,32);pen.clearRect(14,14,20,20);
    const src=canvas.toDataURL();
    const descriptor=(key,src)=>({w:1,h:1,key,src});
    items[0].art={key:"bow",w:2,h:4};
    items[1].art=descriptor("cached",src);
    items[1].runeSlots=[{socket:"Helmet Rune 1",name:"Iron Rune",art:descriptor("rune",src)}];
    items[2].art=descriptor("blocked","https://example.org/not-allowed.png");
    items[3].art=descriptor("invalid","data:image/png;base64,YWJj");
    items[4].art=descriptor("robe");
    items[6].art=descriptor("ring");
    const focusGear=[
      {slot:"Helmet",name:"Target Hood",base:"Shabby Hood",details:"Leveling",status:"different",
        gaps:[{stat:"Maximum Life",current:70,target:90}],art:descriptor("cached",src)},
      {slot:"Ring 2",details:"Gold Ring",status:"missing"},
    ];
    const priorities=[{priority:1,slot:"Weapon 1 Swap",upgrade:"Procure dano físico",reason:"Fortalece o acerto do arco.",strategy:"independent"},
      {priority:2,slot:"Helmet",upgrade:"Troque o elmo",reason:"Recupere vida.",strategy:"focus"}];
    let imagesEnabled=false,active=0;
    window.requests=[];
    window.peak=0;
    window.chrome ??= {}; window.chrome.webview={
      addEventListener(type,fn){window.reply=fn},
      async postMessage({action,id,payload}) {
        window.requests.push({action,payload});
        if(action==="build.artPreference")imagesEnabled=payload.enabled;
        if(action==="build.art") {
          window.peak=Math.max(++active,window.peak);
          await new Promise(r=>setTimeout(r,80));active--;
        }
        const data=action==="build.equipment"?{imagesEnabled,items,focusGear,priorities,emptySlots:["Ring 2"]}:
          action==="build.artLookup"?{art:descriptor("candidate",src)}:
          action==="build.art"?{src:payload.key==="blocked"?undefined:src}:
          {before:{TotalDPS:1340,Life:670,FireResist:72},after:{TotalDPS:1520,Life:700,FireResist:69},delta:{TotalDPS:180,Life:30,FireResist:-3}};
        window.reply({data:{id,ok:true,data}});
      }
    };
  },items);
  for(const f of preview.outputFiles) if(f.path.endsWith(".css"))await page.addStyleTag({content:f.text});else await page.addScriptTag({content:f.text});
  const inspector=page.locator(".equipment-inspector").first();
  await page.getByText("Vazio").waitFor();
  assert.equal(await page.locator("img").count(),0);
  assert.equal(await page.evaluate(()=>window.requests.some(r=>r.action==="build.art")),false);
  await page.getByText("Procure dano físico").waitFor();
  await page.screenshot({path:resolve(out,"gear.png"),fullPage:true});
  const helmet=page.getByRole("button",{name:/Elmo · Crown/});
  await helmet.focus();
  await inspector.getByText("Crown of the Pale King").waitFor();
  await page.getByRole("tooltip").getByText("Crown of the Pale King").waitFor();
  await page.keyboard.press("Escape");
  await inspector.getByText("Bramble Song").waitFor();
  const images=page.getByRole("switch",{name:"Imagens oficiais"});
  await images.click();
  await inspector.locator("img").waitFor();
  await page.locator('[data-position="ring1"] img').waitFor();
  assert.equal(await page.evaluate(()=>window.peak),2);
  assert.equal(await page.evaluate(()=>window.requests.filter(r=>r.payload.key==="bow").length),1);
  assert.equal(await page.evaluate(()=>window.requests.some(r=>r.payload.key==="cached")),false);
  await page.locator('[data-position="secondary"] .slot-art').waitFor();
  await page.locator('[data-position="gloves"] .slot-art').waitFor();
  await page.getByRole("button",{name:"2 Elmo"}).click();
  await page.getByText("Troque o elmo").waitFor();
  await inspector.getByText("Força 46 · faltam 10").waitFor();
  await inspector.locator(".gear-rune img").waitFor();
  assert.equal(await inspector.getByText("Iron Rune",{exact:true}).count(),1);
  assert.equal(await inspector.getByText("None",{exact:true}).count(),0);
  await inspector.getByText(/Posição no intervalo 75%/).waitFor();
  const focus=page.getByRole("switch",{name:"Comparar com a referência"});
  await focus.click();
  await page.getByText("Target Hood").waitFor();
  await page.getByText("70 → 90").waitFor();
  await page.getByText("Falta equipar").waitFor();
  await page.screenshot({path:resolve(out,"focus.png"),fullPage:true});
  await page.getByRole("button",{name:/Anel 2 · Vazio/}).click();
  await page.locator(".focus-details").getByText("Gold Ring").waitFor();
  await focus.click();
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
  await page.locator(".equipment-inspector").nth(1).locator("img").waitFor();
  await images.click();
  await page.locator(".item-art img").first().waitFor({state:"detached"});
  await helmet.locator(".slot-art").waitFor();
  await page.screenshot({path:resolve(out,"comparison.png"),fullPage:true});
  for (const width of [760,560,360]) {
    await page.setViewportSize({width,height:720});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),"Overflow at "+width);
    await page.screenshot({path:resolve(out,"comparison-"+width+".png"),fullPage:true});
  }
  await page.getByRole("textbox",{name:"Item proposto"}).fill("Rarity: Rare\nFire Ring\nGold Ring");
  assert.equal(await helmet.getAttribute("aria-pressed"),"true","Ambiguous rings should not change the slot.");
  assert.equal(await page.getByRole("row").count(),0,"An edited item clears obsolete deltas.");
  await helmet.click();
  const back=page.getByRole("button",{name:"Voltar aos itens"});
  await page.waitForFunction(()=>document.activeElement?.matches(".gear-back"));
  await back.click();
  assert.ok(await helmet.evaluate(el=>document.activeElement===el));
  await page.getByRole("button",{name:"Remover prioridades"}).click();
  assert.equal(await page.evaluate(()=>window.action),undefined);
  await page.getByRole("button",{name:"Confirmar remoção"}).click();
  assert.deepEqual(await page.evaluate(()=>window.action),{action:"characterClearGearPlan",payload:{id:"active-plan",profileId:"synthetic",effectiveRevision:"a"}});
  assert.deepEqual(errors,[]);
  console.log("Equipment flow OK.");
} finally { await browser.close(); }
