import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const framework = join(process.env.SystemRoot, "Microsoft.NET", "Framework64", "v4.0.30319");
const build = resolve(root, "build");
await mkdir(build, { recursive: true });
const folder = await mkdtemp(join(build, "tunnel-fixture-"));
const fixture = join(folder, "remote-fixture.exe");
const options = { windowsHide: true, stdio: "inherit", timeout: 60_000 };
try {
  const references = ["System.Security", "System.Web.Extensions", "WPF/WindowsBase"];
  execFileSync(join(framework, "csc.exe"), [
    "/nologo", "/target:exe", "/platform:x64", "/codepage:65001", "/warnaserror+", `/out:${fixture}`,
    ...references.map(name => `/reference:${join(framework, `${name}.dll`)}`),
    resolve(root, "desktop/RemoteTunnel.cs"),
    resolve(root, "tests/companion/remote-runtime.cs"),
  ], options);
  execFileSync(fixture, [folder], options);
} finally {
  await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}
