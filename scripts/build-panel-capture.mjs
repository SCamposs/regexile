import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Use only the environment returned by the installed Visual C++ x64 toolchain.
// Source, output and intermediate paths go directly to cl.exe as arguments.
function developerEnvironment() {
  const programFiles = process.env["ProgramFiles(x86)"];
  if (!programFiles) throw new Error("Visual Studio Build Tools for x64 are required.");
  const vswhere = join(programFiles, "Microsoft Visual Studio", "Installer", "vswhere.exe");
  if (!existsSync(vswhere)) throw new Error("Install Visual Studio Build Tools with Desktop development with C++.");
  const install = execFileSync(vswhere, ["-latest", "-products", "*", "-requires",
    "Microsoft.VisualStudio.Component.VC.Tools.x86.x64", "-property", "installationPath"],
  { encoding: "utf8", windowsHide: true }).trim();
  const vcvars = join(install, "VC", "Auxiliary", "Build", "vcvars64.bat");
  if (!install || !existsSync(vcvars) || /["%!\r\n]/u.test(vcvars))
    throw new Error("The Visual C++ x64 environment could not be found.");
  const shell = process.env.ComSpec ?? join(process.env.SystemRoot, "System32", "cmd.exe");
  const result = execFileSync(shell, ["/d", "/s", "/c", '"call "' + vcvars + '" >nul && set"'],
    { encoding: "utf8", windowsHide: true, windowsVerbatimArguments: true });
  return Object.fromEntries(result.split(/\r?\n/u).flatMap(line => {
    const index = line.indexOf("=");
    return index > 0 ? [[line.slice(0, index).toUpperCase(), line.slice(index + 1)]] : [];
  }));
}

const dependencies = [
  {
    name: "tesseract.5.2.0.nupkg",
    url: "https://api.nuget.org/v3-flatcontainer/tesseract/5.2.0/tesseract.5.2.0.nupkg",
    digest: "202d82fc7c7d8384df7da57206d5e1f456ccdabd648c46e67cdfaa3a911d4795",
    limit: 12 * 1024 * 1024,
  }, {
    name: "eng.traineddata",
    url: "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/eng.traineddata",
    digest: "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2",
    limit: 8 * 1024 * 1024,
  }, {
    name: "Tesseract-LICENSE.txt",
    url: "https://raw.githubusercontent.com/tesseract-ocr/tesseract/5.2.0/LICENSE",
    digest: "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
    limit: 24 * 1024,
  }, {
    name: "Leptonica-LICENSE.txt",
    url: "https://raw.githubusercontent.com/DanBloomberg/leptonica/1.82.0/leptonica-license.txt",
    digest: "87829abb5bbb00b55a107365da89e9a33f86c4250169e5a1e5588505be7d5806",
    limit: 24 * 1024,
  },
];

async function acquire(cache, { name, url, digest, limit }) {
  const path = join(cache, name);
  const verify = bytes => {
    if (bytes.length > limit || createHash("sha256").update(bytes).digest("hex") !== digest)
      throw new Error("Unexpected OCR asset hash: " + name);
  };
  if (existsSync(path)) {
    if (statSync(path).size > limit) throw new Error("Oversized cached build-time OCR asset: " + name);
    verify(readFileSync(path));
    return path;
  }
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(120_000) });
  if (!response.ok || !response.body) throw new Error("Could not download build-time OCR asset: " + name);
  const parts = [];
  let count = 0;
  for await (const bytes of response.body) {
    count += bytes.length;
    if (count > limit) throw new Error("Oversized build-time OCR asset: " + name);
    parts.push(bytes);
  }
  const output = Buffer.concat(parts);
  verify(output);
  writeFileSync(path, output, { flag: "wx" });
  return path;
}

export async function buildPanelCapture(directory) {
  if (process.platform !== "win32") throw new Error("The panel capture helper builds on Windows.");
  const out = resolve(directory);
  mkdirSync(out, { recursive: true });
  const env = developerEnvironment();
  const sdk = env.WINDOWSSDKDIR;
  const version = env.WINDOWSSDKVERSION;
  const tools = env.VCTOOLSINSTALLDIR;
  const headers = sdk && version && join(sdk, "Include", version, "cppwinrt");
  if (!headers || !existsSync(join(headers, "winrt", "Windows.Graphics.Capture.h")) || !tools)
    throw new Error("Install the Windows SDK 10.0.26100 or newer with C++/WinRT headers.");
  const compiler = join(tools, "bin", "Hostx64", "x64", "cl.exe");
  const cache = resolve("build/ocr-deps");
  mkdirSync(cache, { recursive: true });
  const [archive, ...assets] = await Promise.all(dependencies.map(asset => acquire(cache, asset)));
  const ocr = join(out, "ocr");
  mkdirSync(ocr, { recursive: true });
  const tar = join(process.env.SystemRoot, "System32", "tar.exe");
  execFileSync(tar, ["-xf", archive, "-C", ocr, "x64/tesseract50.dll", "x64/leptonica-1.82.0.dll"],
    { windowsHide: true, stdio: "inherit" });
  assets.forEach((file, index) => copyFileSync(file, join(ocr, dependencies[index + 1].name)));
  copyFileSync(resolve("desktop/capture/NOTICE.md"), join(ocr, "NOTICE.md"));
  const exe = join(out, "panel-capture.exe");
  const object=join(cache,randomUUID()+".obj");
  try {
    execFileSync(compiler, ["/nologo", "/std:c++20", "/EHsc", "/MT", "/O2", "/W4", "/WX",
      "/permissive-", "/utf-8", "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX", "/I" + headers,
      "/Fo" + object, "/Fe" + exe, join("desktop","capture","panel-capture.cpp"),
      "/link", "user32.lib"], { env, windowsHide: true, stdio: "inherit" });
  } finally {
    rmSync(object,{force:true});
  }
  return exe;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(await buildPanelCapture(process.argv[2] ?? "build/companion"));
