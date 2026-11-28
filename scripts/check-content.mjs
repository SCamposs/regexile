import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import ts from "typescript";

const modules = new Map();

function loadContent(id) {
  assert.match(id, /^@\/src\/(content|config)\/[a-z-]+$/);
  if (modules.has(id)) return modules.get(id);

  const source = readFileSync(new URL(`../${id.slice(2)}.ts`, import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  new Function("exports", "require", code)(exports, loadContent);
  modules.set(id, exports);
  return exports;
}

const { regexSections } = loadContent("@/src/content/regex");
const { farmGuides } = loadContent("@/src/content/farms");
const { gameAssets, mechanicIcons } = loadContent("@/src/content/game-assets");
const ids = new Set();

function compileSearch(search) {
  const clauses = [...search.matchAll(/"([^"]+)"/g)];
  assert.equal(clauses.map(([quoted]) => quoted).join(" "), search, "Expected space-separated quoted clauses");
  return clauses.map(([, term]) => {
    const excluded = term.startsWith("!");
    return { excluded, expression: new RegExp(excluded ? term.slice(1) : term, "im") };
  });
}

for (const section of regexSections) {
  for (const entry of section.entries) {
    assert.ok(!ids.has(entry.id), `Duplicate regex ID: ${entry.id}`);
    ids.add(entry.id);
    const patterns = entry.patterns.map(({ value }) => value);
    if (entry.combinedPattern) patterns.push(entry.combinedPattern);
    for (const pattern of patterns) {
      assert.ok(pattern.length <= 50, `${entry.id} exceeds 50 characters: ${pattern}`);
      assert.doesNotThrow(() => compileSearch(pattern), `${entry.id}: invalid search ${pattern}`);
    }
  }
}

for (const guide of farmGuides) {
  for (const section of guide.sections) {
    if (section.type !== "regex") continue;
    for (const group of section.groups) {
      for (const id of group.entryIds) assert.ok(ids.has(id), `${guide.slug}: missing regex ${id}`);
    }
  }
}

for (const { src } of [...Object.values(gameAssets), ...Object.values(mechanicIcons)]) {
  assert.ok(existsSync(new URL(`../public${src}`, import.meta.url)), `Missing game asset: ${src}`);
}

const waystoneCases = [
  { id: "maps-ritual-pack-size-monster-rarity-25", stat: "Pack Size", minimum: 25, minimumTier: 1 },
  { id: "maps-abyss-rares-item-monster-rarity-40", stat: "Item Rarity", minimum: 40, minimumTier: 15 },
];

for (const { id, stat, minimum, minimumTier } of waystoneCases) {
  const entry = regexSections.flatMap(({ entries }) => entries).find((entry) => entry.id === id);
  assert.ok(entry?.combinedPattern, `Missing combined pattern: ${id}`);
  const terms = compileSearch(entry.combinedPattern);
  assert.ok(terms.length, `No clauses found: ${id}`);

  const rolls = [null, 0, 9, minimum - 1, minimum, minimum + 1, 125];
  for (const tier of [14, 15, 16]) {
    for (const first of rolls) {
      for (const second of rolls) {
        const item = [
          `Waystone (Tier ${tier})`,
          first === null ? "" : `${stat}: +${first}%`,
          second === null ? "" : `Monster Rarity: +${second}%`,
        ].join("\n");
        const matches = terms.every(({ excluded, expression }) => expression.test(item) !== excluded);
        assert.equal(matches, tier >= minimumTier && first >= minimum && second >= minimum, `${id}: ${item}`);
      }
    }
  }
}

console.log(`Checked ${ids.size} regex entries and ${farmGuides.length} farm guides.`);
