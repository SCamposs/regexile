import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import ts from "typescript";

const modules = new Map();

function loadContent(id) {
  assert.match(id, /^@\/src\/(?:(?:content|config)\/[a-z-]+|content\/farms-(?:055|100)\.json|domain\/(?:regex\/waystone|farms\/ritual|mechanic-tree))$/);
  if (id.endsWith(".json")) return JSON.parse(readFileSync(new URL(`../${id.slice(2)}`, import.meta.url), "utf8"));
  if (modules.has(id)) return modules.get(id);

  const source = readFileSync(new URL(`../${id.slice(2)}.ts`, import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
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
const { archivedFarms, getArchiveFilter } = loadContent("@/src/content/farm-archive");
const { gameAssets, mechanicIcons } = loadContent("@/src/content/game-assets");
const ids = new Set();
const retired = new Set();
const routes = new Set(["/maps","/builds","/farms","/farms/archive",
  ...archivedFarms.flatMap(({guide,path})=>[guide.path,path]), ...farmGuides.map(g=>g.path),...regexSections.map(s=>s.path)]);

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

function checkGuide(guide, getFilter) {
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
        const entry = getFilter(id);
        assert.ok(entry?.patterns.length, `${guide.slug}: missing archived or active regex ${id}`);
        for (const pattern of [...entry.patterns.map(part=>part.value), entry.combinedPattern].filter(Boolean)) {
          assert.doesNotThrow(() => compileSearch(pattern), `${guide.slug}: invalid regex ${id}`);
        }
      }
    }
  }
}
const entriesById = new Map(regexSections.flatMap(section => section.entries).map(entry => [entry.id, entry]));
for (const guide of farmGuides) {
  assert.equal(guide.path, "/farms/current/" + guide.slug);
  checkGuide(guide, id => retired.has(id) ? undefined : entriesById.get(id));
}
const archivePaths = new Set();
for (const { guide, path, revision } of archivedFarms) {
  assert.ok(!archivePaths.has(path), "Duplicate archived URL " + path);
  archivePaths.add(path);
  assert.equal(path, `/farms/archive/${revision.key}/${guide.slug}`);
  assert.equal(guide.gameVersion, revision.key);
  checkGuide(guide, id => getArchiveFilter(revision.key, id));
}
for (const snapshot of ["055","100"].map(version => loadContent(`@/src/content/farms-${version}.json`))) {
  for (const [src, digest] of Object.entries(snapshot.assets)) {
    const bytes = readFileSync(new URL(`../public${src}`, import.meta.url));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), digest, "Archived artwork changed: " + src);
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

console.log(`Checked ${ids.size} regex entries, ${farmGuides.length} current farms and ${archivedFarms.length} archived revisions.`);
