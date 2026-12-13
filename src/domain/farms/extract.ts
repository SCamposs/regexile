// Offline only. Compare the projection with the reviewed RePoE files by
// default. Regenerate it explicitly with --write after reviewing any drift.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { TABLET_DATA } from "@/src/config/game";

function snapshot<T>(name: string, hash: string): Record<string, T> {
  const bytes = readFileSync(".local/farms/" + name + ".min.json");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), hash, name + " changed");
  return JSON.parse(bytes.toString("utf8"));
}

type Base = { name: string; item_class: string; release_state: string; tags: string[] };
type Mod = {
  domain: string; generation_type: string; groups: string[]; text: string;
  required_level: number; generation_weights: unknown[];
  spawn_weights: { tag: string; weight: number }[];
};
const bases = Object.values(snapshot<Base>("base_items", "cf6aed517c5380a1db83e53ca60b4f90dccfcfbffa70f2017b65788e7ce6617c"))
  .filter(b => b.item_class === "TowerAugmentation" && b.release_state === "released");
assert.equal(bases.length, 8);
const rows = [];
for (const [id, m] of Object.entries(snapshot<Mod>("mods", TABLET_DATA.sha256))) {
  if (m.domain !== "tablet" || !["prefix", "suffix"].includes(m.generation_type) ||
      !m.spawn_weights.some(w => w.weight > 0)) continue;
  assert.equal(m.groups.length, 1);
  assert.equal(m.required_level, 1);
  assert.equal(m.generation_weights.length, 0);
  const eligible = bases.filter(b => (m.spawn_weights.find(w => b.tags.includes(w.tag))?.weight ?? 0) > 0);
  assert.ok(eligible.length === 1 || eligible.length === bases.length, id);
  const text = m.text.replace(/\[(?:[^\]|]+\|)?([^\]]+)\]/g, "$1").toLowerCase();
  // Only the first number varies. The 100% Pit cap is literal.
  const value = /\((\d+)-(\d+)\)|\d+/;
  const num = value.exec(text);
  const a = Number(num?.[1] ?? num?.[0]);
  const b = Number(num?.[2] ?? num?.[0]);
  const line = text.replace(value, "#");
  assert.doesNotMatch(line.replace("100%", ""), /[\[\]()\d]/);
  rows.push({
    id: id.replace(/^Tower/, ""), type: m.generation_type, family: m.groups[0],
    base: eligible.length === 1 ? eligible[0].name.split(" ")[0].toLowerCase() : null,
    line, min: num ? Math.min(a, b) : null, max: num ? Math.max(a, b) : null,
  });
}
assert.equal(rows.length, 86);
assert.equal(new Set(rows.map(r => r.line)).size, rows.length);
const target = "src/domain/farms/tablet-affixes.json";
const json = "[\n" + rows.map(r => "  " + JSON.stringify(r)).join(",\n") + "\n]\n";
if (process.argv.includes("--write")) writeFileSync(target, json);
assert.equal(readFileSync(target, "utf8").replaceAll("\r\n", "\n"), json);
console.log({ revision: TABLET_DATA.revision, bases: bases.length, affixes: rows.length });
