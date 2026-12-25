import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parsePob } from "../../src/domain/pob";
import { slotView } from "../../src/domain/pob/slot-view";
import { itemFacts } from "../../src/domain/items";
import { itemDetails } from "../../src/domain/item-inspection";
import { buildView } from "../../src/server/projections";

test("web projection observes item/weapon sets, separate tree jewels, empty and unresolved slots",()=>{
  const build=parsePob(readFileSync("tests/pob/ice-shot.xml","utf8"));
  const set=build.itemSets.find(s=>s.id===build.active.itemSetId)!;
  set.runes.push({slotName:"Helmet Rune 1",runeName:"Iron Rune"},{slotName:"Helmet Rune bogus",runeName:"Other"});
  set.slots.push({name:"Unknown",itemId:null,weaponSet:null,attributes:{}});
  build.trees.find(t=>t.id===build.active.treeId)!.jewels.push({itemId:"2",nodeId:123456});
  const {gear,jewels}=slotView(buildView(build));
  assert.match(gear.find(s=>s.name==="Weapon 1")!.raw!,/Crude Bow/);
  assert.equal(gear.some(s=>s.name.includes("Swap")),false);
  assert.equal(gear.find(s=>s.name==="Amulet")?.empty,true);
  assert.equal(gear.find(s=>s.name==="Unknown")?.empty,false);
  assert.deepEqual(gear.find(s=>s.name==="Helmet")?.runes,["Helmet Rune 1 · Iron Rune"]);
  assert.match(jewels.at(-1)!.name,/activity unconfirmed/);
  build.active.weaponSet=2;
  const swapped=slotView(buildView(build)).gear;
  assert.match(swapped.find(s=>s.name==="Weapon 1 Swap")!.raw!,/Shortbow/);
  assert.equal(swapped.some(s=>s.name==="Weapon 1"),false);
  build.active.itemSetId="2";
  assert.equal(slotView(buildView(build)).gear.find(s=>s.name==="Weapon 1 Swap")?.empty,true);
  build.active.itemSetId=null;
  assert.deepEqual(slotView(buildView(build)).gear,[]);
});

test("inspection preserves tagged source categories without promoting variants to active effects",()=>{
  for(const rarity of ["Normal","Magic","Rare","Unique"]) {
    const raw="Rarity: "+rarity+"\n"+(["Rare","Unique"].includes(rarity)?"Quiet Hood\n":"")+"Shabby Hood\nVariant: Blue\nSockets: S S\nImplicits: 1\n+12 to maximum Life\n{rune}+5 to Strength\n+4 to Dexterity (desecrated)\n{variant:2}+6 to Spirit\nGrants Skill: Ice Shot\n{corrupted}+2 to Strength\n???";
    const facts=itemDetails({raw,modRanges:[]});
    assert.equal(facts.rarity,rarity);
    assert.equal(facts.sockets,"S S");
    assert.ok(facts.properties.some(p=>p.name==="Variant" && p.value==="Blue"));
    assert.deepEqual(facts.modifiers.flatMap(m=>m.categories),["implicit","rune","desecrated","variant:2","granted-skill","corrupted"]);
    assert.equal(facts.omittedLines,1);
  }
  assert.equal(itemDetails({raw:"broken\n???",modRanges:[]}).rawText,null);
});

test("PoB level zero, missing values and positive partial requirements stay distinct",()=>{
  const hood="Rarity: RARE\nQuiet Hood\nShabby Hood\n";
  assert.equal(itemFacts(hood+"LevelReq: 0").requiredLevel,0);
  assert.equal(itemFacts(hood+"LevelReq: ").requiredLevel,null);
  assert.equal(itemFacts(hood).requiredLevel,null);
  const partial=itemFacts(hood+"Requires Level 22, 15 Dex");
  assert.equal(partial.requiredLevel,22);
  assert.deepEqual(partial.attributes,{Strength:null,Dexterity:15,Intelligence:null});
});
