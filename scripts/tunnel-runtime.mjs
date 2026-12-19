import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const version="v0.0.23";
const stem=`tunnel-client-runtime-${version}-windows-amd64`;
const cache=resolve(".local/tunnel-runtime-"+version);
const archive=join(cache,stem+".zip");
const archiveDigest="8e3ec48552c29c9c5fe030c6217afbbf0c92550821ff56b06e1aa89157e983ad";
const executable="tunnel-client-runtime.exe";
const sha256=path=>createHash("sha256").update(readFileSync(path)).digest("hex");

export function prepareTunnelRuntime(out) {
  mkdirSync(cache,{recursive:true});
  if(!existsSync(archive)) {
    const url=`https://github.com/openai/tunnel-client/releases/download/${version}/${stem}.zip`;
    execFileSync("curl.exe",["--fail","--silent","--show-error","--location","--proto","=https","--max-time","90","--output",archive,url],
      {windowsHide:true,stdio:"inherit"});
  }
  if(sha256(archive)!==archiveDigest) throw new Error("OpenAI runtime archive does not match the pinned SHA-256.");
  const files=[executable,"LICENSE","NOTICE",stem+"-licenses.txt",stem+".spdx.json"];
  mkdirSync(out,{recursive:true});
  execFileSync("tar.exe",["-xf",archive,"-C",cache,...files],{windowsHide:true,stdio:"inherit"});
  for(const name of files) copyFileSync(join(cache,name),join(out,name));
}
