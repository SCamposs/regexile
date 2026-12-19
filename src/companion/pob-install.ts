import { createHash, randomUUID } from "node:crypto";
import { lstat, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join } from "node:path";
import { pobDirectory, PobLinkError } from "./pob-link";

const marker = "-- BEGIN REGEXILE POB2 LINK";
const previousLink = "603c774f90417a65699fbdd06b2067f92040404621eff3aee74cdc8c44879dcf";
const hook = [
  marker,
  "do",
  '\tlocal ok, link = pcall(LoadModule, "Modules/RegexileLink")',
  '\tif ok and type(link) == "table" then link.attach(launch) end',
  "end",
  "-- END REGEXILE POB2 LINK",
].join("\n");

async function source(path:string, limit:number) {
  const info=await lstat(path);
  if(!info.isFile() || info.nlink!==1 || info.size>limit)
    throw new PobLinkError("Arquivo da instalação não reconhecido.");
  return readFile(path,"utf8");
}

async function detect(exe:string) {
  if(!isAbsolute(exe) || /^[\\/]{2}/.test(exe) ||
    !/^Path[ _]?of[ _]?Building[ _-]?(?:\(?PoE2\)?)?\.exe$/i.test(basename(exe)))
    throw new PobLinkError("Selecione o executável da instalação Windows do PoB2.");
  const info=await lstat(exe).catch(()=>null);
  if(!info?.isFile()) throw new PobLinkError("Executável do PoB2 indisponível.");
  const folder=dirname(exe);
  // Windows distributions install the program alongside the executable.
  // Source checkouts keep the program in src and the executable in runtime.
  const programFolders=[folder,join(folder,"src")];
  if(basename(folder).toLowerCase()==="runtime") programFolders.push(join(dirname(folder),"src"));
  let foundLauncher=false;
  for(const src of programFolders) {
    const launch=join(src,"Launch.lua");
    const original=await source(launch,256*1024).catch(()=>null);
    if(!original || !/Path of Building \(PoE2\)/.test(original) || !original.includes("function launch:OnFrame(")) continue;
    foundLauncher=true;
    const modules=join(src,"Modules");
    if(!(await lstat(modules).catch(()=>null))?.isDirectory()) continue;
    return {launch,original,plugin:join(modules,"RegexileLink.lua")};
  }
  if(foundLauncher) throw new PobLinkError("O Launch.lua do PoB2 foi encontrado, mas a pasta Modules está indisponível.");
  throw new PobLinkError("Não encontrei um Launch.lua reconhecido. Selecione o executável de uma instalação completa do PoB2.");
}

export async function installPobLink(exe:string, asset:string) {
  const {launch,original,plugin}=await detect(exe);
  const moduleText=await source(asset,64*1024);
  const backup=launch+".regexile-original";
  if(original.includes(marker)) {
    const existing=await source(plugin,64*1024).catch(()=>null);
    if (!existing || !original.replace(/\r\n/g,"\n").includes(hook))
      throw new PobLinkError("A instalação já contém outra versão da ponte. Restaure o Launch.lua antes de reinstalar.");
    if (existing!==moduleText) {
      const previous=[existing,existing.replace(/\r\n/g,"\n"),existing.replace(/\r?\n/g,"\r\n")];
      if (!previous.some(text=>createHash("sha256").update(text).digest("hex")===previousLink))
        throw new PobLinkError("Já existe uma ponte local diferente nessa instalação.");
      await replaceFile(plugin,moduleText);
    }
    return;
  }
  const suffix=original.includes("\r\n")?"\r\n":"\n";
  const temporary=launch+".regexile-"+randomUUID()+".tmp";
  let installedModule=false;
  try {
    const existing=await source(plugin,64*1024).catch((error:NodeJS.ErrnoException)=>{
      if(error.code==="ENOENT") return null;
      throw error;
    });
    if(existing===null) {
      await writeFile(plugin,moduleText,{flag:"wx"});
      installedModule=true;
    } else if(existing!==moduleText) {
      throw new PobLinkError("Já existe um arquivo RegexileLink.lua diferente nessa instalação.");
    }
    await writeFile(backup,original,{flag:"wx"}).catch(async (error:NodeJS.ErrnoException)=>{
      if(error.code!=="EEXIST" || await source(backup,256*1024)!==original)
        throw new PobLinkError("Existe um backup diferente do Launch.lua. Confira a instalação antes de instalar a ponte.");
    });
    await writeFile(temporary,original+suffix+suffix+hook.replace(/\n/g,suffix)+suffix,{flag:"wx"});
    if(await source(launch,256*1024)!==original) throw new PobLinkError("O PoB2 atualizou a instalação. Tente de novo.");
    await rename(temporary,launch);
  } catch(error) {
    if(installedModule) await unlink(plugin).catch(()=>{});
    throw error;
  } finally {
    await unlink(temporary).catch(()=>{});
  }
}

async function replaceFile(path:string, text:string) {
  const temp=path+"."+randomUUID()+".tmp";
  try {
    await writeFile(temp,text,{flag:"wx",mode:0o600});
    await rename(temp,path);
  } finally {
    await unlink(temp).catch(()=>{});
  }
}

export async function installBackgroundPob(exe:string,asset:string) {
  await installPobLink(exe,asset);
  await replaceFile(join(await pobDirectory(),"pob-installation.json"),JSON.stringify({executable:exe}));
}

export async function backgroundExecutable() {
  try {
    const config=JSON.parse(await source(join(await pobDirectory(),"pob-installation.json"),8192));
    if (typeof config.executable!=="string") return null;
    return config.executable as string;
  } catch { return null; }
}

export async function verifyBackgroundPob(exe:string,asset:string) {
  const {original,plugin}=await detect(exe);
  if (!original.replace(/\r\n/g,"\n").includes(hook) ||
    await source(plugin,64*1024).catch(()=>null)!==await source(asset,64*1024))
    throw new PobLinkError("Reconecte a instalação do PoB2 em Build para atualizar a ponte.");
}
