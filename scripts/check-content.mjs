import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import ts from "typescript";

const modules = new Map();

function loadContent(id) {
  assert.match(id, /^@\/src\/(?:(?:content|config)\/[a-z-]+|domain\/regex\/waystone)$/);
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
const { SEARCH_LIMIT, TABLET_DATA } = loadContent("@/src/config/game");
const { targets } = loadContent("@/src/content/tablet-evidence");
const { farmGuides } = loadContent("@/src/content/farms");
const { gameAssets, mechanicIcons } = loadContent("@/src/content/game-assets");
const ids = new Set();
const retired = new Set();
const routes = new Set(["/maps","/builds",...farmGuides.map(g=>g.path),...regexSections.map(s=>s.path)]);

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
    if (entry.verification === "historical") retired.add(entry.id);
    if (entry.verification === "dataset") {
      assert.equal(entry.validatedAgainst, TABLET_DATA.patch, entry.id + " must cite its dataset patch");
      assert.ok(patterns.length && patterns.every(p=>targets(p).length), entry.id + " has no evidence");
    } else {
      assert.equal(entry.validatedAgainst, null, entry.id + " has no validated patch");
    }
    if (entry.verification !== "historical") {
      for (const {value,sourceText} of entry.patterns) {
        assert.ok(sourceText, entry.id + " needs a visible English example");
        assert.ok(compileSearch(value).every(({excluded,expression})=>expression.test(sourceText)!==excluded),
          entry.id + " rejects its own example");
      }
    }
    if (entry.requireAllPatterns) {
      assert.equal(entry.combinedPattern, patterns.join(" "), entry.id + " omits or changes a required clause");
    }
    if (entry.combinedPattern) patterns.push(entry.combinedPattern);
    for (const pattern of patterns) {
      assert.ok(pattern.length <= SEARCH_LIMIT, `${entry.id} exceeds ${SEARCH_LIMIT} characters: ${pattern}`);
      assert.doesNotThrow(() => compileSearch(pattern), `${entry.id}: invalid search ${pattern}`);
    }
  }
}

for (const guide of farmGuides) {
  assert.equal(guide.path, "/farms/"+guide.slug);
  assert.ok(guide.sources.length > 0, guide.slug + " needs references");
  for (const source of guide.sources) assert.equal(new URL(source.url).protocol, "https:");
  for (const section of guide.sections) {
    if (section.type === "links") {
      for (const link of section.links) {
        if (link.external === false) assert.ok(routes.has(link.url), "Unknown internal route " + link.url);
        else assert.equal(new URL(link.url).protocol, "https:");
      }
    }
    if (section.type !== "regex") continue;
    for (const group of section.groups) {
      for (const id of group.entryIds) {
        assert.ok(ids.has(id), `${guide.slug}: missing regex ${id}`);
        assert.ok(!retired.has(id), `${guide.slug}: active guide references retired regex ${id}`);
      }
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
