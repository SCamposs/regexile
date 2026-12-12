import assert from "node:assert/strict";
import { test } from "node:test";
import { getRegexEntry } from "@/src/content/regex";
import {
  checkFarm, compareRecipes, farmInputSchema, farmRecipes, getFarmRecipe, type FarmInput,
} from "@/src/domain/farms";
import { createSession, sessionDraftSchema, updateRecipe } from "@/src/domain/farms/session";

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
