import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import {
  diffBuilds, equippedItems, exportBuild, exportPob, exportPobCode,
  parsePob, plannerSchema, POB_INPUT_BYTES, POB_XML_BYTES, selectContext,
} from "../../src/domain/pob";

function fixture(name: string) {
  return readFileSync(new URL(`./${name}.xml`, import.meta.url), "utf8");
}

const multiple = fixture("multiple-sets");
const empty = { equipment: [], skills: [], tree: [], configuration: [] };
const context = {
  itemSetId: "8", skillSetId: "4", treeId: "2", configSetId: "3",
  loadoutId: "B", weaponSet: 3, mainSkillId: "1",
};

test("native PoB2 v0.25.0 SaveDB exports from the real headless engine", () => {
  const initial = parsePob(fixture("headless-v0.25.0"));
  assert.equal(initial.game, "poe2");
  assert.equal(initial.targetVersion, "0_1");
  assert.equal(initial.active.mainSkillId, null);
  assert.deepEqual(initial.trees[0].nodes, [50459]);
  const before = parsePob(fixture("ice-shot"));
  const after = parsePob(fixture("ice-upgrade"));
  assert.deepEqual(before.active, { ...context, weaponSet: 1 });
  assert.deepEqual(after.active, before.active);
  assert.equal(before.skillSets.find(set => set.id === "4")?.groups[0].gems[0].name, "Ice Shot");
  assert.equal(before.importedStats.find(s => s.stat === "Life")?.value, "669");
  assert.equal(after.importedStats.find(s => s.stat === "Life")?.value, "706");
  assert.deepEqual(diffBuilds(before, after), { ...empty, equipment: ["Changed · Boots", "Changed · Helmet"] });
  const plan = plannerSchema.parse(JSON.parse(exportBuild(before, "Smoke").content));
  assert.equal(plan.skills.length, 1);
});

test("linked sets use explicit tokens and active IDs, including the third weapon", () => {
  const build = parsePob(multiple);
  assert.deepEqual(build.active, context);
  assert.equal(build.level, 44);
  assert.equal(build.className, "Ranger");
  assert.equal(build.ascendancy, "Deadeye");
  assert.deepEqual(build.trees[1].weapons, { 1: [13828], 2: [56651], 3: [38143] });
  const main = build.skillSets[1].groups[0];
  assert.deepEqual(main.weaponSets, [3]);
  assert.deepEqual(main.gems.map(g => [g.name, g.level, g.quality]), [["Ice Shot", 9, 7], ["Rapid Attacks I", 1, 0]]);
  assert.equal(build.configSets[0].inputs[1].boolean, "true");
  assert.deepEqual(equippedItems(build).map(i => i.itemId), ["2", "3", "5"]);
  const other = selectContext(build, { loadoutId: "A" });
  assert.deepEqual(other.active, {
    itemSetId: "2", treeId: "1", skillSetId: "9", configSetId: "10",
    loadoutId: "A", mainSkillId: null, weaponSet: 1,
  });
  assert.equal(other.ascendancy, null);
  assert.deepEqual(equippedItems(other).map(i => i.itemId), ["6", "1"]);
  assert.equal(other.importedStats.length, 0);
  assert.equal(build.importedStats.length, 1);
  assert.deepEqual(build.active, context);
  assert.throws(() => selectContext(build, { loadoutId: "A", treeId: "2" }), /Conflicting/);
  assert.throws(() => selectContext(build, { itemSetId: "404" }), /Unknown set/);
  assert.throws(() => selectContext(build, { mainSkillId: "9" }), /main skill/);
  assert.deepEqual(equippedItems(selectContext(build, { weaponSet: 2 })).map(i => i.itemId), ["2", "3", "4"]);
});

test("ambiguous active IDs, labels alone and explicit loadout extensions", () => {
  const xml = multiple.replace(/activeSkillSet="4"|activeSpec="2"| \{[AB]\}/g, "").replace(/title="[^"]*"/g, 'title="Same"');
  const build = parsePob(xml);
  assert.equal(build.active.treeId, null);
  assert.equal(build.active.skillSetId, null);
  assert.equal(build.active.mainSkillId, null);
  assert.equal(build.loadouts.length, 0);
  assert.ok(build.warnings.some(w => w.includes("Choose")));
  const explicit = parsePob(xml.replace("</PathOfBuilding2>", `<Loadouts activeLoadout="beta">
    <Loadout id="beta" name="Selected" itemSetId="8" skillSetId="4" specId="2" configSetId="3"/>
  </Loadouts></PathOfBuilding2>`));
  assert.deepEqual(explicit.active, { ...context, loadoutId: "beta" });
  assert.throws(() => parsePob(xml.replace('<ItemSet id="2"', '<ItemSet id="8"')), /Duplicate/);
});

test("opaque fields, variants, jewels, custom config and escaped text survive XML and share code", () => {
  const xml = multiple
    .replace('<Item id="2">', '<Item id="2" variant="3" variantAlt="1">')
    .replace("Fire Resistance</Item>", 'Fire Resistance<ModRange id="1" range="0.5"/></Item>')
    .replace("<WeaponSet1", '<Sockets><Socket nodeId="344" itemId="6"/></Sockets><WeaponSet1')
    .replace("<Input ", '<CustomModifierBlock title="Target" enabled="true">+4 to Life</CustomModifierBlock><Input ')
    .replace("<Notes>", '<Future flag="a&amp;b">one &lt; two</Future><Notes>');
  const build = parsePob(xml);
  const next = selectContext(build, { weaponSet: 2 });
  const code = exportPobCode(next);
  assert.match(code, /^[\w-]+={0,2}$/);
  const restored = parsePob(code);
  assert.equal(restored.source, "code");
  assert.equal(restored.original, code);
  assert.equal(restored.active.weaponSet, 2);
  assert.equal(restored.items[1].attributes.variant, "3");
  assert.equal(restored.items[1].modRanges[0].range, "0.5");
  assert.deepEqual(restored.trees[1].jewels, [{ nodeId: 344, itemId: "6" }]);
  assert.equal(restored.configSets[0].customModifiers[0].text, "+4 to Life");
  assert.match(exportPob(restored), /<Future flag="a&amp;b">one &lt; two<\/Future>/);
  assert.deepEqual(diffBuilds(restored, next), empty);
});

test("selected slots get fresh IDs, only the active set changes, and cached stats cannot survive swaps", () => {
  const build = parsePob(multiple.replace('name="Helmet" itemId="6"', 'name="Helmet" itemId="2"'));
  const raw = "Rarity: Rare\nShade & Sun\nShabby Hood\n+10 to maximum Life";
  const swaps = [{ slot: "Helmet", raw }, { slot: "Boots", raw: "Rarity: Normal\nRawhide Boots" }];
  const resumed = parsePob(exportPob(build, swaps));
  assert.equal(resumed.importedStats.length, 0);
  assert.deepEqual(resumed.active, context);
  assert.equal(equippedItems(resumed)[0].raw, raw);
  assert.equal(equippedItems(selectContext(resumed, { loadoutId: "A" }))[0].itemId, "2");
  assert.equal(equippedItems(build)[0].itemId, "2");
  assert.throws(() => exportPob(build, [swaps[0], swaps[0]]), /distinct/);
  assert.throws(() => exportPob(build, [{ slot: "Unknown", raw }]), /distinct/);
  assert.throws(() => exportPob(selectContext(build, { loadoutId: "A" })), /main skill/);
  const changed = selectContext(build, { loadoutId: "A", mainSkillId: "1" });
  assert.deepEqual(parsePob(exportPob(changed)).active, changed.active);
});

test("diff ignores order, UI labels, cached totals and global item IDs", () => {
  const build = parsePob(multiple);
  const original = JSON.stringify(build);
  const shuffled = structuredClone(build);
  shuffled.items.reverse();
  shuffled.itemSets.reverse().forEach(set => set.slots.reverse());
  shuffled.skillSets.reverse().forEach(set => set.groups.forEach(group => group.gems.reverse()));
  shuffled.trees.reverse().forEach(tree => tree.nodes.reverse());
  shuffled.configSets.reverse().forEach(set => set.inputs.reverse());
  shuffled.importedStats = [];
  shuffled.items.find(item => item.id === "2")!.id = "75";
  shuffled.itemSets.find(set => set.id === "8")!.slots.find(slot => slot.itemId === "2")!.itemId = "75";
  assert.deepEqual(diffBuilds(build, shuffled), empty);
  const changed = parsePob(multiple.replace("level=\"9\"", "level=\"10\"")
    .replace('number="42"', 'number="43"').replace(",1140\"", '"'));
  assert.deepEqual(diffBuilds(build, changed), {
    ...empty, skills: ["Changed · Main skill", "Changed · Skill groups"],
    tree: ["Removed · Passive 1140"], configuration: ["Changed · Input enemyLevel"],
  });
  assert.equal(JSON.stringify(build), original);
});

test("official .build v1 contains only supported IDs from the selected context", () => {
  const build = parsePob(multiple);
  const result = exportBuild(build, "Frost");
  const plan = plannerSchema.parse(JSON.parse(result.content));
  assert.equal(plan.ascendancy, "Ranger1");
  assert.equal(plan.skills[0].id, "Metadata/Items/Gem/SkillGemIceShot");
  assert.equal(plan.skills[0].support_skills[0].id, "Metadata/Items/Gems/SupportGemMartialTempo");
  assert.equal(plan.inventory_slots.find(slot => slot.inventory_id === "Weapon3")?.additional_text, "Winter's Call\nShortbow");
  assert.equal(plan.passives.find(p => p.id === "evasion11")?.weapon_set, 1);
  assert.equal(plan.passives.find(p => p.id === "projectiles15")?.weapon_set, 2);
  assert.ok(!plan.passives.some(p => p.id === "dexterity17"));
  assert.ok(result.omitted.some(s => s.includes("Weapon set 3")));
  assert.doesNotMatch(result.content, /IceNova|PlayerStat|Synthetic|weapon_set": 3/);
  assert.ok(!plannerSchema.safeParse({ ...plan, passives: [{ id: "evasion11", weapon_set: 3 }] }).success);
  assert.ok(!plannerSchema.safeParse({ ...plan, passives: [{ id: "Evasion", weapon_set: 1 }] }).success);
  const unsupported = parsePob(multiple.replaceAll('treeVersion="1_0"', 'treeVersion="0_5"')
    .replace("Metadata/Items/Gem/SkillGemIceShot", "Metadata/Items/Gem/SkillGemAscendancyHollowForm"));
  const projected = exportBuild(unsupported, "Partial");
  assert.deepEqual(JSON.parse(projected.content).passives, []);
  assert.deepEqual(JSON.parse(projected.content).skills, []);
  assert.ok(projected.omitted.some(s => s.includes("Meta")));
});

test("malformed imports are bounded, do not fetch URLs or include input in errors", () => {
  const inputs = [
    "", "https://example.invalid/secretRequest", "badCode", "<PathOfBuilding><Build/></PathOfBuilding>",
    "<PathOfBuilding2><Build><secretRequest></Build>",
    '<!DOCTYPE foo [<!ENTITY x SYSTEM "file:///secretRequest">]><PathOfBuilding2><Build/></PathOfBuilding2>',
    '<PathOfBuilding2><Build __proto__="secretRequest"/></PathOfBuilding2>',
    '<PathOfBuilding2><Build/><Notes>POESESSID=secretRequest</Notes></PathOfBuilding2>',
    "<PathOfBuilding2><Build/>" + "<a>".repeat(33) + "</a>".repeat(33) + "</PathOfBuilding2>",
    "<PathOfBuilding2><Build/>" + "<a/>".repeat(20_000) + "</PathOfBuilding2>",
    "x".repeat(POB_INPUT_BYTES + 1), deflateSync("z".repeat(POB_XML_BYTES + 1)).toString("base64url"),
  ];
  for (const value of inputs) assert.throws(() => parsePob(value), error =>
    error instanceof Error && !error.message.includes("secretRequest"));
});
