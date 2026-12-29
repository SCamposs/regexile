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
import { pobArtItem, refreshFromPob } from "../../src/companion/pob-link";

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

const helmet={id:"a1".repeat(32),icon:"https://web.poecdn.com/gen/image/fixture/The%20Auspex.png",w:2,h:2};
test("item art accepts only exact CDN paths, bounded dimensions and item identities",()=>{
  assert.ok(pobArtItem.safeParse(helmet).success);
  assert.ok(pobArtItem.safeParse({...helmet,icon:"https://web.poecdn.com/image/Art/2DItems/Rune.png?w=1&h=1&scale=1"}).success);
  for(const icon of [
    "https://web.poecdn.com.example/image/item.png", "https://web.poecdn.com@evil.test/image/item.png",
    "http://web.poecdn.com/image/item.png","https://web.poecdn.com/image/../api/item.png",
    "https://web.poecdn.com/image/%2E%2E/private.png","https://web.poecdn.com/image/item.svg",
    "https://web.poecdn.com/image/item.png?token=secret","https://web.poecdn.com/image/x.png#fragment",
  ]) assert.equal(pobArtItem.safeParse({...helmet,icon}).success,false);
  const parentId="cd".repeat(32);
  assert.ok(pobArtItem.safeParse({...helmet,parentId,socket:0,socketBase:"Iron Rune"}).success);
  for(const override of [{w:0},{w:5},{h:1.5},{id:"a".repeat(63)},{raw:"unknown"},
    {socketBase:"Iron Rune"},{parentId},{socket:1},{socket:1,parentId:helmet.id},{parentId,socket:-1},
    {parentId,socket:0,socketBase:"Iron Rune\nSecret"},{parentId,socket:32}])
    assert.equal(pobArtItem.safeParse({...helmet,...override}).success,false);
});

test("metadata handshake tolerates old peers, skips bad and conflicting images and never changes build code", async t=>{
  const {root}=await fixture(t);
  const ticket=join(root,"Regexile","Companion","pob-background-request.json");
  const executable=join(root,"pob.cjs");
  await writeFile(executable,"setInterval(()=>{},5000)");
  const jewel={...helmet,id:"cc".repeat(32),w:1,h:1};
  const snapshot={name:"QA_One",league:"Standard",code:"eJw"};
  async function receive(includeArt:boolean,art?:unknown) {
    const pending=refreshFromPob("QA_One",5000,{helper:process.execPath,executable,includeArt});
    const {endpoint,headers}=await connect(ticket);
    const request=await (await fetch(endpoint+"/request",{headers})).json();
    assert.equal(request.art,includeArt||undefined);
    const result=await fetch(endpoint+"/reply",{method:"POST",headers,body:JSON.stringify({...snapshot,art})});
    assert.equal(result.status,204);
    return pending;
  }
  assert.deepEqual(await receive(true,[helmet,jewel,{...helmet,w:0},helmet]),{...snapshot,art:[helmet,jewel]});
  assert.deepEqual(await receive(true,[helmet,{...helmet,w:1},jewel]),{...snapshot,art:[jewel]});
  assert.deepEqual(await receive(true),snapshot);
  assert.deepEqual(await receive(true,Array(97).fill(helmet)),snapshot);
  assert.deepEqual(await receive(false,[helmet]),snapshot);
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

test("the installed 1.5.4 / 1.6 bridge migrates with Windows line endings and after a PoB update",async t=>{
  const old=spawnSync("git",["show","companion-v1.6.0:desktop/pob/regexile-link.lua"],{encoding:"utf8",windowsHide:true});
  if(old.status!==0) return t.skip("Requires a checkout with companion-v1.6.0");
  const {root}=await fixture(t);
  const exe=join(root,"Path of Building-PoE2.exe");
  const launcher=join(root,"Launch.lua");
  const plugin=join(root,"Modules","RegexileLink.lua");
  const original='APP_NAME="Path of Building (PoE2)"\nfunction launch:OnFrame() end\n';
  const asset=resolve("desktop/pob/regexile-link.lua");
  const previous=old.stdout.replace(/\r?\n/g,"\r\n");
  await mkdir(join(root,"Modules"));
  await writeFile(exe,"fixture executable");
  await writeFile(launcher,original);
  await installPobLink(exe,asset);
  const hooked=await readFile(launcher,"utf8");
  await writeFile(plugin,previous);
  await verifyBackgroundPob(exe,asset,true);
  assert.equal(await readFile(plugin,"utf8"),await readFile(asset,"utf8"));
  assert.equal(await readFile(launcher,"utf8"),hooked);
  await writeFile(plugin,"-- user change\n"+previous);
  await assert.rejects(verifyBackgroundPob(exe,asset,true),/Reconecte/);
  assert.equal(await readFile(plugin,"utf8"),"-- user change\n"+previous);
  await writeFile(plugin,previous);
  await writeFile(launcher,original);
  await installPobLink(exe,asset);
  await verifyBackgroundPob(exe,asset);
  assert.equal(await readFile(launcher+".regexile-original","utf8"),original);
});

for(const engine of [".local/engine",".local/engine-desktop"]) test(`the native ${engine} export includes item IDs and keeps the open build unchanged`, {
  skip: !existsSync(engine+"/host.exe") && "Pinned PoB2 Windows engine required",
},async()=>{
  const result=spawnSync(resolve(engine+"/host.exe"),[resolve("tests/companion/pob-link-engine.lua")],{
    cwd:resolve(engine+"/src"),input:await readFile("tests/pob/ice-shot.xml"),
    encoding:"utf8",windowsHide:true,timeout:90_000,
  });
  assert.equal(result.status,0,result.error?.message??result.stderr);
  const xml=Buffer.from(result.stdout.trim(),"base64url");
  assert.equal(xml.includes("web.poecdn.com"),false);
  assert.ok(xml.includes("Unique ID: "+helmet.id));
  assert.equal(xml.includes("bc".repeat(32)),false);
  assert.ok(xml.includes("Rune: Iron Rune"));
  const code=deflateSync(xml).toString("base64url");
  const imported=parsePob(code);
  assert.equal(imported.level,42);
  assert.equal(imported.className,"Ranger");
  assert.match(equippedItems(imported).find(e=>e.slot==="Helmet")?.raw??"",/Synthetic Hood/);
});

test("Linux uses an isolated child environment and closes the worker pipe on cancellation",
  {skip:process.platform!=="linux"},async t=>{
  const {root}=await fixture(t);
  const helper=join(root,"peer.py");
  await writeFile(helper,`import os, pathlib, sys
folder = pathlib.Path(os.environ["XDG_DATA_HOME"])
assert "LOCALAPPDATA" not in os.environ
assert len(os.environ["REGEXILE_POB_BACKGROUND"]) == 64
assert int(os.environ["REGEXILE_POB_PORT"]) > 1024
(folder / "ready").touch()
sys.stdin.read()
(folder / "closed").touch()
`);
  const controller=new AbortController();
  const pending=refreshFromPob("QA_One",5000,{linux:true,helper,signal:controller.signal});
  const stopped=assert.rejects(pending,/cancelada/);
  for(let i=0;i<100 && !existsSync(join(root,"ready"));i++) await delay(20);
  controller.abort();
  await stopped;
  assert.ok(existsSync(join(root,"ready")));
  assert.ok(!existsSync(join(root,"Regexile","Companion","pob-background-request.json")));
  for(let i=0;i<100 && !existsSync(join(root,"closed"));i++) await delay(20);
  assert.ok(existsSync(join(root,"closed")));
});
