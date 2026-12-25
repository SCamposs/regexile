import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test, { type TestContext } from "node:test";
import { deflateSync } from "node:zlib";
import { equippedItems, parsePob } from "../../src/domain/pob";
import { installPobLink, verifyBackgroundPob } from "../../src/companion/pob-install";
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

test("cancelling an import closes only its own background worker and clears the ticket",async t=>{
  const {root}=await fixture(t);
  const ticket=join(root,"Regexile","Companion","pob-background-request.json");
  const executable=join(root,"pob.cjs");
  await writeFile(executable,"setInterval(()=>{},5000)");
  const controller=new AbortController();
  const pending=refreshFromPob("QA_One",5000,{helper:process.execPath,executable,signal:controller.signal});
  const {endpoint,headers}=await connect(ticket);
  assert.equal((await fetch(endpoint+"/request",{headers})).status,200);
  controller.abort();
  await assert.rejects(pending,/cancelada/);
  await assert.rejects(readFile(ticket),{code:"ENOENT"});
  await assert.rejects(fetch(endpoint+"/request",{headers}));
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
  const asset=join(root,"link.lua");
  const original='APP_NAME="Path of Building (PoE2)"\nfunction launch:OnFrame() end\n';
  await writeFile(asset,"return {}");
  for(const {label,programParent,exeParent} of [
    {label:"installed",programParent:".",exeParent:"."},
    {label:"unpacked-source",programParent:"src",exeParent:"."},
    {label:"source-with-runtime",programParent:"src",exeParent:"runtime"},
  ]) {
    await t.test(label,async()=>{
      const base=join(installation,label);
      const program=join(base,programParent);
      const modules=join(program,"Modules");
      const launcher=join(program,"Launch.lua");
      const exe=join(base,exeParent,"Path of Building-PoE2.exe");
      await mkdir(modules,{recursive:true});
      await mkdir(join(base,exeParent),{recursive:true});
      await writeFile(launcher,original);
      await writeFile(exe,"fixture executable");
      await installPobLink(exe,asset);
      const patched=await readFile(launcher,"utf8");
      assert.match(patched,/RegexileLink/);
      assert.equal(await readFile(launcher+".regexile-original","utf8"),original);
      assert.equal(await readFile(join(modules,"RegexileLink.lua"),"utf8"),"return {}");
      await installPobLink(exe,asset);
      assert.equal(await readFile(launcher,"utf8"),patched);
    });
  }
  await assert.rejects(installPobLink(asset,asset),/executável/);
});

for(const [from,to] of [["\n","\r\n"],["\r\n","\n"]]) {
  test(`Companion upgrade preserves the bridge across ${from.length===1?"LF to CRLF":"CRLF to LF"} changes`,async t=>{
    const {root}=await fixture(t);
    const exe=join(root,"Path of Building-PoE2.exe");
    const launcher=join(root,"Launch.lua");
    const plugin=join(root,"Modules","RegexileLink.lua");
    const asset=join(root,"link.lua");
    const original='APP_NAME="Path of Building (PoE2)"\nfunction launch:OnFrame() end\n';
    const lua=await readFile("desktop/pob/regexile-link.lua","utf8");
    const installed=lua.replace(/\r?\n/g,from);
    await mkdir(join(root,"Modules"));
    await writeFile(exe,"fixture executable");
    await writeFile(launcher,original);
    await writeFile(asset,installed);
    await installPobLink(exe,asset);
    const patched=await readFile(launcher,"utf8");
    await writeFile(asset,lua.replace(/\r?\n/g,to));
    await verifyBackgroundPob(exe,asset);
    await installPobLink(exe,asset);
    assert.equal(await readFile(launcher,"utf8"),patched);
    await writeFile(launcher,original);
    await installPobLink(exe,asset);
    await verifyBackgroundPob(exe,asset);
    assert.equal(await readFile(plugin,"utf8"),installed);
    assert.equal(await readFile(launcher+".regexile-original","utf8"),original);
    const modified="-- custom\n"+installed;
    await writeFile(plugin,modified);
    await assert.rejects(verifyBackgroundPob(exe,asset),/Reconecte/);
    await assert.rejects(installPobLink(exe,asset),/ponte local diferente/);
    await writeFile(launcher,original);
    await assert.rejects(installPobLink(exe,asset),/RegexileLink.lua diferente/);
    assert.equal(await readFile(plugin,"utf8"),modified);
    assert.equal(await readFile(launcher,"utf8"),original);
  });
}

test("reconnecting an updated PoB2 backs up the new launcher and preserves the earlier backup", async t=>{
  const {root}=await fixture(t);
  const launcher=join(root,"Launch.lua");
  const backup=launcher+".regexile-original";
  const exe=join(root,"Path of Building-PoE2.exe");
  const asset=join(root,"link.lua");
  const original='APP_NAME="Path of Building (PoE2)"\r\nfunction launch:OnFrame() end\r\n';
  const updated=original+"-- Updated launcher\r\n";
  await mkdir(join(root,"Modules"));
  await writeFile(exe,"fixture executable");
  await writeFile(asset,"return {}");
  await writeFile(launcher,original);
  await installPobLink(exe,asset);

  await writeFile(launcher,updated);
  await installPobLink(exe,asset);
  const patched=await readFile(launcher,"utf8");
  assert.ok(patched.startsWith(updated));
  assert.match(patched,/BEGIN REGEXILE POB2 LINK/);
  assert.equal(await readFile(backup,"utf8"),original);
  const versioned=await readdir(root).then(names=>names.filter(name=>name.startsWith("Launch.lua.regexile-original-")));
  assert.equal(versioned.length,1);
  assert.equal(await readFile(join(root,versioned[0]),"utf8"),updated);

  await writeFile(launcher,updated);
  await installPobLink(exe,asset);
  assert.equal(await readFile(launcher,"utf8"),patched);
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
