import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Offline editorial tool. A different source digest requires a new audit.
const [source = ".local/farms", pages, flags] = process.argv.slice(2);
const destination = new URL("./reference.json", import.meta.url);

function load(name, expected) {
  const raw = readFileSync(join(source, name));
  assert.equal(createHash("sha256").update(raw).digest("hex"), expected, "RePoE revision changed");
  return JSON.parse(raw.toString("utf8"));
}

const bases = load("base_items.min.json", "cf6aed517c5380a1db83e53ca60b4f90dccfcfbffa70f2017b65788e7ce6617c");
const mods = load("mods.min.json", "d24f35a83cf0fdfddec2defc4155e8a51e3696acac8c4752b9e237ceb5e3338f");
const families = [
  "base_maximum_life", "base_movement_velocity_+%", "base_fire_damage_resistance_%",
  "base_cold_damage_resistance_%", "base_lightning_damage_resistance_%", "base_chaos_damage_resistance_%",
];
const affixes = Object.entries(mods).filter(([, m]) =>
  m.domain === "item" && ["prefix", "suffix"].includes(m.generation_type) &&
  m.stats.length === 1 && families.includes(m.stats[0].id));

function series(base) {
  const result = [];
  for (const stat of families) {
    const family = affixes.filter(([, m]) =>
      m.stats[0].id === stat && m.spawn_weights.find(w => base.tags.includes(w.tag))?.weight > 0
    ).sort(([, a], [, b]) => b.required_level - a.required_level);
    // Rank the complete family before applying the player's ilvl (PoB2 convention).
    assert.equal(new Set(family.map(([, mod]) => mod.required_level)).size, family.length);
    assert.ok(new Set(family.map(([, mod]) => mod.type)).size <= 1);
    family.forEach(([id, mod], index) => {
      assert.equal(mod.generation_weights.length, 0);
      const range = mod.text.replace(/\[(?:[^\]|]+\|)?([^\]]+)\]/g, "$1");
      result.push({
        id, affix: mod.name, level: mod.required_level, tier: "T" + (index + 1),
        range, method: "Natural " + mod.generation_type,
      });
    });
  }
  return result;
}

function verifyPage(slot, expected) {
  const page = slot === "Boots" ? "Boots_dex" : "Helmets_dex";
  const html = readFileSync(join(pages, page + ".html"), "utf8");
  const names = new Set(expected.map(row => row.affix));
  const rows = [];
  // Read the embedded records on public pages as data. Never evaluate page scripts.
  for (const match of html.matchAll(/\{"Name":.*?(?=\},\{"Name":|\}\])/g)) {
    if (!match[0].includes('"ModGenerationTypeID"')) continue;
    const row = JSON.parse(match[0] + "}");
    if (names.has(row.Name)) rows.push(row);
  }
  for (const mod of expected) {
    const row = rows.find(m => m.Name === mod.affix && Number(m.Level) === mod.level && Number(m.DropChance) > 0);
    assert.ok(row, mod.id + " missing in " + page);
    assert.equal(row.str.replace(/<[^>]*>/g, "").replaceAll("—", "-"), mod.range, mod.id);
  }
}

const result = {};
for (const slot of ["Helmet", "Boots"]) {
  const selected = Object.values(bases).filter(base =>
    base.domain === "item" && base.item_class === slot && base.release_state === "released" &&
    !base.tags.includes("runeforged"));
  const rows = series(selected[0]);
  assert.equal(rows.length, slot === "Helmet" ? 40 : 45);
  const levels = {};
  for (const base of selected) {
    assert.deepEqual(series(base), rows, "Split differing spawn families by base");
    levels[base.name] = Math.min(levels[base.name] ?? Infinity, base.drop_level);
  }
  if (pages) verifyPage(slot, rows);
  console.log(slot, selected.length, "base IDs,", Object.keys(levels).length, "names,", rows.length, "modifiers");
  result[slot] = { levels, rows };
}
if (flags === "--write" && pages) {
  writeFileSync(destination, JSON.stringify(result, null, 2) + "\n", "utf8");
} else {
  assert.deepEqual(result, JSON.parse(readFileSync(destination, "utf8")));
}
