import assert from "node:assert/strict";
import { test } from "node:test";
import { canonical, compose, matchSearch } from "../../src/domain/regex";
import { getRegexEntry, regexSections } from "../../src/content/regex";
import { SEARCH_LIMIT } from "../../src/config/game";

test("the editorial target cannot promote historical Tablet or Waystone entries",()=>{
  const old = getRegexEntry("general-two-random-modifiers")!;
  assert.equal(old.validatedAgainst,null);
  assert.equal(old.verification,"historical");
  assert.equal(getRegexEntry("maps-pack-size")?.validatedAgainst,null);
  assert.equal(getRegexEntry("general-one-random-modifier")?.validatedAgainst,"1.0.0");
  assert.throws(()=>compose({entryIds:[old.id]}),/retired/);
  for(const e of regexSections.flatMap(s=>s.entries)) {
    assert.equal(e.clientTested,false);
    assert.ok(canonical(e).length<=SEARCH_LIMIT);
  }
});
test("thresholds handle digits, signs, case, other lines and missing properties",()=>{
  for (const minimum of [0,1,9,10,25,40,99,100,205,999]) {
    const {searches} = compose({entryIds:[],minimums:{itemRarity:minimum}});
    for (const n of [0,9,10,23,24,25,26,39,40,99,100,125,189,205,900,999,1000]) {
      const text = "MONSTER RARITY: +200%\r\nItem Rarity: +" + n + "%";
      assert.equal(matchSearch(searches[0],text),n>=minimum,text);
    }
    for(const bad of ["Monster Rarity: +99%","Item Rarity: +\n25%","Item Rarity: -999%","Item Rarity: 999","Item Rarity: +x999%"])
      assert.equal(matchSearch(searches[0],bad),false);
  }
});
test("exact clauses, disjunction, independent tier and revive checks, splitting without truncation",()=>{
  const waystone = "Waystone (Tier 15)\nRevives Available: 3\nPack Size: +25%\nMonster Rarity: +26%";
  const preset = {entryIds:["maps-ritual-pack-size-monster-rarity-25"],minimums:{tier:15,revives:3}};
  assert.equal(compose(preset,waystone).matches,true);
  for(const [word,replacement] of [["15","14"],["3","2"],["25","24"],["26","0"],["Monster","Item"]])
    assert.equal(compose(preset,waystone.replace(word,replacement)).matches,false);
  const all = regexSections[0].entries.map(e=>e.id);
  const split=compose({entryIds:all,minimums:{tier:15,revives:2,itemRarity:44,packSize:50,monsterRarity:50}});
  assert.ok(split.searches.length>1 && split.searches.every(s=>s.length<=SEARCH_LIMIT));
  assert.ok(split.guidance);
  assert.deepEqual(compose({entryIds:[all[0]]}).searches,[canonical(getRegexEntry(all[0])!)]);
  assert.equal(compose({entryIds:["maps-item-rarity","maps-pack-size"],mode:"or"},waystone).matches,true);
  assert.equal(compose({entryIds:["maps-ritual-density-shortlist","maps-ritual-pack-size-monster-rarity-25"],mode:"or"},waystone).searches.length,2);
  assert.throws(()=>compose({entryIds:["(a+)+$"]}));
  assert.throws(()=>compose({entryIds:["general-random-modifier"],minimums:{tier:3}}));
});

test("all active English examples satisfy their own clauses, even in CRLF copies with item headers",()=>{
  const context="Item Class: Tablets\r\nRarity: Rare\r\nRitual Tablet\r\n--------\r\nItem Level: 82\r\nCorrupted";
  for (const e of regexSections.flatMap(s=>s.entries).filter(e=>e.verification!=="historical")) {
    const text=(e.id.startsWith("maps-")?"Item Class: Waystones\r\nRarity: Magic":context)
      +"\r\n"+e.patterns.map(p=>p.sourceText).join("\r\n");
    assert.equal(compose({entryIds:[e.id]},text).matches,true,e.id);
    assert.equal(matchSearch(canonical(e),text),true,e.id);
    for (const p of e.patterns) {
      assert.equal(matchSearch(p.value,context),false,e.id);
      assert.ok(p.sourceText,e.id);
      assert.equal(matchSearch(p.value,p.sourceText),true,e.id);
    }
  }
});

test("simple Waystone searches reject substring collisions, negative values and partial numbers",()=>{
  for (const [entryId,text] of [
    ["maps-pack-size","Attack Speed: +12%"],["maps-monster-rarity","Normal or Rare"],
    ["maps-item-rarity","Item Rarity: +0%"],["maps-effectiveness","Monster Effectiveness: -10%"],
    ["maps-pack-size","Pack Size: +025%"],["maps-monster-rarity","Monster Rarity: +32% (invalid)"],
    ["maps-item-rarity","Item Rarity: +25.0%"],["ritual-rare-monsters","Rarity: Rare"],
    ["ritual-rare-monsters","Revived Monsters from Ritual Altars in Map have 50% increased chance to be Magic"],
    ["breach-hiveblood-60","160% increased Quantity of Hiveblood found in Map"],
    ["breach-wombgifts-50","65% increased Quantity of Wombgifts found in Map"],
  ]) assert.equal(compose({entryIds:[entryId]},text).matches,false,text);
  assert.equal(compose({entryIds:[],minimums:{packSize:25}},"Pack Size: +004%").matches,false);
});

test("every threshold accepts the exact minimum and rejects one less",()=>{
  for(let i=1;i<=999;i++){
    const result=compose({entryIds:[],minimums:{monsterRarity:i}});
    for(const n of [i-1,i,i+1,1000]) {
      assert.equal(matchSearch(result.searches[0],"Monster Rarity: +"+n+"%"),n>=i,i+" vs "+n);
    }
  }
  for(let tier=1;tier<=16;tier++) {
    const search=compose({entryIds:[],minimums:{tier}}).searches[0];
    for (let roll=0;roll<=17;roll++) {
      for(const sample of ["Waystone Tier: "+roll, "Magic Waystone (Tier "+roll+") of Trials"])
        assert.equal(matchSearch(search,sample),roll>=tier && roll<=16,sample);
    }
    assert.equal(matchSearch(search,"Tier: 16"),false);
  }
  for(let revives=0;revives<=6;revives++) {
    const search=compose({entryIds:[],minimums:{revives}}).searches[0];
    for (let roll=0;roll<=7;roll++) assert.equal(matchSearch(search,"Revives Available: "+roll),roll>=revives && roll<=6);
  }
});

test("multiple pasted items cannot jointly pass, and feedback identifies a missing part in a single group",()=>{
  const preset={entryIds:["maps-ritual-pack-size-monster-rarity-25"]};
  for (const header of ["Rarity: Rare","Item Class: Waystones","Waystone (Tier 15)","Waystone Tier: 15","Breach Tablet"]) {
    const two=[header,"Pack Size: +25%",header,"Monster Rarity: +25%"].join("\r\n");
    assert.throws(()=>compose(preset,two),/one item/);
  }
  assert.throws(()=>compose(preset,"x".repeat(16385)),/16,384/);
  assert.equal(compose(preset,"\n".repeat(16384)).matches,false);
  assert.throws(()=>compose(preset,"  Rarity: Rare\r\n\n\tRarity: Magic"),/one item/);
  const first=compose(preset,"Pack Size: +25%");
  assert.deepEqual(first.checks[0].clauses.map(c=>[c.label,c.matches]),[["Pack Size 25%+",true],["Monster Rarity 25%+",false]]);
  assert.deepEqual(compose({...preset,minimums:{packSize:25}}).searches,first.searches);
  const either={entryIds:[...preset.entryIds,"maps-item-rarity"],mode:"or" as const};
  assert.equal(compose(either,"Pack Size: +25%").matches,false);
  assert.equal(compose(either,"Item Rarity: +25%").matches,true);
  assert.equal(compose(either).searches.length,2);
});
