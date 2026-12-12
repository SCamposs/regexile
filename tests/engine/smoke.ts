import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { parsePob, equippedItems } from "../../src/domain/pob";
import { simulate, engineInfo } from "../../src/server/worker";

const read = (name: string) => parsePob(readFileSync("tests/pob/" + name + ".xml", "utf-8"));
const original = read("ice-shot");

test("PoB2 v0.25.0 recomputes helmet and boots in the same Ice Shot context", async () => {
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
