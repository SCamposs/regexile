import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

if (process.platform!=="win32") throw new Error("Build the Companion on Windows x64.");
const out=resolve("build/companion");
mkdirSync(out,{recursive:true});
const framework=join(process.env.SystemRoot,"Microsoft.NET/Framework64/v4.0.30319");
const nodePath=join(out,"node.path");
writeFileSync(nodePath,process.execPath,"utf8");

await build({
  entryPoints:["src/companion/bridge.ts"],outfile:join(out,"bridge.cjs"),bundle:true,
  platform:"node",format:"cjs",target:"node22",tsconfig:"tsconfig.json",legalComments:"eof",
});
const references=["System","System.Core","System.Web.Extensions","System.Xaml","WPF/PresentationCore","WPF/PresentationFramework","WPF/WindowsBase"];
const exe=join(out,"Regexile Companion.exe");
execFileSync(join(framework,"csc.exe"),[
  "/nologo","/target:winexe","/platform:x64","/optimize+","/codepage:65001","/warnaserror+",
  "/out:"+exe, "/win32icon:"+resolve("app/favicon.ico"),
  "/resource:"+resolve("desktop/Companion.xaml")+",View","/resource:"+resolve("public/web-app-manifest-192x192.png")+",Mark",
  "/resource:"+nodePath+",Runtime",
  ...references.map(name=>"/reference:"+join(framework,name+".dll")),
  resolve("desktop/Native.cs"),resolve("desktop/Companion.cs"),
],{stdio:"inherit",windowsHide:true});
console.log(exe);
