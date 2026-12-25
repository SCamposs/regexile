import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { join, isAbsolute } from "node:path";
import { z } from "zod";
import { parsePob, type PobBuild } from "../domain/pob";
import { itemFacts } from "../domain/items";
import { readArtwork, readBuildSnapshot } from "./character-state";
import { pobArtItem, type PobArt } from "./pob-link";

type Entry=PobArt[number];
export type ImageRef={key:string; w:number; h:number; src?:string};
const digest=(icon:string)=>createHash("sha256").update(icon).digest("hex");
const maxFile=256*1024, maxCache=32*1024*1024, ttl=30*86400000;
const keyPattern=/^[0-9a-f]{64}$/;
const pngHeader=Buffer.from("89504e470d0a1a0a0000000d49484452","hex");
const pngEnd=Buffer.from("0000000049454e44ae426082","hex");
const dataUri=(data:Buffer)=>"data:image/png;base64,"+data.toString("base64");

// WebView2 decodes only static bounded PNGs. No URLs from XML, pasted text or the renderer.
export function validIcon(data:Buffer) {
  if(data.length<57 || data.length>maxFile || !data.subarray(0,16).equals(pngHeader) ||
     !data.subarray(-12).equals(pngEnd)) return false;
  const w=data.readUInt32BE(16),h=data.readUInt32BE(20);
  if(!w || !h || w>1024 || h>1024) return false;
  let pixels=false;
  for(let p=8;p<data.length;){
    if(p+12>data.length) return false;
    const size=data.readUInt32BE(p),type=data.toString("ascii",p+4,p+8);
    if(p+12+size>data.length || type==="acTL" || (p>8 && type==="IHDR")) return false;
    if(type==="IDAT" && size) pixels=true;
    if(type==="IEND") return pixels && p+12===data.length;
    p+=size+12;
  }
  return false;
}

async function cacheDirectory() {
  const local=process.env.LOCALAPPDATA;
  if(!local || !isAbsolute(local) || /^[\\/]{2}/.test(local)) throw new Error("Local only");
  let path=local;
  for(const name of ["","Regexile","Companion","item-art-v1"]){
    path=join(path,name);
    if(name==="item-art-v1") await mkdir(path,{mode:0o700}).catch((e:NodeJS.ErrnoException)=>{if(e.code!=="EEXIST") throw e;});
    if(!(await lstat(path)).isDirectory()) throw new Error("Unsafe cache");
  }
  return path;
}

async function cached(key:string) {
  try {
    const path=join(await cacheDirectory(),key+".png");
    const info=await lstat(path);
    if(!info.isFile()||info.nlink!==1||info.size>maxFile||Date.now()-info.mtimeMs>ttl) return;
    const data=await readFile(path);
    if(validIcon(data)) return dataUri(data);
  }catch { /* A missing or inaccessible cache must never block inspection. */ }
}

async function save(key:string,bytes:Buffer) {
  const dir=await cacheDirectory();
  const tmp=join(dir,randomUUID()+".part");
  try {
    await writeFile(tmp,bytes,{flag:"wx",mode:0o600});
    await rename(tmp,join(dir,key+".png"));
  } finally { await unlink(tmp).catch(()=>{}); }
  const entries=[];
  for(const file of await readdir(dir)){
    if(!/^[a-f0-9]{64}\.png$/.test(file)) continue;
    const path=join(dir,file);
    const st=await lstat(path).catch(()=>null);
    if(st?.isFile() && st.nlink===1) entries.push({path,size:st.size,time:st.mtimeMs});
  }
  let total=0;
  for(const e of entries.sort((a,b)=>b.time-a.time)){
    total+=e.size;
    if(total>maxCache || Date.now()-e.time>ttl) await unlink(e.path).catch(()=>{});
  }
}

async function download(record:Entry) {
  const {icon}=pobArtItem.parse(record);
  const res=await fetch(icon,{redirect:"error",credentials:"omit",signal:AbortSignal.timeout(6500),
    headers:{Accept:"image/png","User-Agent":"RegexileCompanion/1.7 (+https://github.com/SCamposs/regexile)"}});
  if(res.status!==200 || !/^image\/png(?:;|$)/i.test(res.headers.get("content-type")??"") ||
     Number(res.headers.get("content-length"))>maxFile || !res.body){
    await res.body?.cancel();
    return;
  }
  const chunks:Uint8Array[]=[];
  let size=0;
  const reader=res.body.getReader();
  for(;;){
    const {value,done}=await reader.read();
    if(done) break;
    size+=value.byteLength;
    if(size>maxFile){ await reader.cancel();return; }
    chunks.push(value);
  }
  const bytes=Buffer.concat(chunks);
  if(!validIcon(bytes)) return;
  if(!/no-store/i.test(res.headers.get("cache-control")??"")) await save(digest(icon),bytes).catch(()=>{});
  return dataUri(bytes);
}

function idOf(raw:string) {
  const ids=[...raw.matchAll(/^Unique ID:\s*([a-f0-9]{64})\s*$/gim)];
  return ids.length===1?ids[0][1]:undefined;
}

type Target={name?:string|null;base?:string|null;rarity?:string|null};
export function imageIndex(build:PobBuild,records:PobArt) {
  const index=new Map(records.map(r=>[r.id,r]));
  const unique=new Map<string,Entry|null>();
  const identity=(target:Target)=>target.name && target.base && /^unique$/i.test(target.rarity??"")
    ? JSON.stringify([target.name,target.base]):undefined;
  const variant=/^(?:(?:Selected |Base )*Variant|Selected Version|Version)(?: \d+)?:/im;
  for(const item of build.items){
    const id=idOf(item.raw);
    const record=id && index.get(id);
    const key=identity(itemFacts(item.raw));
    if(!key || !record) continue;
    const old=unique.get(key);
    unique.set(key,variant.test(item.raw) || old===null || old && old.icon!==record.icon ? null : record);
  }
  let remaining=3*1024*1024;
  async function describe(record?:Entry|null):Promise<ImageRef|undefined>{
    if(!record) return;
    const {w,h}=record,key=digest(record.icon);
    const src=await cached(key);
    if(src && remaining>=src.length){ remaining-=src.length;return {key,w,h,src}; }
    return {key,w,h};
  }
  return {
    equipped(raw:string){return describe(index.get(idOf(raw)??""));},
    target(facts:Target){return describe(unique.get(identity(facts)??""));},
    candidate(raw:string){return variant.test(raw)?undefined:describe(unique.get(identity(itemFacts(raw))??""));},
    rune(raw:string,name:string,socket:string) {
      const id=idOf(raw);
      if(!id) return;
      const pool=records.filter(e=>e.parentId===id && e.socketBase===name);
      const number=Number(socket.split(" ").at(-1))-1;
      return describe(pool.find(e=>e.socket===number)??(pool.length===1?pool[0]:null));
    },
  };
}

const scope={profileId:z.uuid(),effectiveRevision:z.uuid()};
const request=z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("build.art"),...scope,key:z.string().regex(keyPattern)}),
  z.strictObject({action:z.literal("build.artLookup"),...scope,raw:z.string().max(8192)}),
]);
export async function artworkRequest(payload:unknown) {
  const input=request.parse(payload);
  const {profileId,effectiveRevision}=input;
  const {records}=await readArtwork(profileId,effectiveRevision);
  if(!records.length) return {ok:true};
  if(input.action==="build.artLookup"){
    const snapshot=await readBuildSnapshot(profileId,undefined,effectiveRevision);
    return {ok:true,art:await imageIndex(parsePob(snapshot.input),records).candidate(input.raw)};
  }
  const record=records.find(r=>digest(r.icon)===input.key);
  if(!record) return {ok:true};
  const src=await cached(input.key)??await download(record).catch(()=>undefined);
  if(!src || !(await readArtwork(profileId,effectiveRevision)).enabled) return {ok:true};
  return {ok:true,src};
}
