import assert from "node:assert/strict";
import { test } from "node:test";
import { getRegexEntry } from "@/src/content/regex";
import { ritualCraftSearches } from "@/src/content/ritual-crafting";
import { checkFarm, getCurrentFarmRecipe, getFarmRecipe, type FarmInput } from "@/src/domain/farms";
import { estimateRitualDeferral, readFreedomCost, ritualRevision } from "@/src/domain/farms/ritual";
import { comparableLogs, createSession, sessionDraftSchema, updateRecipe, type Session } from "@/src/domain/farms/session";
import { canonical, matchSearch } from "@/src/domain/regex";

const defer = (roll: number) => `Deferring Favours at Ritual Altars in Map costs ${roll}% reduced Tribute`;
const rare = (...lines: string[]) => ["Item Class: Tablets", "Rarity: Rare", "Ritual Tablet", "10 uses remaining", ...lines].join("\r\n");
const penalty = "Favours at Ritual Altars in Area costs 10% increased Tribute";
const freedom = ["Rarity: Unique", "Freedom of Faith", "Ritual Tablet",
  "Can Reroll Favours at Ritual Altars in your Maps twice as many times", penalty].join("\n");
const omenRoll = "Ritual Favours in Map have 35% increased chance to be Omens";
const rerollCost = "Rerolling Favours at Ritual Altars in Map costs 20% reduced Tribute";
const reroll = rare("Ritual Altars in Map allow rerolling Favours 1 additional time", defer(20));
const omen = rare(omenRoll, defer(20));
const standard: FarmInput = { waystone: "Waystone (Tier 15)", slots: 3, tablets: [reroll, omen, freedom] };
const city: FarmInput = { ...standard, slots: 4, ritualVariant: "city", tablets: [reroll, omen, omen, freedom] };
const check = (input: FarmInput) => checkFarm("ritual", input, ritualRevision);

test("Standard and City recognize the correct roles with legal starter rolls", () => {
  const a = check(standard);
  assert.equal(a.status, "met");
  assert.equal(a.checks.some(row => row.id === "city-engine"), false);
  assert.deepEqual(a.ritual, { deferralRolls: [20, 20], freedomCost: 10, cityEconomy: false });
  assert.deepEqual(check(city).ritual, { deferralRolls: [20, 20, 20], freedomCost: 10, cityEconomy: false });
  assert.equal(check(city).status, "met");
  assert.equal(check({ ...city, slots: 3 }).status, "unmet");
  assert.equal(check({ ...city, slots: undefined }).status, "unknown");
  assert.equal(check({ ...city, tablets: [reroll, omen, "", freedom] }).status, "unknown");
  assert.equal(check({ ...standard, tablets: [reroll, rare(omenRoll), freedom] }).status, "unmet");
  assert.equal(check({ ...standard, tablets: [reroll, omen, freedom, omen] }).status, "met");
});

test("City accepts the alternative only with the two economy suffixes and excludes its deferral roll", () => {
  const alternative = check({ ...city, tablets: [reroll, omen, rare(omenRoll, rerollCost), freedom] });
  assert.equal(alternative.status, "met");
  assert.deepEqual(alternative.ritual, { deferralRolls: [20, 20, 0], freedomCost: 10, cityEconomy: true });
  assert.ok(alternative.warnings.some(warning => warning.includes("two deferral")));
  assert.equal(check({ ...city, tablets: [reroll, omen, rare(rerollCost), freedom] }).status, "unmet");
  assert.equal(check({ ...city, tablets: [reroll, omen, rare(omenRoll, rerollCost, defer(28)), freedom] }).status, "unmet");
  assert.equal(readFreedomCost([penalty, penalty]), undefined);
  assert.equal(readFreedomCost([penalty.replace("10%", "16%")]), undefined);
});

test("deferral projection preserves the exact threshold and both sides of the margin", () => {
  const settings = { slots: 3 as const, deferralRolls: [30, 30], patientDevotion: true, matriarch: false,
    partialTranslations: 0, freedomCost: 10, cartography: false };
  assert.deepEqual(estimateRitualDeferral(settings), { tabletEffect: 100, reduction: 100, margin: 0, freedomImpact: 10 });
  assert.equal(estimateRitualDeferral({ ...settings, deferralRolls: [29, 30] }).margin, -1);
  assert.equal(estimateRitualDeferral({ ...settings, matriarch: true }).margin, 7.5);
  assert.deepEqual(estimateRitualDeferral({ ...settings, slots: 4, deferralRolls: [25, 25, 25], matriarch: true,
    partialTranslations: 40, cartography: true }), { tabletEffect: 135, reduction: 137.75, margin: 37.75, freedomImpact: 13.5 });
  assert.equal(estimateRitualDeferral({ ...settings, patientDevotion: false, deferralRolls: [] }).reduction, -10);
});

test("new filter grouping distinguishes AND from OR against English text", () => {
  const both = canonical(getRegexEntry("ritual-omen-reroll-cost")!);
  assert.equal(matchSearch(both, rare(omenRoll, rerollCost)), true);
  assert.equal(matchSearch(both, rare(omenRoll, defer(20))), false);
  const either = canonical(getRegexEntry("maps-ritual-density-shortlist")!);
  assert.equal(matchSearch(either, "Pack Size: +20%"), true);
  assert.equal(matchSearch(either, "Monster Rarity: +20%"), true);
  assert.equal(matchSearch(either, "Item Rarity: +20%"), false);
});

test("contextual Ritual crafting searches keep exact clipboard syntax and cover legal affix rolls", () => {
  const bulk = ritualCraftSearches.bulk.value;
  const rerollEngine = ritualCraftSearches["ritual-rerolls-deferral"].value;
  const omenEngine = ritualCraftSearches["ritual-omen-deferral"].value;
  assert.equal(bulk, String.raw`"favours \d+ add|deferring favours|be omens"`);
  assert.equal(rerollEngine, String.raw`"favours \d+ add" "deferring favours"`);
  assert.equal(omenEngine, '"be omens" "deferring favours"');
  assert.equal(ritualCraftSearches.freedom.value, '"freedom of faith"');

  const rerolls = (roll: number) => `Ritual Altars in Map allow rerolling Favours ${roll} additional ${roll === 1 ? "time" : "times"}`;
  const omenChance = (roll: number) => `Ritual Favours in Map have ${roll}% increased chance to be Omens`;
  for (const roll of [1, 2, 3]) {
    assert.ok(matchSearch(bulk, rare(rerolls(roll))));
    assert.ok(!matchSearch(rerollEngine, rare(rerolls(roll))));
    for (let cost = 20; cost <= 30; cost++) {
      assert.ok(matchSearch(bulk, rare(defer(cost))));
      assert.ok(matchSearch(bulk, rare(rerolls(roll), defer(cost))));
      assert.ok(matchSearch(rerollEngine, rare(rerolls(roll), defer(cost))));
      assert.ok(!matchSearch(omenEngine, rare(rerolls(roll), defer(cost))));
    }
  }
  for (let roll = 35; roll <= 70; roll++) {
    assert.ok(matchSearch(bulk, rare(omenChance(roll))));
    assert.ok(!matchSearch(omenEngine, rare(omenChance(roll))));
    for (let cost = 20; cost <= 30; cost++) {
      assert.ok(matchSearch(bulk, rare(omenChance(roll), defer(cost))));
      assert.ok(matchSearch(omenEngine, rare(omenChance(roll), defer(cost))));
      assert.ok(!matchSearch(rerollEngine, rare(omenChance(roll), defer(cost))));
    }
  }
  for (const item of [rare(rerolls(3), omenChance(70)), rare(rerollCost, omenChance(55)), rare(defer(28), rerollCost)]) {
    assert.ok(matchSearch(bulk, item));
    assert.ok(!matchSearch(rerollEngine, item));
    assert.ok(!matchSearch(omenEngine, item));
  }
  assert.ok(!matchSearch(bulk, rare(rerollCost, "Players in Map gain 25% increased Experience")));
  for (let cost = 10; cost <= 15; cost++) {
    assert.ok(matchSearch(ritualCraftSearches.freedom.value, freedom.replace("10%", `${cost}%`)));
  }
  assert.ok(!matchSearch(ritualCraftSearches.freedom.value, reroll));
});

test("explicit recipe upgrades preserve old drafts, while variant cohorts stay separate", () => {
  const previous = getFarmRecipe("ritual")!;
  const current = getCurrentFarmRecipe("ritual")!;
  assert.equal(current.version, ritualRevision);
  const draft = { ...createSession(previous), input: standard };
  assert.equal(sessionDraftSchema.parse(draft).recipe.version, previous.version);
  assert.deepEqual(updateRecipe(draft, current).input, standard);
  const run = { ...createSession(current), input: city, log: { league: "Example", unit: "Divine", maps: 0 } } as Session;
  assert.equal(comparableLogs(run, [{ ...run, id: "other", input: standard }], "self").length, 0);
  assert.equal(comparableLogs(run, [{ ...run, id: "other" }], "self").length, 1);
});
