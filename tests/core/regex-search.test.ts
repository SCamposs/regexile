import assert from "node:assert/strict";
import { test } from "node:test";
import { regexSections } from "../../src/content/regex";
import { farmGuides } from "../../src/content/farms";
import { archivedFarmSearchGuides } from "../../src/content/farm-history";
import { filterEntries, filterFarmGuides, guideAnchor } from "../../src/lib/search";

function ids(query:string) {
  return filterEntries(regexSections,query).map(({entry})=>entry.id);
}

test("catalogue search recognizes Portuguese aliases, exact IDs and legacy rolls without matching +25%",()=>{
  assert.ok(ids("raridade de itens").includes("maps-item-rarity"));
  assert.ok(ids("raridade dos monstros").includes("maps-monster-rarity"));
  assert.ok(ids("tamanho do grupo").includes("maps-pack-size"));
  assert.deepEqual(ids("ritual-rare-monsters"),["ritual-rare-monsters"]);
  assert.ok(ids("+25%").includes("maps-item-rarity"));
  const historical=regexSections.flatMap(s=>s.entries).filter(e=>e.verification==="historical").map(e=>e.id);
  assert.deepEqual(ids("+2"),historical);
  assert.deepEqual(ids("histórico"),historical);
  assert.deepEqual(ids("constructor"),[]);
});

test("guide search preserves section anchors and keeps the static index separate from queries",()=>{
  assert.deepEqual(filterFarmGuides(farmGuides,"Jado").map(({ path }) => path),["/farms/current/ritual"]);
  const guide=filterFarmGuides(archivedFarmSearchGuides,"Jado").find(entry => entry.slug === "abyss-rares");
  assert.ok(guide);
  assert.equal(guide.path,"/farms/archive/0.5.5/abyss-rares");
  const first=guideAnchor(guide,"Jado");
  assert.ok(first && first.hash.startsWith("#farm-section-"));
  assert.equal(guide.sections[Number(first.hash.slice(14))]?.title,first.title);
  assert.deepEqual(filterFarmGuides(archivedFarmSearchGuides,"unknown-local-query"),[]);
  assert.deepEqual(guideAnchor(guide,"Jado"),first);
  assert.equal(guideAnchor(guide,"unknown-local-query"),undefined);
});
