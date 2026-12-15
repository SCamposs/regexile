import assert from "node:assert/strict";
import { test } from "node:test";
import { getRegexEntry } from "@/src/content/regex";
import {
  checkFarm, compareRecipes, farmInputSchema, farmRecipes, getFarmRecipe, type FarmInput,
} from "@/src/domain/farms";
import { comparableLogs, createSession, repeatSetup, sessionDraftSchema, updateRecipe } from "@/src/domain/farms/session";
import affixes from "@/src/domain/farms/tablet-affixes-1-0-0.json";

// Synthetic combinations of the reviewed RePoE 1.0.0.2.4 English affixes.
// They exercise the parser and do not establish in-client copy formatting.
const waystone = "Rarity: Rare\r\nWaystone (Tier 15)\r\nItem Rarity: +40%\r\nMonster Rarity: +99%";
const extra = "Map has 1 additional random Modifier";
const abyss: FarmInput = {
  waystone, slots: 3,
  tablets: [
    "Abyssal Monsters have 8% increased Effectiveness for each closed Pit, up to 100%",
    "Map has 40% chance to contain four additional Abysses",
    "20% increased chance for Abyssal monsters in Map to have Abyssal Modifiers",
  ].map(mod => ["Rarity: Rare", "Abyss Tablet", "--------", mod, extra].join("\r\n")),
};
const breach = "Breach Tablet\n30% increased Quantity of Hiveblood found in Map\n60% increased Quantity of Wombgifts found in Map";
const ritual: FarmInput = {
  slots: 3, waystone,
  tablets: [
    "Rarity: Unique\nFreedom of Faith\nRitual Tablet\nCan Reroll Favours at Ritual Altars in your Maps twice as many times",
    "Rarity: Rare\nRitual Tablet\nRitual Altars in Map allow rerolling Favours 1 additional time\nDeferring Favours at Ritual Altars in Map costs 20% reduced Tribute",
    "Rarity: Rare\nRitual Tablet\nRitual Favours in Map have 70% increased chance to be Omens\nRerolling Favours at Ritual Altars in Map costs 26% reduced Tribute",
  ],
};

test("Abyss checks suffixes per Tablet and distributes three different rolls", () => {
  const checked = checkFarm("abyss-rares", { ...abyss, extraRequirements: ["rarity"] });
  assert.equal(checked.status, "met");
  assert.deepEqual(checked.checks.find(c => c.id === "pit")?.items, ["Tablet 1"]);
  assert.deepEqual(checked.checks.find(c => c.id === "random")?.items, ["Tablet 1", "Tablet 2", "Tablet 3"]);
  const shifted = [abyss.tablets[0].replace(extra, ""), ...abyss.tablets.slice(1)];
  const missing = checkFarm("abyss-rares", { ...abyss, tablets: shifted });
  assert.equal(missing.status, "unmet");
  assert.deepEqual(missing.checks.find(c => c.id === "random")?.items, ["Tablet 2", "Tablet 3"]);
  const legacy = checkFarm("abyss-rares", { ...abyss, tablets: abyss.tablets.map(t => t.replace(extra, "Map has 2 additional random Modifiers")) });
  assert.equal(legacy.status, "unknown");
  assert.match(legacy.warnings.join(" "), /old \+2/);
});

test("capacity, exhausted uses, unidentified input and conflicting slot assignments", () => {
  assert.equal(checkFarm("abyss-rares", { ...abyss, slots: 2 }).status, "unmet");
  assert.equal(checkFarm("abyss-rares", { ...abyss, slots: undefined }).status, "unknown");
  assert.equal(checkFarm("abyss-rares", { ...abyss, slots: 4 }).status, "unmet");
  assert.equal(checkFarm("abyss-rares", { ...abyss, waystone: "" }).status, "unknown");
  assert.equal(checkFarm("abyss-rares", { ...abyss, tablets: ["Abyss Tablet\nUnidentified", ...abyss.tablets.slice(1)] }).status, "unknown");
  const empty = { ...abyss, tablets: [abyss.tablets[0] + "\n0 uses remaining", ...abyss.tablets.slice(1)] };
  assert.equal(checkFarm("abyss-rares", empty).status, "unmet");
  const wrong = { ...abyss, tablets: [abyss.tablets[0].replace("Abyss Tablet", "Ritual Tablet"), ...abyss.tablets.slice(1)] };
  assert.match(checkFarm("abyss-rares", wrong).conflicts.join(), /different Tablet/);
});

test("Ritual unique slot cannot also cover rare suffixes, and a reduction cannot establish free deferral", () => {
  const complete = checkFarm("ritual", ritual);
  assert.equal(complete.status, "met");
  assert.match(complete.warnings.join(), /cannot establish free/);
  const duplicate = [ritual.tablets[0], ritual.tablets[0], ritual.tablets[2]];
  assert.equal(checkFarm("ritual", { ...ritual, tablets: duplicate }).status, "unmet");
  const impossible = [ritual.tablets[0] + "\nDeferring Favours at Ritual Altars in Map costs 30% reduced Tribute", ...ritual.tablets.slice(1)];
  assert.match(checkFarm("ritual", { ...ritual, tablets: impossible }).conflicts.join(), /unique Tablet/);
  const low = { ...ritual, extraRequirements: ["density"], waystone: waystone + "\nPack Size: +24%" };
  assert.equal(checkFarm("ritual", low).status, "unmet");
  assert.equal(checkFarm("ritual", { ...low, waystone: waystone + "\nPack Size: +25%" }).status, "met");
  assert.equal(checkFarm("ritual", { ...low, waystone }).status, "unknown");
});

test("Breach accepts low rolls but rejects the higher-level modifier and invalid ranges", () => {
  const base = { waystone, slots: 3, tablets: [breach, breach, breach] };
  assert.equal(checkFarm("catalyst", base).status, "met");
  const wrong = breach.replace("60% increased Quantity of Wombgifts found in Map", "Wombgifts have 20% chance to drop one Level higher in Map");
  assert.equal(checkFarm("catalyst", { ...base, tablets: [breach, wrong, breach] }).status, "unmet");
  assert.equal(checkFarm("catalyst", { ...base, tablets: [breach, breach.replace("30%", "300%"), breach] }).status, "unknown");
  assert.equal(checkFarm("catalyst", { ...base, waystone: "Waystone (Tier 14)\nItem Level: 15" }).status, "unmet");
});

test("Cleansed route accepts a regular setup, Wildwood is an explicit choice", () => {
  const base = { waystone, slots: 3, tablets: Array(3).fill("Expedition Tablet\n" + extra) };
  assert.equal(checkFarm("fractured-orb", base).status, "met");
  assert.equal(checkFarm("fractured-orb", { ...base, extraRequirements: ["wildwood"] }).status, "unmet");
  assert.equal(checkFarm("fractured-orb", { ...base, tablets: Array(3).fill("Ritual Tablet\n" + extra), extraRequirements: ["wildwood"] }).status, "met");
  assert.equal(checkFarm("fractured-orb", { ...base, waystone: waystone + "\nWaystone (Tier 16)" }).status, "unmet");
});

test("non-target lines still consume slots, exclude other rolls and require a compatible base", () => {
  const check = (first: string) => checkFarm("catalyst", { slots: 3, waystone, tablets: [first, breach, breach] });
  const full = "Item Class: Tablets\nRarity: Rare\n" + breach + "\n7 uses remaining\n5% increased Pack Size in Map\nMap contains an additional Essence";
  const report = check(full);
  assert.equal(report.status, "met");
  assert.deepEqual(report.tablets[0], { item: "Tablet 1", base: "breach", prefixes: 2, suffixes: 2, usesRemaining: 7 });
  assert.match(check(full + "\nWombgifts have 10% chance to drop one Level higher in Map").conflicts.join(), /Too many suffixes/);
  assert.match(check(full + "\nMap has 25% increased number of Rare Monsters").conflicts.join(), /Too many prefixes/);
  assert.match(check(full + "\nMap has 70% increased chance to contain Essences").conflicts.join(), /same modifier family/);
  assert.match(check(full + "\nMap contains an additional Abyss").conflicts.join(), /different Tablet/);
  assert.match(check(full.replace("Rare", "Magic")).conflicts.join(), /Too many suffixes/);
  assert.equal(check(full.replace("5%", "8%")).status, "unknown");
  assert.equal(check(full + "\n30% unidentified modifier").status, "unknown");
  assert.equal(check(full.replace("7 uses", "0 uses")).status, "unmet");
});

test("the entire pinned regular pool recognizes literal text and each endpoint", () => {
  assert.equal(affixes.length, 86);
  for (const row of affixes) {
    for (const value of new Set([row.min, row.max])) {
      const first = (row.base ?? "breach") + " Tablet\n" + row.line.replace("#", String(value));
      const report = checkFarm("fractured-orb", { slots: 3, waystone, tablets: [first] });
      const t = report.tablets[0];
      assert.equal(t.prefixes + t.suffixes, 1, row.id);
      assert.equal(t.prefixes, Number(row.type === "prefix"), row.id);
      assert.deepEqual(report.conflicts, [], row.id);
    }
  }
});

test("unrelated item classes, mixed pastes, old fourth slots and incomplete titles", () => {
  const full = { slots: 3, waystone, tablets: [breach, breach, breach] };
  for (const bad of [
    "Item Class: Boots\n" + waystone, waystone + "\nWaystone Tier: 13",
    "Breach Tablet\nWaystone Tier: 15", "Waystone Tier: 15\nWaystone Tier: 15",
  ]) {
    const report = checkFarm("catalyst", { ...full, waystone: bad });
    assert.equal(report.status, "unmet");
    assert.ok(report.conflicts.length > 0);
  }
  assert.equal(checkFarm("catalyst", { ...full, waystone: "Item Class: Waystones\n" + waystone + "\nWaystone Tier: 15" }).status, "met");
  for (const bad of ["Item Class: Helmets\n" + breach, breach + "\nWaystone Tier: 15"]) {
    assert.equal(checkFarm("catalyst", { ...full, tablets: [bad, breach, breach] }).status, "unmet");
  }
  assert.equal(checkFarm("catalyst", { ...full, tablets: ["", ...full.tablets] }).status, "unmet");
  const title = "Rarity: Rare\nTest Vessel\nBreach Tablet\n--------\nItem Level: 80\n10 uses remaining";
  assert.equal(checkFarm("catalyst", { ...full, tablets: [title, breach, breach] }).status, "unknown");
});

test("input remains bounded and malformed combinations fail without interpreting data as regex", () => {
  assert.equal(farmInputSchema.safeParse({ ...abyss, waystone: "🟡".repeat(2049) }).success, false);
  assert.equal(farmInputSchema.safeParse({ ...abyss, tablets: Array(5).fill("") }).success, false);
  assert.equal(checkFarm("abyss-rares", { ...abyss, extraRequirements: ["made-up"] }).status, "unmet");
  assert.equal(checkFarm("catalyst", { slots: 3, waystone, tablets: Array(3).fill("Breach Tablet\n(^x+)+") }).status, "unmet");
  for (const recipe of farmRecipes) {
    assert.ok(recipe.sources.some(s => s.name.includes("RePoE")));
    for (const id of recipe.requirements.flatMap(r => r.entryIds)) {
      const entry = getRegexEntry(id);
      assert.ok(entry, id);
      assert.notEqual(entry.verification, "historical", id);
    }
  }
});

test("recipe changes are explicit, preserving accounting, input and unchanged ticks", () => {
  const previous = structuredClone(getFarmRecipe("ritual")!);
  const draft = createSession(previous);
  draft.prepared = previous.preparation.map(step => step.id);
  draft.input = ritual;
  draft.maps = 2;
  draft.log = { league: "Test", unit: "Divine Orb", costs: [], loot: [], maps: 2 };
  const current = structuredClone(previous);
  current.version = "revision-2";
  current.preparation[1].label = "Changed step";
  current.requirements.pop();
  current.execution.push({ id: "new", label: "One more decision" });
  const delta = compareRecipes(previous, current);
  assert.equal(delta.removed.length, 1);
  assert.deepEqual(delta.added, ["One more decision"]);
  assert.match(delta.changed.join(), /Changed step/);
  const updated = updateRecipe(draft, current);
  assert.equal(updated.prepared.length, draft.prepared.length - 1);
  assert.equal(draft.recipe.version, previous.version);
  assert.deepEqual(updated.log, draft.log);
  assert.deepEqual(updated.input, draft.input);
  assert.ok(sessionDraftSchema.safeParse(updated).success);
  assert.equal(sessionDraftSchema.safeParse({ ...draft, maps: 3 }).success, false);
  assert.equal(sessionDraftSchema.safeParse({ ...draft, slug: "catalyst" }).success, false);
  assert.equal(sessionDraftSchema.safeParse({ ...draft, prepared: ["missing"] }).success, false);
  assert.throws(() => updateRecipe(draft, getFarmRecipe("catalyst")!));
});

test("repeat setup resets progress and money, revisions retain only unchanged options, comparisons isolate incompatible records", () => {
  const recipe = structuredClone(getFarmRecipe("ritual")!);
  const draft = createSession(recipe);
  draft.input = { ...ritual, extraRequirements: ["density", "economy"] };
  draft.mode = "run";
  draft.maps = 2;
  draft.context = "Synthetic route";
  draft.completed = [recipe.execution[0].id];
  draft.prepared = [recipe.preparation[0].id];
  draft.log = { maps: 2, league: "Test", unit: "Exalted Orb", costs: [], loot: [] };
  const copy = repeatSetup(draft);
  assert.ok(sessionDraftSchema.safeParse(copy).success);
  assert.equal(copy.context, draft.context);
  assert.deepEqual(copy.input, draft.input);
  assert.notEqual(copy.input.tablets, draft.input.tablets);
  assert.equal(copy.maps, 0);
  assert.equal(copy.mode, "prepare");
  assert.deepEqual([...copy.prepared, ...copy.completed], []);
  assert.equal(copy.log, undefined);
  const revised = structuredClone(recipe);
  revised.version = "new-version";
  revised.requirements.find(row => row.id === "density")!.detail += " Changed.";
  assert.match(compareRecipes(recipe, revised).changed.join(), /new-version/);
  assert.deepEqual(updateRecipe(draft, revised).input.extraRequirements, ["economy"]);
  const log = draft.log;
  const run = { ...draft, id: "other", updatedAt: "2026-12-12T00:00:00Z" };
  const others = comparableLogs(draft, [
    { ...run, id: "self" }, { ...run, recipe: revised }, { ...run, recipe: { ...revised, version: recipe.version } },
    { ...run, log: { ...log, unit: "Chaos Orb" } }, { ...run, log: { ...log, league: "Other" } },
    { ...run, input: { ...ritual, extraRequirements: ["density"] } },
    { ...run, input: { ...ritual, extraRequirements: ["economy", "density"] } },
  ], "self");
  assert.deepEqual(others, [log]);
});
test("duplicate Waystones return a conflict without crashing the guide or crediting properties", () => {
  for (const [slug,input] of [["ritual",ritual],["abyss-rares",abyss]] as const) {
    for (const header of ["Waystone (Tier 15)", "Rarity: Rare", "Item Class: Waystones\nItem Class: Waystones"]) {
      const result=checkFarm(slug,{...input,waystone:waystone+"\n"+header+"\nPack Size: +30%"});
      assert.equal(result.status,"unmet");
      assert.match(result.conflicts.join(" "),/one Waystone/);
      assert.equal(result.checks.some(check=>check.items.includes("Waystone")),false);
    }
  }
});
