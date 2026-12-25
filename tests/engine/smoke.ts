import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { parsePob, equippedItems } from "../../src/domain/pob";
import { allocations, indexPassives } from "../../src/domain/pob/passive-data";
import { simulate, engineInfo, recommendPassives } from "../../src/server/worker";

const read = (name: string) => parsePob(readFileSync("tests/pob/" + name + ".xml", "utf-8"));
const original = read("ice-shot");
const desktop = engineInfo().version === "0.28.0";
// The 0.28 runtime models campaign bonuses as explicit reward nodes.
const expectedLife = desktop ? [617,652] : [669,706];
const expectedFire = desktop ? [-43,-52] : [-33,-42];
const expectedCold = desktop ? [-48,-31] : [-38,-21];

test(`PoB2 v${engineInfo().version} recomputes helmet and boots in the same Ice Shot context`, async () => {
  assert.ok(engineInfo().available, "Run scripts/engine/setup.ps1 first.");
  const swaps = equippedItems(read("ice-upgrade")).filter(item => ["Helmet", "Boots"].includes(item.slot));
  assert.equal(swaps.length, 2);
  const actual = await simulate(original, swaps);
  assert.ok(actual.status === "calculated", JSON.stringify(actual));
  assert.equal(actual.baseline.skill, "Ice Shot");
  assert.equal(actual.candidate.skill, "Ice Shot");
  assert.equal("gear" in actual.candidate, false);
  assert.deepEqual([actual.baseline.metrics.Life, actual.candidate.metrics.Life], expectedLife);
  assert.deepEqual([actual.baseline.metrics.FireResist, actual.candidate.metrics.FireResist], expectedFire);
  assert.deepEqual([actual.baseline.metrics.ColdResist, actual.candidate.metrics.ColdResist], expectedCold);
  assert.equal(actual.candidate.metrics.AverageHit, undefined);
  assert.match(actual.limitations, /AverageHit/);

  // A caller changing its result must not corrupt the worker cache.
  actual.candidate.metrics.Life = -1;
  const repeat = await simulate(original, swaps);
  assert.ok(repeat.status === "calculated");
  assert.equal(repeat.candidate.metrics.Life, expectedLife[1]);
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
  assert.equal(actual.candidate.metrics.Life, expectedLife[1]);
  assert.equal(actual.candidate.metrics.FireResist, expectedFire[1]);
  assert.equal(actual.candidate.metrics.ColdResist, expectedCold[1]);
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
    'nodes="1140,13828,38143,46990,50459,56651,999999"')
    .replace(/(<Spec [^>]*title="Endgame \{B\}"[\s\S]*?<Overrides>)/,
      '$1<VariantOverride nodeId="999999" effectId="UnknownVariant"/>');
  const imported=parsePob(xml);
  const strict=await recommendPassives(imported);
  assert.equal(strict.status,"unavailable");
  assert.match(strict.status==="unavailable"?strict.reason:"",/unknown to engine .*#999999/);
  const partial=await recommendPassives(imported,{allowUnresolvedPassives:true});
  assert.ok(partial.status==="calculated",JSON.stringify(partial));
  assert.deepEqual(partial.unresolvedPassives,[999999]);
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

test("PoB2 0.28 resolves Witch starts, selectable travel stats and campaign bonuses without spending free points", {skip: !desktop}, async () => {
  const rewards = [7855,9654,14354,17386,22820,30762,34570,46213,48343,49123,49308,52660,55625,61559,61963,64768];
  const effects = [[7855,47471],[22820,59392],[30762,27836],[52660,51539],[61559,29191],[61963,53541],[64768,37114]];
  const overrides = effects.map(([id,effect]) => `<VariantOverride nodeId="${id}" effectId="${effect}"/>`).join("");
  const witch = readFileSync("tests/pob/ice-shot.xml","utf8")
    .replace('ascendClassName="Deadeye"','ascendClassName="None"').replace('className="Ranger"', 'className="Witch"')
    .replace('ascendClassId="1" ascendancyInternalId="Ranger1" classId="2" classInternalId="2"',
      'ascendClassId="0" ascendancyInternalId="" classId="6" classInternalId="1"')
    .replace('nodes="1140,13828,38143,46990,50459,56651"', `nodes="54447,${rewards.join(",")}"`)
    .replace(/(<Spec [^>]*title="Endgame \{B\}"[\s\S]*?<Overrides>)/, '$1'+overrides);
  const build = parsePob(witch);
  const active = build.trees.find(t=>t.id===build.active.treeId)!;
  const before = JSON.stringify(active);
  const result = await recommendPassives(build, {budget:5,objective:"defence",travelAttribute:"Intelligence"});
  assert.ok(result.status==="calculated",JSON.stringify(result));
  assert.deepEqual(result.unresolvedPassives,[]);
  assert.equal(result.travelAttribute,"Intelligence");
  assert.ok(result.paths.some(route=>route.attributes.length && route.changes.Int > 0));
  assert.ok(result.paths.every(route=>route.path[0]===54447 && route.path.every(id=>!rewards.includes(id))));
  const spell = parsePob(witch.replaceAll("IceShot","Fireball").replaceAll("Ice Shot","Fireball")
    .replace(/<Gem [^>]*SupportGemMartialTempo[^>]*\/>/g,""));
  const damage = await recommendPassives(spell,{budget:5,objective:"damage"});
  assert.ok(damage.status==="calculated",JSON.stringify(damage));
  assert.ok(damage.paths.some(path=>path.path.join(",")==="54447,4739,18845,1755,41965,51184"), JSON.stringify(damage.paths));
  const invalid = await simulate(parsePob(witch.replace('effectId="47471"','effectId="999999"')),[]);
  assert.equal(invalid.status,"unavailable");
  assert.match(invalid.reason,/variant changed .*#7855/);
  assert.equal(JSON.stringify(active),before);
});

test("inactive Bonded and crafting permissions do not mask unsupported combat effects", {skip: !desktop}, async () => {
  const xml = readFileSync("tests/pob/ice-shot.xml","utf8").replaceAll("\r\n","\n")
    .replaceAll("IceShot","Fireball").replaceAll("Ice Shot","Fireball")
    .replace(/<Gem [^>]*SupportGemMartialTempo[^>]*\/>/g,"")
    .replace(/Crude Bow[\s\S]*?Implicits: 0/, [
      "Galvanic Wand","Item Level: 75","Sockets: S","Rune: Hedgewitch Assandra's Rune of Wisdom",
      "Implicits: 2","{enchant}{rune}+1 to Level of all Spell Skills",
      "{enchant}{rune}Bonded: Archon recovery period expires 30% faster",
    ].join("\n"))
    .replace("Quiet Hood\nShabby Hood","Quiet Hood\nShabby Hood\nSockets: S\nRune: Astrid's Creativity")
    .replace("Implicits: 0\n+35 to maximum Life","Implicits: 1\n{enchant}{rune}Can have 1 additional Crafted Modifier\n+35 to maximum Life");
  const clean = await simulate(parsePob(xml),[]);
  assert.ok(clean.status==="calculated",JSON.stringify(clean));
  const unknown = parsePob(xml.replace("+35 to maximum Life","+35 to maximum Life\nNon-Unique Life Flasks apply their Effects constantly"));
  const partial = await simulate(unknown,[],undefined,{allowUnmodelledExisting:true});
  assert.ok(partial.status==="calculated",JSON.stringify(partial));
  assert.deepEqual(partial.unmodelledSlots,["Helmet"]);
});

test("Reverie applies the actual roll once, only to non-unique life flasks, without manual use", {skip: !desktop}, async () => {
  const xml = readFileSync("tests/pob/ice-shot.xml","utf8").replaceAll("\r\n","\n")
    .replace("</Items>", `<Item id="901">
Rarity: UNIQUE
Reverie
Shaman Mantle
Item Level: 80
Quality: 0
Implicits: 0
Cannot use Life Flasks
Non-Unique Life Flasks apply their Effects constantly
Recovery from Life Flasks cannot be Instant
Recovery from your Life Flasks cannot be applied to anything other than you
{range:0}(60-70)% less Life Flask Recovery
</Item><Item id="902">
Rarity: NORMAL
Ultimate Life Flask
Item Level: 80
Quality: 0
Implicits: 0
</Item></Items>`)
    .replaceAll('itemId="0" itemPbURL="" name="Body Armour"', 'itemId="901" name="Body Armour"')
    .replaceAll('itemId="0" itemPbURL="" name="Flask 1"', 'itemId="902" name="Flask 1" active="false"');
  const measure = async (source: string) => {
    const result = await simulate(parsePob(source), []);
    assert.ok(result.status==="calculated",JSON.stringify(result));
    return result.baseline.metrics;
  };
  const normal = await measure(xml);
  const rate = normal.ReverieLifePerSecond;
  assert.ok(Math.abs(rate - 920 / 3 * .4) < .001, JSON.stringify(normal));
  const reduced = await measure(xml.replace("{range:0}", "{range:1}").replace('name="Flask 1" active="false"', 'name="Flask 1" active="true"'));
  assert.ok(Math.abs(reduced.ReverieLifePerSecond - rate * .75)<.001);
  assert.ok(Math.abs(normal.LifeRegenRecovery - reduced.LifeRegenRecovery - rate * .25)<.001);
  const unique = await measure(xml.replace("Rarity: NORMAL\nUltimate Life Flask","Rarity: UNIQUE\nOlroth's Resolve\nUltimate Life Flask"));
  assert.equal(unique.ReverieLifePerSecond,0);
  const swapped = await simulate(parsePob(xml),[{slot:"Body Armour",raw:"Rarity: Rare\nTest Mantle\nShaman Mantle\nItem Level: 80\n+10 to maximum Life"}]);
  assert.ok(swapped.status==="calculated",JSON.stringify(swapped));
  assert.equal(swapped.candidate.metrics.ReverieLifePerSecond,0);
  assert.ok(Math.abs(normal.LifeRegenRecovery-swapped.candidate.metrics.LifeRegenRecovery-rate)<.001);
});
