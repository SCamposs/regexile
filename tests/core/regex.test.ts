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
  assert.equal(compose({entryIds:all.slice(0,2),mode:"or"},waystone).matches,true);
  assert.equal(compose({entryIds:all.slice(2,4),mode:"or"},waystone).searches.length,2);
  assert.throws(()=>compose({entryIds:["(a+)+$"]}));
  assert.throws(()=>compose({entryIds:["general-random-modifier"],minimums:{tier:3}}));
});
