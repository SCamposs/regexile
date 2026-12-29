import { createHash, randomUUID } from "node:crypto";
import { lstat, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join } from "node:path";
import { cleanArt, pobDirectory, PobLinkError, refreshFromPob, type PobArt } from "./pob-link";

const marker = "-- BEGIN REGEXILE POB2 LINK";
const launcherLimit = 256 * 1024;
// Only migrate exact shipped modules. A local customization needs user review.
const previousLinks = new Set([
  "e82eb9023c9b8efbb26bfb5e68722030eff6da7225961eee29a7ec2919538ac2",
  "603c774f90417a65699fbdd06b2067f92040404621eff3aee74cdc8c44879dcf",
  "afc89c2da5d066edae73c9a7f9cf2cfd5f2020da488aea572fb41e3c1cf10aa5", // 1.0–1.6
]);
function knownPreviousLink(text:string) {
  return previousLinks.has(createHash("sha256").update(text.replace(/\r\n/g,"\n")).digest("hex"));
}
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

// The Companion and PoB2 may have been installed from different Windows checkouts.
function sameBridge(existing:string|null, packaged:string) {
  return existing!==null && existing.replace(/\r\n/g,"\n")===packaged.replace(/\r\n/g,"\n");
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
    const original=await source(launch,launcherLimit).catch(()=>null);
    if(!original || !/Path of Building \(PoE2\)/.test(original) || !original.includes("function launch:OnFrame(")) continue;
    foundLauncher=true;
    const modules=join(src,"Modules");
    if(!(await lstat(modules).catch(()=>null))?.isDirectory()) continue;
    return {launch,original,plugin:join(modules,"RegexileLink.lua")};
  }
  if(foundLauncher) throw new PobLinkError("O Launch.lua do PoB2 foi encontrado, mas a pasta Modules está indisponível.");
  throw new PobLinkError("Não encontrei um Launch.lua reconhecido. Selecione o executável de uma instalação completa do PoB2.");
}

async function saveLauncherBackup(backup:string, original:string) {
  async function save(path:string) {
    try {
      await writeFile(path,original,{flag:"wx"});
      return true;
    } catch(error) {
      if((error as NodeJS.ErrnoException).code!=="EEXIST") throw error;
      return await source(path,launcherLimit)===original;
    }
  }

  if(await save(backup)) return;
  // PoB2 updates can replace Launch.lua while leaving the earlier backup in place.
  const hash = createHash("sha256").update(original).digest("hex");
  if(!await save(`${backup}-${hash}`))
    throw new PobLinkError("O backup desta versão do Launch.lua está diferente. Confira os arquivos da instalação do PoB2.");
}

export async function installPobLink(exe:string, asset:string) {
  const {launch,original,plugin}=await detect(exe);
  const moduleText=await source(asset,64*1024);
  const backup=launch+".regexile-original";
  if(original.includes(marker)) {
    const existing=await source(plugin,64*1024).catch(()=>null);
    if (!existing || !original.replace(/\r\n/g,"\n").includes(hook))
      throw new PobLinkError("A instalação já contém outra versão da ponte. Restaure o Launch.lua antes de reinstalar.");
    if (!sameBridge(existing,moduleText)) {
      if (!knownPreviousLink(existing))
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
    } else if(!sameBridge(existing,moduleText)) {
      if(!knownPreviousLink(existing)) throw new PobLinkError("Já existe um arquivo RegexileLink.lua diferente nessa instalação.");
      await replaceFile(plugin,moduleText);
    }
    await saveLauncherBackup(backup,original);
    await writeFile(temporary,original+suffix+suffix+hook.replace(/\n/g,suffix)+suffix,{flag:"wx"});
    if(await source(launch,launcherLimit)!==original) throw new PobLinkError("O PoB2 atualizou a instalação. Tente de novo.");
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

// Pre-1.7 imports kept the equipment IDs but not their artwork. PoB2 may
// still have that character's last API response beside its executable.
// Do not start PoB, refresh the character or accept a path from the renderer.
export async function previousPobArt(name:string,ids:Set<string>):Promise<PobArt> {
  if(!ids.size) return [];
  try {
    const exe=await backgroundExecutable();
    if(!exe) return [];
    const {launch}=await detect(exe);
    const raw=await source(join(dirname(launch),"poe_api_response.json"),2*1024*1024);
    const character=JSON.parse(raw)?.character;
    if(character?.name!==name || !Array.isArray(character.equipment) || !Array.isArray(character.jewels)) return [];
    const entries:unknown[]=[];
    for(const item of [...character.equipment,...character.jewels].slice(0,96)){
      if(!ids.has(item?.id)) continue;
      const {id,icon,w,h}=item;
      entries.push({id,icon,w,h});
      if(!Array.isArray(item.socketedItems)) continue;
      for(const rune of item.socketedItems.slice(0,32)){
        if(!rune) continue;
        entries.push({id:rune.id,icon:rune.icon,w:rune.w,h:rune.h,
          parentId:id,socket:rune.socket,socketBase:rune.baseType});
      }
    }
    return cleanArt(entries)??[];
  } catch {
    // Missing, partially written or unrecognised files leave the vectors in place.
    return [];
  }
}

export async function verifyBackgroundPob(exe:string,asset:string,upgradeKnown=false) {
  const {original,plugin}=await detect(exe);
  if(original.replace(/\r\n/g,"\n").includes(hook)) {
    const installed=await source(plugin,64*1024).catch(()=>null);
    const packaged=await source(asset,64*1024);
    if(sameBridge(installed,packaged)) return;
    if(upgradeKnown && installed && knownPreviousLink(installed)) {
      await replaceFile(plugin,packaged).catch(()=>{throw new PobLinkError("Reconecte a instalação em Ajustes → PoB2 para atualizar a ponte.");});
      return;
    }
  }
  throw new PobLinkError("Reconecte a instalação em Ajustes → PoB2 para atualizar a ponte.");
}

export async function refreshManagedPob(name:string, {interactive, signal, includeArt=true}: {interactive:boolean; signal?:AbortSignal; includeArt?:boolean}) {
  const directory=join(__dirname,"pob");
  if(process.platform==="linux") {
    return refreshFromPob(name,interactive ? 105_000 : 40_000,{
      linux:true,helper:join(directory,"pob.py"),interactive,signal,includeArt,
    });
  }
  const executable=await backgroundExecutable();
  if(!executable) throw new PobLinkError("Conecte uma instalação do PoB2 para importar.");
  await verifyBackgroundPob(executable,join(directory,"regexile-link.lua"),true);
  return refreshFromPob(name,interactive ? 105_000 : 40_000,{
    helper:join(directory,"background.exe"),executable,interactive,signal,includeArt,
  });
}
