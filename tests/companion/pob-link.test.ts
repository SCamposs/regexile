import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test, { type TestContext } from "node:test";
import { deflateSync } from "node:zlib";
import { equippedItems, parsePob } from "../../src/domain/pob";
import { installPobLink } from "../../src/companion/pob-install";
import { refreshFromPob } from "../../src/companion/pob-link";

async function fixture(t:TestContext) {
  const root=await mkdtemp(join(tmpdir(),"regexile-pob-link-"));
  const previous=process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA=root;
  t.after(async ()=>{
    if(previous===undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA=previous;
    await rm(root,{recursive:true,force:true});
  });
  return {root,ticket:join(root,"Regexile","Companion","pob-request.json")};
}

async function connect(ticket:string) {
  for(let retry=0;retry<40;retry++) {
    try {
      const {port,key}=JSON.parse(await readFile(ticket,"utf8"));
      return {endpoint:"http://127.0.0.1:"+port,headers:{Authorization:"Bearer "+key}};
    } catch { await delay(25); }
  }
  throw new Error("No rendezvous");
}

test("PoB bridge allows a single authenticated refresh and cleans up its ticket",async t=>{
  const {ticket}=await fixture(t);
  const pending=refreshFromPob("QA_One",3000);
  const {endpoint,headers}=await connect(ticket);
  assert.equal((await fetch(endpoint+"/request")).status,403);
  assert.deepEqual(await (await fetch(endpoint+"/request",{headers})).json(),{version:1,name:"QA_One"});
  assert.equal((await fetch(endpoint+"/request",{headers})).status,404);
  const snapshot={name:"QA_One",league:"Standard",code:"eJw"};
  assert.equal((await fetch(endpoint+"/reply",{method:"POST",headers,body:JSON.stringify(snapshot)})).status,204);
  assert.deepEqual(await pending,snapshot);
  await assert.rejects(readFile(ticket),{code:"ENOENT"});
});

test("unexpected identity and a missing or closed PoB never return a build",async t=>{
  const {ticket}=await fixture(t);
  const pending=refreshFromPob("QA_One",3000);
  const rejection=assert.rejects(pending,/outro personagem/);
  const {endpoint,headers}=await connect(ticket);
  await fetch(endpoint+"/request",{headers});
  await fetch(endpoint+"/reply",{method:"POST",headers,body:JSON.stringify({name:"QA_Two",league:"Standard",code:"eJw"})});
  await rejection;
  await assert.rejects(refreshFromPob("QA_One",70),/ponte instalada/);
});

test("PoB installer is idempotent and keeps a clean backup",async t=>{
  const {root}=await fixture(t);
  const installation=join(root,"PoB");
  const modules=join(installation,"src","Modules");
  await mkdir(modules,{recursive:true});
  const launcher=join(installation,"src","Launch.lua");
  const exe=join(installation,"Path of Building (PoE2).exe");
  const asset=join(root,"link.lua");
  const original='APP_NAME="Path of Building (PoE2)"\nfunction launch:OnFrame() end\n';
  await writeFile(launcher,original);
  await writeFile(exe,"fixture executable");
  await writeFile(asset,"return {}");
  await installPobLink(exe,asset);
  const patched=await readFile(launcher,"utf8");
  assert.match(patched,/RegexileLink/);
  assert.equal(await readFile(launcher+".regexile-original","utf8"),original);
  await installPobLink(exe,asset);
  assert.equal(await readFile(launcher,"utf8"),patched);
  await assert.rejects(installPobLink(asset,asset),/executável/);
});

test("the PoB2 import and export run on a detached build without changing the open build", {
  skip: !existsSync(".local/engine/host.exe") && "Pinned PoB2 Windows engine required",
},async()=>{
  const result=spawnSync(resolve(".local/engine/host.exe"),[resolve("tests/companion/pob-link-engine.lua")],{
    cwd:resolve(".local/engine/src"),input:await readFile("tests/pob/ice-shot.xml"),
    encoding:"utf8",windowsHide:true,timeout:90_000,
  });
  assert.equal(result.status,0,result.error?.message??result.stderr);
  const xml=Buffer.from(result.stdout.trim(),"base64url");
  const code=deflateSync(xml).toString("base64url");
  const imported=parsePob(code);
  assert.equal(imported.level,42);
  assert.equal(imported.className,"Ranger");
  assert.match(equippedItems(imported).find(e=>e.slot==="Helmet")?.raw??"",/Synthetic Hood/);
});
