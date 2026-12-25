import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";

const framework = join(process.env.SystemRoot, "Microsoft.NET", "Framework64", "v4.0.30319");
const temporary = await realpath(tmpdir());
const folder = await mkdtemp(join(temporary, "regexile-update-fixture-"));
const fixture = join(folder, "update-fixture.exe");
const payload = resolve(process.argv[2] ?? "build/companion-updates-preview");
const options = { windowsHide: true, stdio: "inherit", timeout: 90_000 };
try {
  const {version}=JSON.parse(await readFile(join(payload,"companion-version.json"),"utf8"));
  if (!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version)) throw new Error("Invalid test executable version.");
  const restart=join(folder,"restart-probe.exe");
  const restartSource=join(folder,"Restart.cs");
  await writeFile(restartSource,`[assembly:System.Reflection.AssemblyFileVersion("${version}.0")]
    static class Restart { static void Main() { System.IO.File.WriteAllText("restarted.txt","ok"); } }`);
  execFileSync(join(framework,"csc.exe"),["/nologo","/target:winexe",`/out:${restart}`,restartSource],options);
  execFileSync(join(framework, "csc.exe"), [
    "/nologo", "/target:exe", "/platform:x64", "/codepage:65001", "/warnaserror+", "/main:Regexile.UpdateRuntimeTest", `/out:${fixture}`,
    ...["System.Net.Http", "System.IO.Compression", "System.IO.Compression.FileSystem", "System.Web.Extensions", "WPF/WindowsBase"]
      .map(name => `/reference:${join(framework, `${name}.dll`)}`),
    ...["desktop/CompanionUpdates.cs", "desktop/CompanionUpdateFiles.cs", "desktop/CompanionUpdateApply.cs", "tests/companion/update-runtime.cs"].map(file=>resolve(file)),
  ], options);
  const previous=process.argv[3] ? [resolve(process.argv[3])] : [];
  execFileSync(fixture, [folder, payload, restart,...previous], options);
} finally {
  const resolved = await realpath(folder);
  if (resolved !== folder || dirname(resolved) !== temporary) throw new Error("Unexpected update fixture path.");
  await rm(resolved, { recursive: true, force: true });
}
