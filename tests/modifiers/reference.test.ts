import test from "node:test";
import assert from "node:assert/strict";
import { modifierReference } from "@/src/domain/modifiers";

test("ilvl 44 limits natural life, resistance and movement rolls without renumbering tiers", () => {
  const boots = modifierReference("Rawhide Boots", 44);
  const helmet = modifierReference("Shabby Hood", 44);
  assert.ok(boots.length > 0 && boots.every(row => row.level <= 44));
  assert.equal(boots.find(row => row.id === "IncreasedLife6")?.tier, "T4");
  assert.equal(helmet.find(row => row.id === "IncreasedLife6")?.tier, "T5");
  assert.equal(boots.find(row => row.id === "IncreasedLife6")?.range, "+(80-99) to maximum Life");
  assert.equal(boots.find(row => row.id === "ChaosResist3")?.level, 44);
  assert.equal(boots.find(row => row.id === "MovementVelocity3")?.range, "20% increased Movement Speed");
  assert.ok(!boots.some(row => row.id === "MovementVelocity4" || row.id === "IncreasedLife7"));
  assert.ok(!helmet.some(row => row.range.includes("Movement Speed")));
  assert.ok(!modifierReference("Shabby Hood", 43).some(row => row.id === "ChaosResist3"));
  assert.ok(modifierReference("rawhide boots", 46).some(row => row.id === "MovementVelocity4"));
});

test("no projection for missing ilvl, mismatched names, unavailable bases or Runeforged variants", () => {
  for (const base of ["Boots", "Unknown", "Runeforged Rawhide Boots", "Dragonscale Boots", null]) {
    assert.deepEqual(modifierReference(base, 44), []);
  }
  for (const level of [null, 0, -1, Infinity, 4.4]) assert.deepEqual(modifierReference("Shabby Hood", level), []);
  assert.equal(modifierReference("Rawhide Boots", 82).length, 45);
  assert.equal(modifierReference("Shabby Hood", 82).length, 40);
});
