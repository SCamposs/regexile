import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { InputError, operate } from "../../src/companion/workbench";

const xml = readFileSync("tests/pob/ice-shot.xml", "utf8");
const item = (kind: string, name: string, base: string, ...mods: string[]) => [
  "Item Class: " + kind, "Rarity: Rare", name, base, "--------", "Item Level: 44", "--------", ...mods,
].join("\r\n");
const hat = item("Helmets", "Test Hat", "Shabby Hood", "+49 to maximum Life", "+8% to Fire Resistance");
const boots = item("Boots", "Test Trail", "Rawhide Boots", "+45 to maximum Life", "+29% to Cold Resistance");
const open = (text = xml) => operate({ action: "import", text });
const add = (memory: string, text: string, slot?: string) => operate({ action: "add", memory, text, slot });

test("share code keeps source attribution after a confirmed edit and rejects overlong files", async () => {
  const starting = await open(deflateSync(xml).toString("base64url"));
  const next = await add(starting.memory,hat);
  const updated = await operate({action:"confirm",memory:next.memory});
  assert.match(updated.sheet,/PoB2 \(código\)/);
  await assert.rejects(open(" ".repeat(1048577)+xml),InputError);
});

test("local import exposes the selected character only and rejects malformed or private copies", async () => {
  const starting = await open();
  assert.match(starting.title, /Deadeye.+44/);
  assert.match(starting.setup, /Ice Shot/);
  assert.match(starting.sheet, /Quiet Hood/);
  assert.doesNotMatch(starting.sheet, /Shortbow|Headless smoke test|PathOfBuilding2/);
  assert.deepEqual(starting.hints, []);
  assert.deepEqual(starting.metrics, []);
  assert.deepEqual(starting.deltas, []);
  await assert.rejects(open("https://example.org/character"), InputError);
  await assert.rejects(open(xml.replace("Headless smoke", "POESESSID=fake")), InputError);
  for (const invalid of ["", "unrelated clipboard text", hat + "\n" + boots, hat + "\nUnidentified",
    hat + "\nPOESESSID=fixture", hat + "\napi_key=fake", hat + "\n\u202ereordered", hat + "ç".repeat(4096)]) {
    await assert.rejects(add(starting.memory, invalid), InputError);
  }
  const clean = await add(starting.memory, hat);
  assert.equal(clean.importedAt, starting.importedAt);
  assert.equal(clean.rows.filter(row => row.after).length, 1);
});

test("duplicate or incompatible items do not replace a pending proposal", async () => {
  const starting = await open();
  await assert.rejects(add(starting.memory, hat, "Boots"), InputError);
  await assert.rejects(add(starting.memory, boots, "Weapon 1 Swap"), InputError);
  await assert.rejects(operate({ action: "confirm", memory: starting.memory }), InputError);
  const first = await add(starting.memory, hat, "Helmet");
  await assert.rejects(add(first.memory, "  " + hat.replaceAll("\r\n", "\n") + "\n"), InputError);
  await assert.rejects(add(first.memory, hat.replace("Test Hat", "Other Hat")), InputError);
  const both = await add(first.memory, boots);
  assert.match(both.rows.find(r => r.slot === "Helmet")!.after, /Test Hat/);
  assert.match(both.rows.find(r => r.slot === "Boots")!.after, /Test Trail/);
  assert.equal(both.rows.some(row => row.confirmed), false);
  assert.deepEqual(both.metrics, []);
  const deltas = new Map(both.deltas.map(d => [d.stat, d.delta]));
  assert.equal(deltas.get("Maximum Life"), "+35");
  assert.equal(deltas.get("Fire Resistance"), "-9");
  assert.equal(deltas.get("Cold Resistance"), "+17");
  assert.equal(deltas.get("Movement Speed"), "-15");
  const keepHat = await operate({ action: "remove", memory: both.memory, slot: "Boots" });
  assert.equal(keepHat.memory, first.memory);
  assert.doesNotMatch(keepHat.sheet, /Test Trail/);
});

test("confirmed swaps update the reference and invalidate cached totals until reset or reimport", async () => {
  const original = await open();
  const one = await add(original.memory, boots);
  const two = await add(one.memory, hat);
  const equipped = await operate({ action: "confirm", memory: two.memory });
  assert.deepEqual(equipped.rows.filter(row => row.confirmed).map(row => row.slot).sort(), ["Boots", "Helmet"]);
  assert.equal(equipped.rows.some(row => !!row.after), false);
  assert.match(equipped.sheet, /Test Trail/);
  assert.doesNotMatch(equipped.sheet, /Candidatos|669|Quiet Hood|Frost Trail/);
  assert.deepEqual(equipped.deltas, []);
  await assert.rejects(add(equipped.memory, boots), InputError);
  const next = await add(equipped.memory, hat.replace("Test Hat", "Second Hat").replace("+49", "+51"));
  assert.equal(next.deltas.find(d => d.stat === "Maximum Life")?.delta, "+2");
  const updated = await operate({ action: "confirm", memory: next.memory });
  assert.match(updated.sheet, /Second Hat/);
  assert.doesNotMatch(updated.sheet, /Test Hat/);
  const reset = await operate({ action: "reset", memory: next.memory });
  assert.equal(reset.memory, original.memory);
  assert.equal(reset.sheet, original.sheet);
  const fresh = await operate({ action: "import", memory: next.memory, text: xml.replace("Quiet Hood", "Clean Hood") });
  assert.match(fresh.sheet, /Clean Hood/);
  assert.doesNotMatch(fresh.sheet, /Test Hat|Second Hat|Test Trail/);
  assert.equal(fresh.rows.some(row => row.confirmed || row.after), false);
});

test("ambiguous rings require an explicit slot before changing the proposal", async () => {
  const ring = (id: number) => '<Item id="' + id + '">Rarity: RARE\nQuiet Band\nIron Ring\nItem Level: 40\n+' +
    id + ' to maximum Life</Item>';
  const source = xml.replace('<ItemSet id="8"', ring(7) + ring(8) + '<ItemSet id="8"')
    .replace('itemId="0" itemPbURL="" name="Ring 1"', 'itemId="7" name="Ring 1"')
    .replace('itemId="0" itemPbURL="" name="Ring 2"', 'itemId="8" name="Ring 2"');
  const starting = await open(source);
  const proposed = item("Rings", "New Band", "Iron Ring", "+20 to maximum Life");
  const choice = await add(starting.memory, proposed);
  assert.deepEqual(choice.choices, ["Ring 1", "Ring 2"]);
  assert.equal(choice.memory, starting.memory);
  assert.equal(choice.sheet, starting.sheet);
  const applied = await add(choice.memory, proposed, "Ring 2");
  assert.equal(applied.rows.find(row => row.slot === "Ring 1")!.after, "");
  assert.match(applied.rows.find(row => row.slot === "Ring 2")!.after, /New Band/);
  assert.equal(applied.deltas.find(d => d.stat === "Maximum Life")?.delta, "+12");
});

test("an unresolved skill group never produces calculated metrics or silently confirms a proposal", async () => {
  const unresolved = await open(xml.replace('mainSocketGroup="1"', 'mainSocketGroup="77"'));
  const proposal = await add(unresolved.memory, boots);
  const checked = await operate({ action: "calculate", memory: proposal.memory });
  assert.equal(checked.memory, proposal.memory);
  assert.equal(checked.rows.some(row => row.confirmed), false);
  assert.deepEqual(checked.metrics, []);
  assert.ok(checked.calculation);
  await assert.rejects(operate({ action: "confirm", memory: proposal.memory }), InputError);
});
