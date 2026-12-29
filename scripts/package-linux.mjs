import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { version } from "node:process";
import companion from "../desktop/companion-version.json" with { type: "json" };

if (process.platform !== "linux" || process.arch !== "x64") throw new Error("Use Linux x64.");
const output = resolve("build");
mkdirSync(output,{recursive:true});
const name = "Regexile-Companion-v" + companion.version + "-linux-x64.tar.gz";
const scratch = mkdtempSync(join(output, ".package-"));
try {
  execFileSync(process.execPath, ["scripts/build-companion.mjs", join(scratch,"companion-linux")], {stdio:"inherit"});
  execFileSync("tar", ["-czf", join(scratch,name), "-C", scratch, "companion-linux"]);
  renameSync(join(scratch,name),join(output,name));
  console.log("Packaged with Node",version,join(output,name));
} finally {
  rmSync(scratch,{recursive:true,force:true});
}
