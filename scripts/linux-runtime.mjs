import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { join, resolve } from "node:path";

function download(name, url, sha256) {
  const path = resolve(".local", name);
  const source = existsSync(path) ? path : path + "." + process.pid;
  if (source !== path) execFileSync("curl", ["--proto", "=https", "-fsSL", url, "-o", source]);
  if (createHash("sha256").update(readFileSync(source)).digest("hex") !== sha256)
    throw new Error("Invalid runtime archive: " + name);
  if (source !== path) renameSync(source, path);
  return path;
}

export function prepareLinuxRuntime(out) {
  const node = download("node-linux-x64.tgz",
    "https://registry.npmjs.org/node-linux-x64/-/node-linux-x64-22.23.1.tgz",
    "e529ccb1fc85d4b203bb47ba667632d9091679abcf545426a310a8e9203d1bc4");
  execFileSync("tar", ["xzf", node, "-C", out, "--strip-components=2", "package/bin/node"]);
  execFileSync("tar", ["xzf", node, "-C", out, "--strip-components=1", "package/LICENSE"]);
  renameSync(join(out,"LICENSE"), join(out,"NODE-LICENSE.txt"));
  const archive = download("tunnel-linux.zip",
    "https://github.com/openai/tunnel-client/releases/download/v0.0.23/tunnel-client-runtime-v0.0.23-linux-amd64.zip",
    "0283587a666e73943e6c1ecfc650e8b63eafa57aa1bd5a87aa6623d531bc8cbd");
  const tunnel = join(out,"tunnel");
  mkdirSync(tunnel,{recursive:true});
  execFileSync("unzip",["-qo",archive,"-d",tunnel]);
  chmodSync(join(tunnel,"tunnel-client-runtime"),0o755);
  copyFileSync("desktop/linux/remote-stdio",join(tunnel,"remote-stdio"));
  chmodSync(join(tunnel,"remote-stdio"),0o755);
}
