import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { parsePob, equippedItems } from "../../src/domain/pob";
import { allocations, indexPassives } from "../../src/domain/pob/passive-data";
import { simulate, engineInfo, recommendPassives } from "../../src/server/worker";

const read = (name: string) => parsePob(readFileSync("tests/pob/" + name + ".xml", "utf-8"));
const original = read("ice-shot");

test(`PoB2 v${engineInfo().version} recomputes helmet and boots in the same Ice Shot context`, async () => {
  assert.ok(engineInfo().available, "Run scripts/engine/setup.ps1 first.");
  const swaps = equippedItems(read("ice-upgrade")).filter(item => ["Helmet", "Boots"].includes(item.slot));
  assert.equal(swaps.length, 2);
  const actual = await simulate(original, swaps);
  assert.ok(actual.status === "calculated", JSON.stringify(actual));
  assert.equal(actual.baseline.skill, "Ice Shot");
  assert.equal(actual.candidate.skill, "Ice Shot");
  assert.equal("gear" in actual.candidate, false);
  assert.deepEqual([actual.baseline.metrics.Life, actual.candidate.metrics.Life], [669, 706]);
  assert.deepEqual([actual.baseline.metrics.FireResist, actual.candidate.metrics.FireResist], [-33, -42]);
  assert.deepEqual([actual.baseline.metrics.ColdResist, actual.candidate.metrics.ColdResist], [-38, -21]);
  assert.equal(actual.candidate.metrics.AverageHit, undefined);
  assert.match(actual.limitations, /AverageHit/);

  // A caller changing its result must not corrupt the worker cache.
  actual.candidate.metrics.Life = -1;
  const repeat = await simulate(original, swaps);
  assert.ok(repeat.status === "calculated");
  assert.equal(repeat.candidate.metrics.Life, 706);
});

test("PoB2 loads both Windows clipboard items directly with class, requirements and separators", async () => {
  // Synthetic English clipboard text with the same modifiers as the upgrade XML.
  const helmet = [
    "Item Class: Helmets", "Rarity: Rare", "Test Hat", "Shabby Hood", "--------",
    "Evasion Rating: 19", "--------", "Requirements:", "Level: 1", "--------", "Item Level: 43", "--------",
    "+49 to maximum Life", "+8% to Fire Resistance",
  ].join("\r\n");
  const boots = [
    "Item Class: Boots", "Rarity: Rare", "Test Trail", "Rawhide Boots", "--------",
    "Evasion Rating: 14", "--------", "Requirements:", "Level: 1", "--------", "Item Level: 44", "--------",
    "+45 to maximum Life", "+29% to Cold Resistance",
  ].join("\r\n");
  const actual = await simulate(original, [{ slot: "Helmet", raw: helmet }, { slot: "Boots", raw: boots }]);
  assert.ok(actual.status === "calculated", JSON.stringify(actual));
  assert.equal(actual.candidate.skill, "Ice Shot");
  assert.equal(actual.candidate.metrics.Life, 706);
  assert.equal(actual.candidate.metrics.FireResist, -42);
  assert.equal(actual.candidate.metrics.ColdResist, -21);
});

test("PoB2 ranks connected passive paths without modifying the original tree", async () => {
  const active = original.trees.find(tree => tree.id === original.active.treeId);
  assert.ok(active);
  const allocated = allocations(active);
  const result = await recommendPassives(original, { budget: 3, objective: "defence" });
  assert.ok(result.status === "calculated", JSON.stringify(result));
  assert.ok(result.examined > 0 && result.eligible >= result.examined);
  assert.ok(result.paths.length > 0);

  const graph = indexPassives(JSON.parse(readFileSync("public/game-assets/poe2-tree-1-0.json", "utf8")));
  for (const [index, route] of result.paths.entries()) {
    assert.equal(route.points, route.path.length - 1);
    assert.ok(route.points > 0 && route.points <= 3);
    assert.equal(route.path.at(-1), route.nodeId);
    assert.equal(allocated.get(route.path[0]), 0);
    assert.ok(route.path.slice(1).every(id => !allocated.has(id)));
    for (let step = 1; step < route.path.length; step++) {
      const left = graph.byId.get(route.path[step - 1]);
      const right = graph.byId.get(route.path[step]);
      assert.ok(left && right && (left.out.includes(right.id) || right.out.includes(left.id)));
    }
    assert.ok(route.metric === "TotalEHP" || route.metric === "Life");
    assert.ok(route.changes[route.metric]! > 0);
    assert.ok(Math.abs(route.percent / route.points - route.percentPerPoint) < 1e-9);
    if (index > 0) assert.ok(result.paths[index - 1].percentPerPoint >= route.percentPerPoint);
  }
  assert.deepEqual(allocations(active), allocated);
  const invalid = await recommendPassives(original, { budget: 6 });
  assert.equal(invalid.status, "unavailable");
});

test("an unresolved passive is labelled partial only when the caller permits it",async()=>{
  const xml=readFileSync("tests/pob/ice-shot.xml","utf8").replace('nodes="1140,13828,38143,46990,50459,56651"',
    'nodes="1140,13828,38143,46990,50459,56651,7855"')
    .replace(/(<Spec [^>]*title="Endgame \{B\}"[\s\S]*?<Overrides>)/,
      '$1<VariantOverride nodeId="7855" effectId="UnknownVariant"/>');
  const imported=parsePob(xml);
  const strict=await recommendPassives(imported);
  assert.equal(strict.status,"unavailable");
  assert.match(strict.status==="unavailable"?strict.reason:"",/changed passive nodes/);
  const partial=await recommendPassives(imported,{allowUnresolvedPassives:true});
  assert.ok(partial.status==="calculated",JSON.stringify(partial));
  assert.deepEqual(partial.unresolvedPassives,[7855]);
  assert.match(partial.limitations,/Partial estimate/);
});

test("a socketed jewel with an unmodelled modifier only permits a labelled partial estimate", async () => {
  const xml = readFileSync("tests/pob/ice-shot.xml", "utf-8");
  const jewel = [
    "Rarity: RARE", "Fixture Jewel", "Ruby", "Item Level: 70", "6% increased Elemental Damage",
    "Blind Enemies on Hit while you have a Ruby and a Sapphire socketed in your tree",
  ].join("\n");
  const socketed = xml.replace("</Items>", `<Item id="999">\n${jewel}\n</Item></Items>`)
    .replace('nodes="1140,13828,38143,46990,50459,56651"',
      'nodes="1140,13828,38143,46990,50459,56651,15507,48401,61312,21280,30047,18882,29941,28268,61104,60735"')
    .replace(/(<Spec [^>]*title="Endgame \{B\}"[\s\S]*?)<Sockets\/>/, '$1<Sockets><Socket nodeId="60735" itemId="999"/></Sockets>');
  const build = parsePob(socketed);
  const tree = build.trees.find(tree => tree.id === build.active.treeId);
  assert.deepEqual(tree?.jewels, [{ nodeId: 60735, itemId: "999" }]);
  const strict = await simulate(build, []);
  assert.equal(strict.status, "unavailable");
  assert.match(strict.status === "unavailable" ? strict.reason : "", /every modifier on the selected jewels/);
  const estimate = await recommendPassives(build, { budget: 3, objective: "defence", allowUnmodelledExisting: true });
  assert.ok(estimate.status === "calculated", JSON.stringify(estimate));
  assert.deepEqual(estimate.unmodelledSlots, ["Jewel 60735"]);
  assert.match(estimate.limitations, /Partial estimate/);
  assert.ok(estimate.paths.length > 0);
});
