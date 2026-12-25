import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";

const payload = resolve(process.argv[2] ?? "build/companion-remote-preview");
const output = resolve(process.argv[3] ?? "build/Regexile-Companion-Preview-Setup-x64.exe");
const makensis = process.env.REGEXILE_MAKENSIS ?? "makensis.exe";
const release = process.argv[4];
if (release && !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(release)) throw new Error("Expected a version such as 1.1.0.");
const {version}=JSON.parse(readFileSync(join(payload,"companion-version.json"),"utf8"));
if (release && release!==version) throw new Error("The installer version must match the Companion payload.");
// Compare the actual payload with PoB2's stable release before distributing it.
// Keep offline packaging possible. Never execute code downloaded by this check.
if (release) {
  const runtime=JSON.parse(readFileSync(join(payload,"engine/runtime.json"),"utf8"));
  let latest;
  try {
    const response=await fetch("https://api.github.com/repos/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/latest",{
      signal:AbortSignal.timeout(10000),headers:{"User-Agent":"Regexile-Companion-Release"},
    });
    if(!response.ok) throw new Error();
    latest=(await response.json()).tag_name;
  } catch {
    console.warn("PoB2 release check unavailable. Verify the pinned engine and game patch manually before publishing.");
  }
  if (latest && latest!=="v"+runtime.version)
    console.warn("PoB2 release differs from the packaged engine. Review the passive tree and Reverie integration before publishing.");
  else if (latest) console.log("Verified current PoB2 release:",latest);
}
const appName = release ? "Regexile Companion" : "Regexile Companion Preview";
for (const file of ["Regexile Companion.exe", "Companion Update.exe", "tunnel/tunnel-client-runtime.exe", "MCP-INTEGRATION.txt"]) {
  if (!existsSync(join(payload, file))) throw new Error(`Missing installer payload: ${file}`);
}

const scratch = mkdtempSync(join(tmpdir(), "regexile-installer-"));
const manifest = join(scratch, "remove-payload.nsh");
const nsisPath = path => relative(payload, path).split(sep).join("\\").replaceAll("$", "$$$$");
function uninstallCommands(folder) {
  const commands = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) {
      commands.push(...uninstallCommands(path), `  RMDir "$INSTDIR\\${nsisPath(path)}"`);
    } else if (entry.isFile()) {
      commands.push(`  Delete "$INSTDIR\\${nsisPath(path)}"`);
    } else {
      throw new Error(`Unexpected entry in installer payload: ${path}`);
    }
  }
  return commands;
}

try {
  writeFileSync(manifest, uninstallCommands(payload).join("\n") + "\n");
  execFileSync(makensis, [
    "/WX", `/DPAYLOAD=${payload}`, `/DOUTPUT=${output}`, `/DREMOVE_PAYLOAD=${manifest}`,
    `/DAPP_NAME=${appName}`, `/DDISPLAY_VERSION=${release ?? `${version} preview`}`, `/DPRODUCT_VERSION=${version}.0`,
    resolve("desktop/companion-preview.nsi"),
  ], { windowsHide: true, stdio: "inherit" });
} finally {
  rmSync(manifest, { force: true });
  rmdirSync(scratch);
}
