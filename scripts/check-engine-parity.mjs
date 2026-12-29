import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";

const archive = resolve(".local/reference/Regexile-Companion-v1.10.1-windows-x64.zip");
assert.equal(createHash("sha256").update(readFileSync(archive)).digest("hex"),
  "2edd9450312229b1a716386959f6fea06473cf0fcd5ef036a9d066f4c1f7874d");
const reference = mkdtempSync(resolve(".local/windows-reference-"));
const linux = resolve(process.argv[2] ?? ".local/engine-linux");
const env = { ...process.env, WINEPREFIX: resolve(".local/wine-reference"), WINEDEBUG: "-all",
  WINEDLLOVERRIDES: "mscoree,mshtml=" };

function calculation(bytes) {
  const result = JSON.parse(bytes);
  // Lua pairs() traverses these two maps in an unspecified order.
  result.gear.sort((a,b) => a.slot.localeCompare(b.slot));
  result.passives.sort((a,b) => a.id - b.id);
  return result;
}

function compare(actual, expected, path = "result") {
  if (typeof expected === "number" && !Number.isInteger(expected)) {
    assert.ok(typeof actual === "number" && Math.abs(actual - expected) <= 1e-8, path);
  } else if (expected && typeof expected === "object") {
    assert.equal(Array.isArray(actual), Array.isArray(expected), path);
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), path);
    for (const key of Object.keys(expected)) compare(actual[key], expected[key], path + "." + key);
  } else assert.equal(actual, expected, path);
}

try {
  execFileSync("unzip", ["-q", archive, "engine/*", "ui/game-assets/poe2-pob-tree-1-0.json", "-d", reference]);
  const options = { cwd: resolve(linux, "src"), timeout: 90000, maxBuffer: 16 * 1024 * 1024 };
  const host = resolve(linux, "regexile-engine");
  const tree = JSON.parse(execFileSync(host, [resolve("scripts/engine/export-tree.lua")], options));
  compare(tree, JSON.parse(readFileSync(resolve(reference, "ui/game-assets/poe2-pob-tree-1-0.json"))));
  console.log("Passive tree matches the published Windows layout.");
  for (const fixture of ["ice-shot", "ice-upgrade", "headless-v0.25.0"]) {
    const input = readFileSync("tests/pob/" + fixture + ".xml");
    const windows = execFileSync("wine", ["../host.exe", "../calculate.lua"], {
      ...options, input, env, cwd: resolve(reference, "engine/src"),
    });
    const native = execFileSync(host, ["../calculate.lua"], { ...options, input });
    compare(calculation(native), calculation(windows));
    console.log(fixture, "matches Windows under Wine.");
  }
} finally {
  rmSync(reference, { recursive: true, force: true });
}
