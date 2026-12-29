import { applyReverie } from "./engine/reverie.mjs";
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import brand from "../src/brand.json" with { type: "json" };
import companion from "../desktop/companion-version.json" with { type: "json" };

const {version}=companion;
import { prepareWebView2 } from "./webview2-sdk.mjs";
import { prepareTunnelRuntime } from "./tunnel-runtime.mjs";
import { prepareLinuxRuntime } from "./linux-runtime.mjs";

const linux = process.platform === "linux";
if ((!linux && process.platform !== "win32") || process.arch !== "x64")
  throw new Error("Build on Windows or Linux x64.");
if (!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version)) throw new Error("Invalid Companion version.");
const out=resolve(process.argv.slice(2).find(arg=>!arg.startsWith("--"))??(linux ? "build/companion-linux" : "build/companion-managed"));
const ui=join(out,"ui");
const engineSource=resolve(linux ? ".local/engine-linux" : ".local/engine-desktop");
const engine=join(out,"engine");
const engineHost = linux ? "regexile-engine" : "host.exe";
const importFiles=["pob2","LICENSE-Lua-cURL","LICENSE-LuaSocket","LICENSE-curl"];
const engineFiles=linux ? [...importFiles,engineHost,"LICENSE.md","runtime.json","src/HeadlessWrapper.lua","LICENSE-luautf8","LICENSE-LuaJIT"] : ["host.exe","LICENSE.md","runtime.json","src/HeadlessWrapper.lua","runtime/lua51.dll","runtime/lua-utf8.dll"];
if(engineFiles.some(name=>!existsSync(join(engineSource,name))))
  throw new Error(linux ? "Run bash scripts/engine/setup-linux.sh first." : "Prepare the pinned PoB2 engine with powershell -File scripts/engine/setup.ps1 -Desktop before building the Companion.");
const runtime=JSON.parse(readFileSync(join(engineSource,"runtime.json"),"utf8"));
if(runtime.version!=="0.28.0" || runtime.revision!=="e149e23ace8f0af29a50b385d0703c28b3b74701")
  throw new Error("Rebuild the pinned desktop engine before packaging.");
mkdirSync(join(ui,"fonts"),{recursive:true});
mkdirSync(join(ui,"game-assets"),{recursive:true});
mkdirSync(join(out,"pob"),{recursive:true});
mkdirSync(engine,{recursive:true});
for(const name of ["src","runtime",engineHost,"LICENSE.md","runtime.json"]) cpSync(join(engineSource,name),join(engine,name),{recursive:true});
applyReverie(engine);
copyFileSync("scripts/engine/calculate.lua",join(engine,"calculate.lua"));
for(const name of ["poe2-tree-1-0.json","poe2-passives-1-0.webp"])
  copyFileSync(join("public/game-assets",name),join(ui,"game-assets",name));
const treeLayout=execFileSync(join(engine,engineHost),[resolve("scripts/engine/export-tree.lua")],{
  cwd:join(engine,"src"),encoding:"utf8",windowsHide:true,maxBuffer:16*1024*1024,
});
const parsedTreeLayout=JSON.parse(treeLayout);
if(parsedTreeLayout.source!=="pob2" || parsedTreeLayout.version!=="1.0.0")
  throw new Error("Unexpected layout from the pinned PoB2 passive tree.");
writeFileSync(join(ui,"game-assets","poe2-pob-tree-1-0.json"),treeLayout);
if (linux) {
  for (const file of [...importFiles,"LICENSE-LuaJIT","LICENSE-luautf8"]) copyFileSync(join(engineSource,file),join(engine,file));
  copyFileSync("desktop/linux/import.lua",join(out,"pob","import.lua"));
  copyFileSync("desktop/linux/pob.py",join(out,"pob","pob.py"));
  copyFileSync("desktop/pob/regexile-link.lua",join(out,"pob","regexile-link.lua"));
  copyFileSync("desktop/linux/companion.py",join(out,"regexile-companion"));
  copyFileSync("desktop/linux/tunnel.py",join(out,"tunnel.py"));
  copyFileSync("desktop/linux/updates.py",join(out,"updates.py"));
  chmodSync(join(out,"regexile-companion"),0o755);
  prepareLinuxRuntime(out);
} else {
  writeFileSync(join(out,"pob","regexile-link.lua"),readFileSync("desktop/pob/regexile-link.lua","utf8").replace(/\r\n/g,"\n"));
  execFileSync("gcc",["-O2","-Wall","-Werror","-municode","-o",join(out,"pob","background.exe"),"desktop/pob/background.c","-luser32","-lshell32","-lshlwapi","-lole32"],
    {windowsHide:true,stdio:"inherit"});
  if(process.argv.includes("--with-remote-mcp")) {
    const tunnel=join(out,"tunnel");
    prepareTunnelRuntime(tunnel);
    execFileSync("gcc",["-O2","-Wall","-Werror","-municode","-o",join(tunnel,"remote-stdio.exe"),"desktop/pob/remote-stdio.c"],
      {windowsHide:true,stdio:"inherit"});
  }
}

const bundle={bundle:true,tsconfig:"tsconfig.json",legalComments:"eof",logLevel:"warning",metafile:true};
const services=await build({
  ...bundle,entryPoints:{bridge:"src/companion/desktop-bridge.ts",mcp:"src/companion/stdio.ts"},
  outdir:out,outExtension:{".js":".cjs"},platform:"node",format:"cjs",target:"node22",
});
const renderer=await build({
  ...bundle,entryPoints:["desktop/ui/index.tsx"],outfile:join(ui,"app.js"),platform:"browser",
  target:"chrome120",format:"iife",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
  external:["./fonts/*"],
});
const packageRoots=new Set();
for(const {metafile} of [services,renderer]) {
  for(const {inputs} of Object.values(metafile.outputs)) {
    for(const [input,{bytesInOutput}] of Object.entries(inputs)) {
      if(!bytesInOutput) continue;
      const root=input.match(/^(.*\bnode_modules\/(?:@[^/]+\/)?[^/]+)/)?.[1];
      if(root) packageRoots.add(root);
    }
  }
}
const notices=[
  "Regexile Companion — Third-party notices",
  "",
  "Path of Building and its bundled dependencies: engine/LICENSE.md",
  linux ? "Node.js: NODE-LICENSE.txt. LuaJIT, luautf8, curl, Lua-cURL and LuaSocket: engine/LICENSE-*." : "Microsoft WebView2 SDK: WebView2-LICENSE.txt",
  "Dignitary Grandeur: ui/fonts/dignitary-grandeur-LICENSE.txt",
  "Passive skill tree data and artwork: Grinding Gear Games. See the packaged provenance notes.",
];
for(const root of [...packageRoots].sort()) {
  const {name,version}=JSON.parse(readFileSync(join(root,"package.json"),"utf8"));
  const licenses=readdirSync(root).filter(file=>/^(?:licen[cs]e|notice|copying|copyright)(?:[.-]|$)/i.test(file)).sort()
    .map(file=>join(root,file));
  // The saxes npm tarball omits LICENSE even though the tagged source includes it.
  if(!licenses.length && name==="saxes" && version==="6.0.0") licenses.push("desktop/licenses/saxes-6.0.0.txt");
  if(!licenses.length) throw new Error(`No third-party notice available for ${name}@${version}.`);
  notices.push("",`### ${name}@${version}`,...licenses.map(path=>readFileSync(path,"utf8").trim()));
}
writeFileSync(join(out,"THIRD-PARTY-NOTICES.txt"),notices.join("\n")+"\n");
copyFileSync("public/game-assets/SOURCES.md",join(out,"GAME-ASSET-SOURCES.md"));
copyFileSync("docs/companion-mcp.md",join(out,"MCP-INTEGRATION.txt"));
copyFileSync("desktop/ui/index.html",join(ui,"index.html"));
for (const { file: name } of [brand.lockup, brand.symbol])
  copyFileSync(join("public/brand",name),join(ui,name));
for (const name of ["dignitary-grandeur-regular.ttf","dignitary-grandeur-LICENSE.txt"])
  copyFileSync(join("public/fonts",name),join(ui,"fonts",name));

writeFileSync(join(out,"companion-version.json"),JSON.stringify({version})+"\n");
if (linux) {
  console.log(join(out,"regexile-companion"));
} else buildWindows();

function buildWindows() {
  const framework=join(process.env.SystemRoot,"Microsoft.NET/Framework64/v4.0.30319");
  const webview=prepareWebView2(out);
  const systemRefs=["System","System.Core","System.Drawing","System.Security","System.Web.Extensions","System.Net.Http","System.Xaml","WPF/PresentationCore","WPF/PresentationFramework","WPF/WindowsBase"];
  const exe=join(out,"Regexile Companion.exe");
  const compiler=join(framework,"csc.exe");
  const compilerFlags=["/nologo","/target:winexe","/platform:x64","/optimize+","/codepage:65001","/warnaserror+"];
  const compilerOptions={stdio:"inherit",windowsHide:true};
  const reference=name=>"/reference:"+join(framework,name+".dll");
  const scratch=mkdtempSync(join(tmpdir(),"regexile-companion-version-"));
  const versionSource=join(scratch,"Version.cs");
  try {
    writeFileSync(versionSource,`[assembly: System.Reflection.AssemblyVersion("${version}.0")]\n[assembly: System.Reflection.AssemblyFileVersion("${version}.0")]\n`);
    execFileSync(compiler,[
      ...compilerFlags,"/out:"+exe,"/win32icon:"+resolve("app/favicon.ico"),
      "/resource:"+resolve("desktop/NativeDialogStyles.xaml")+",Regexile.NativeDialogStyles.xaml",
      ...systemRefs.map(reference),...webview.map(path=>"/reference:"+path),versionSource,
      ...["Host.cs","CompanionWindowFrame.cs","RemoteTunnel.cs","RemoteCredentialDialog.cs","CompanionUpdates.cs","CompanionUpdateFiles.cs"]
        .map(file=>resolve("desktop",file)),
    ],compilerOptions);
    execFileSync(compiler,[...compilerFlags,"/out:"+join(out,"Companion Update.exe"),
      reference("System.IO.Compression"),...['CompanionUpdateFiles.cs','CompanionUpdateApply.cs'].map(file=>resolve("desktop",file)),
    ],compilerOptions);
  } finally { rmSync(versionSource,{force:true}); rmdirSync(scratch); }
  console.log(exe);
}
