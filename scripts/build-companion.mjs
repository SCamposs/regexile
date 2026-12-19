import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import brand from "../src/brand.json" with { type: "json" };
import { prepareWebView2 } from "./webview2-sdk.mjs";
import { buildPanelCapture } from "./build-panel-capture.mjs";

if (process.platform!=="win32" || process.arch!=="x64") throw new Error("Build on Windows x64.");
const out=resolve(process.argv[2]??"build/companion-v2");
const ui=join(out,"ui");
mkdirSync(join(ui,"fonts"),{recursive:true});
mkdirSync(join(out,"pob"),{recursive:true});
copyFileSync("desktop/pob/regexile-link.lua",join(out,"pob","regexile-link.lua"));
const framework=join(process.env.SystemRoot,"Microsoft.NET/Framework64/v4.0.30319");

const bundle={bundle:true,tsconfig:"tsconfig.json",legalComments:"eof",logLevel:"warning"};
await build({
  ...bundle,entryPoints:{bridge:"src/companion/desktop-bridge.ts",mcp:"src/companion/stdio.ts"},
  outdir:out,outExtension:{".js":".cjs"},platform:"node",format:"cjs",target:"node22",
});
await build({
  ...bundle,entryPoints:["desktop/ui/index.tsx"],outfile:join(ui,"app.js"),platform:"browser",
  target:"chrome120",format:"iife",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
  external:["./fonts/*"],
});
copyFileSync("desktop/ui/index.html",join(ui,"index.html"));
for (const { file: name } of [brand.lockup, brand.symbol])
  copyFileSync(join("public/brand",name),join(ui,name));
for (const name of ["dignitary-grandeur-regular.ttf","dignitary-grandeur-LICENSE.txt"])
  copyFileSync(join("public/fonts",name),join(ui,"fonts",name));

const webview=prepareWebView2(out);
await buildPanelCapture(out);
const systemRefs=["System","System.Core","System.Web.Extensions","System.Xaml","WPF/PresentationCore","WPF/PresentationFramework","WPF/WindowsBase"];
const exe=join(out,"Regexile Companion.exe");
execFileSync(join(framework,"csc.exe"),[
  "/nologo","/target:winexe","/platform:x64","/optimize+","/codepage:65001","/warnaserror+",
  "/out:"+exe,"/win32icon:"+resolve("app/favicon.ico"),
  ...systemRefs.map(name=>"/reference:"+join(framework,name+".dll")),
  ...webview.map(path=>"/reference:"+path),
  resolve("desktop/Host.cs"),resolve("desktop/Capture.cs"),
],{stdio:"inherit",windowsHide:true});
console.log(exe);
