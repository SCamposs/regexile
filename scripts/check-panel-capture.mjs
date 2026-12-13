import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";

const runtime = resolve(process.argv[2] ?? "build/companion");
const helper = join(runtime, "panel-capture.exe");
const run = argument => {
  const result = spawnSync(helper, [argument], { windowsHide: true, encoding: "utf8", timeout: 12_000 });
  if (result.error) throw result.error;
  return result;
};

const expected = ["Character", "Level 44", "Life 669", "Mana 207", "Fire Resistance -33%",
  "Cold Resistance -38%", "Lightning Resistance +10%"];
for (const fixture of ["--check", "--check-compact"]) {
  const result = run(fixture);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.split(/\r?\n/).filter(Boolean), expected);
}
for (const sample of ["0", "1", "invalid", "--check-unknown"]) {
  const result = run(sample);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, "");
}
console.log("Native OCR recognized both fixture scales and rejected invalid window arguments.");
