import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { exportPob, parsePob } from "../../src/domain/pob";
import { engineProjection } from "../../src/domain/pob/export-pob";
import { simulate, engineInfo } from "../../src/server/worker";

const xml = readFileSync("tests/pob/ice-shot.xml", "utf8");
const original = parsePob(xml);
const native = { skip: !engineInfo().available && "Windows PoB2 runtime required" };
const replacement = (base: string, modifiers = "+100 to maximum Life") => [{
  slot: "Helmet",
  raw: ["Item Class: Helmets", "Rarity: Rare", "Synthetic Headgear", base, "--------", modifiers].join("\n"),
}];

function unavailable(result: Awaited<ReturnType<typeof simulate>>, reason: RegExp) {
  assert.ok(result.status === "unavailable", JSON.stringify(result));
  assert.match(result.reason, reason);
  assert.ok(!("baseline" in result) && !("candidate" in result));
}

function restore(name: string, before: string | undefined) {
  if (before === undefined) delete process.env[name];
  else process.env[name] = before;
}

test("offline worker reports the structural fallback without presenting imported stats", async () => {
  const before = process.env.REGEXILE_ENGINE;
  try {
    process.env.REGEXILE_ENGINE = "off";
    assert.equal(engineInfo().available, false);
    unavailable(await simulate(original, []), /offline.+Structural comparison/);
  } finally { restore("REGEXILE_ENGINE", before); }
});

test("pre-cancellation never starts a calculation", async () => {
  unavailable(await simulate(original, [], AbortSignal.abort()), /cancelled/);
});

test("the worker processes game state only and treats replacement text as XML character data", () => {
  const input = xml.replace("</PathOfBuilding2>",
    "<Notes>private note</Notes><Other>../fixture-only</Other></PathOfBuilding2>");
  const raw = replacement("Shabby Hood");
  raw[0].raw = raw[0].raw.replace("Synthetic Headgear", "return false & <Item>../inert</Item>");
  const result = engineProjection(parsePob(input), raw);
  assert.doesNotMatch(result.xml, /private note|fixture-only|<Import |<PlayerStat |<URL>|itemPbURL/);
  assert.match(result.xml, /return false &amp; &lt;Item&gt;/);
  assert.equal(result.slots.get("Helmet"), "7");
  assert.equal(result.slots.get("Boots"), "3");
  assert.equal(parsePob(result.xml).items.find(item => item.id === "7")?.raw, raw[0].raw);
  assert.throws(() => engineProjection(parsePob(xml.replace(/ nodes="[^"]*"/, ""))), /explicit passive node lists/);
  assert.throws(() => engineProjection(parsePob(xml.replace('treeVersion="1_0"', 'treeVersion="8_0"'))),
    /supported tree versions/);
});

test("nested private annotations survive the PoB2 export but stay outside the worker", () => {
  const annotated = xml.replace("<Gem ", '<Gem note="author annotation" ')
    .replace("<Slot ", '<SocketIdURL nodeId="344" itemPbURL="https://example.invalid/slot"/><Slot ')
    .replace("<Sockets/>", '<Notes><Note nodeId="1140">private text</Note></Notes><Sockets/>');
  const build = parsePob(annotated);
  const updated = exportPob(build, replacement("Shabby Hood"));
  assert.match(updated, /author annotation/);
  assert.match(updated, /private text/);
  assert.match(updated, /example.invalid/);
  assert.doesNotMatch(engineProjection(build).xml, /author annotation|private text|example.invalid|SocketIdURL|itemPbURL/);
});

test("cancellation and timeout free the worker without returning partial numbers", native, async () => {
  const controller = new AbortController();
  const first = simulate(original, [], controller.signal);
  unavailable(await simulate(original, []), /Another PoB2 calculation/);
  controller.abort();
  unavailable(await first, /cancelled/);
  const before = process.env.REGEXILE_ENGINE_TIMEOUT_MS;
  try {
    process.env.REGEXILE_ENGINE_TIMEOUT_MS = "1";
    unavailable(await simulate(original, []), /timed out/);
  } finally { restore("REGEXILE_ENGINE_TIMEOUT_MS", before); }
});

test("the real worker refuses an item discarded by PoB2 instead of reporting an empty slot", native, async () => {
  const answer = await simulate(original, replacement("Invalid Test Base"));
  unavailable(answer, /did not equip/);
});

test("an existing base in an incompatible slot cannot produce a calculated upgrade", native, async () => {
  unavailable(await simulate(original, replacement("Rawhide Boots")), /did not equip/);
});

test("an unsupported modifier on a recognized base blocks partial upgrade numbers", native, async () => {
  const swap = replacement("Shabby Hood", "+100 to maximum Life\n+47% to Unknown Test Resistance");
  unavailable(await simulate(original, swap), /recognize every modifier/);
});

test("the active group ID alone cannot validate a mismatched gem or an unarmed fallback", native, async () => {
  const mismatch = parsePob(xml.replace('skillId="IceShotPlayer"', 'skillId="IceNovaPlayer"'));
  unavailable(await simulate(mismatch, []), /intended main skill/);
  const disabled = parsePob(xml.replace('enabled="true" gemId="Metadata/Items/Gem/SkillGemIceShot"',
    'enabled="false" gemId="Metadata/Items/Gem/SkillGemIceShot"'));
  unavailable(await simulate(disabled, []), /intended main skill/);
});

test("the worker rejects dropped passives, fallback ascendancies and level changes", native, async () => {
  unavailable(await simulate(parsePob(xml.replace('level="44"', 'level="333"')), []), /character level/);
  const auto = parsePob(xml.replace('characterLevelAutoMode="false"', 'characterLevelAutoMode="true"'));
  unavailable(await simulate(auto, []), /different character level/);
  const missing = parsePob(xml.replace('nodes="1140,', 'nodes="999999,1140,'));
  unavailable(await simulate(missing, []), /passive nodes/);
  const fallback = parsePob(xml.replace('ascendancyInternalId="Ranger1"', 'ascendancyInternalId="Unknown"'));
  unavailable(await simulate(fallback, []), /class or ascendancy/);
});

test("an enabled support must both load and apply to the selected skill", native, async () => {
  const missing = xml.replaceAll("RapidAttacks", "Missing").replaceAll("Rapid Attacks I", "Missing")
    .replaceAll("SupportGemMartialTempo", "Missing");
  unavailable(await simulate(parsePob(missing), []), /every enabled gem/);
  const incompatible = xml.replaceAll("RapidAttacks", "SpellEcho").replaceAll("Rapid Attacks I", "Spell Echo")
    .replaceAll("SupportGemMartialTempo", "SupportGemSpellEcho");
  unavailable(await simulate(parsePob(incompatible), []), /apply every enabled support/);
});

test("a connected jewel must contribute to the active tree and resolve its original item ID", native, async () => {
  const path = "15507,48401,61312,21280,30047,18882,29941,28268,61104,60735";
  const socket = xml.replace('nodes="1140,', 'nodes="' + path + ',1140,')
    .replace(/<Sockets\/>(?![\s\S]*<Sockets\/>)/, '<Sockets><Socket nodeId="60735" itemId="7"/></Sockets>');
  unavailable(await simulate(parsePob(socket), []), /every jewel/);
  const jewel = '<Item id="7">Rarity: NORMAL\nEmerald\nItem Level: 44\nImplicits: 0\n+12 to maximum Life</Item>';
  const result = await simulate(parsePob(socket.replace("</Items>", jewel + "</Items>")), []);
  assert.ok(result.status === "calculated", JSON.stringify(result));
  assert.equal(result.baseline.metrics.Life, engineInfo().version === "0.27.0" ? 629 : 681);
  assert.ok(!("passives" in result.baseline) && !("gems" in result.baseline));
});
