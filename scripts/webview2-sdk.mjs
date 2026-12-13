import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";

const version = "1.0.4370.26";
const digest = "1c0dacac84b70109b3fd42f90c53a0ba942abc3a87590d7a4e0ccd86e4a06cf4";
const root = resolve(".local/webview2");
const archive = join(root, "Microsoft.Web.WebView2."+version+".nupkg");
const files = [
  "lib/net462/Microsoft.Web.WebView2.Core.dll",
  "lib/net462/Microsoft.Web.WebView2.Wpf.dll",
  "runtimes/win-x64/native/WebView2Loader.dll",
  "LICENSE.txt",
];
const name = p => p.split("/").at(-1);

export function prepareWebView2(out) {
  mkdirSync(root,{recursive:true});
  if (!existsSync(archive)) {
    const url="https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/"+version+"/microsoft.web.webview2."+version+".nupkg";
    execFileSync(join(process.env.SystemRoot,"System32","curl.exe"),
      ["--fail","--location","--max-time","90","--proto","=https","--output",archive,url],{windowsHide:true,stdio:"inherit"});
  }
  if (createHash("sha256").update(readFileSync(archive)).digest("hex")!==digest) {
    throw new Error("WebView2 SDK archive does not match the pinned SHA256.");
  }
  const extracted=join(root,version);
  mkdirSync(extracted,{recursive:true});
  execFileSync(join(process.env.SystemRoot,"System32","tar.exe"),
    ["-xf",archive,"-C",extracted,...files],{windowsHide:true,stdio:"inherit"});
  for(const file of files) copyFileSync(join(extracted,file),join(out,file==="LICENSE.txt"?"WebView2-LICENSE.txt":name(file)));
  return files.slice(0,2).map(file=>join(out,name(file)));
}
