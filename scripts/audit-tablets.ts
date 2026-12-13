import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { TABLET_DATA } from "../src/config/game";
import { tabletSections } from "../src/content/regex";
import { targets } from "../src/content/tablet-evidence";
import { canonical, matchSearch } from "../src/domain/regex";

const raw = readFileSync(process.argv[2] ?? ".local/farms/mods.min.json");
assert.equal(createHash("sha256").update(raw).digest("hex"), TABLET_DATA.sha256,
  "RePoE has changed. Review the diff before accepting a new revision.");
const mods: Record<string, {domain: string; generation_type: string; text: string}> = JSON.parse(raw.toString("utf8"));
function expand(text: string): string[] {
  const range = text.match(/\((\d+)-(\d+)\)/);
  if (!range) return [text];
  const a = Number(range[1]), b = Number(range[2]);
  return Array.from({length: Math.abs(b - a) + 1}, (_, i) =>
    expand(text.replace(range[0], String(Math.min(a,b) + i)))).flat();
}
const examples = Object.entries(mods)
  .filter(([, m]) => m.domain === "tablet" && m.generation_type !== "unique" && m.text)
  .flatMap(([id, mod]) => expand(mod.text.replace(/\[(?:[^\]|]+\|)?([^\]]+)\]/g, "$1"))
    .map(text => ({ id: id.replace(/^Tower/, ""), text })));
// An affix-only test missed "Rarity: Rare" satisfying the Ritual monster roll.
const headers = ["Normal","Magic","Rare","Unique"].flatMap(rarity =>
  ["Ritual","Breach","Irradiated","Abyss","Expedition","Overseer","Temple","Delirium"].map(base =>
    ["Item Class: Tablets","Rarity: "+rarity,base+" Tablet","--------","Item Level: 81","Corrupted"].join("\r\n")));
let checked = 0, combined = 0, retired = 0;
for (const entry of tabletSections.flatMap(s => s.entries)) {
  if (entry.verification === "historical") {
    assert.ok(!examples.some(ex => /2 additional random/i.test(ex.text)));
    retired++;
    continue;
  }
  assert.equal(entry.verification, "dataset", entry.id);
  const positive = entry.patterns.map(({ value, sourceText }) => {
    const ids = targets(value);
    assert.ok(ids.length, entry.id);
    for (const header of headers) assert.equal(matchSearch(value,header),false,entry.id+" matched the header");
    const accepted = examples.filter(({text,id}) => {
      const n = Number(text.split("%")[0]);
      const expected = ids.includes(id) && (entry.id !== "breach-hiveblood-60" || n === 60)
        && (entry.id !== "breach-wombgifts-50" || n >= 50);
      assert.equal(matchSearch(value, text), expected, entry.id + ": " + text);
      return expected;
    });
    for (const id of ids) assert.ok(accepted.some(a => a.id === id), id);
    assert.ok(accepted.some(ex=>ex.text===sourceText),entry.id+" needs a real English roll example");
    checked++;
    return sourceText!;
  });
  if (entry.combinedPattern) {
    assert.equal(matchSearch(canonical(entry), headers[16]+"\r\n"+positive.join("\r\n")), true, entry.id);
    assert.equal(examples.some(ex => matchSearch(canonical(entry), ex.text)), false, entry.id);
    combined++;
  }
}
console.log({revision: TABLET_DATA.revision, variants: examples.length, checked, headers:headers.length, combined, retired});
