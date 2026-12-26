import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { parsePob } from "../../src/domain/pob";
import { itemDetails, installedRunes } from "../../src/companion/item-details";
import { characterCommand, readArtwork, readBuildSnapshot } from "../../src/companion/character-state";
import { artworkRequest, imageIndex, validIcon } from "../../src/companion/item-art";
import { equipment } from "../../src/companion/inspection";
import { pobArtItem } from "../../src/companion/pob-link";

const id="ab".repeat(32);
const art={icon:"https://web.poecdn.com/gen/image/test/hash/Fixture.png",w:2,h:2,id};
const fixture=()=>readFile("tests/pob/ice-shot.xml","utf8");
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9qkAAAAASUVORK5CYII=","base64");

test("only bounded PNGs and exact official image URLs are admissible",()=>{
  assert.ok(validIcon(png));
  const oversized=Buffer.from(png);
  oversized.writeUInt32BE(10000,16);
  for(const invalid of [oversized,png.subarray(0,42),Buffer.from("<svg/>"),Buffer.alloc(262145)]) assert.equal(validIcon(invalid),false);
  for(const icon of ["file:///item.png","https://web.poecdn.com.fake/image/a.png","https://web.poecdn.com/image/../test.png",
    "https://web.poecdn.com/image/a.svg",art.icon+"?session=abc"]) assert.equal(pobArtItem.safeParse({...art,icon}).success,false);
});

test("runes are read from the item before placeholder controls, respecting empty slots and bonded effects",async()=>{
  const build=parsePob((await fixture()).replace("Evasion: 21","Evasion: 21\nRune: None\nRune: Tecrod's Gaze"));
  assert.deepEqual(installedRunes(build,"Helmet"),[{socket:"Helmet Rune 2",name:"Tecrod's Gaze"}]);
  const details=itemDetails({modRanges:[],raw:"Rarity: Rare\nTest Wand\nWand\nImplicits: 2\n{enchant}{rune}Bonded: Gain Mana\nGrants Skill: Level 1 Spark\n{prefix}{range:1}+(4-7) to maximum Mana"});
  assert.ok(details.modifiers[0].conditional);
  assert.deepEqual(details.modifiers[2].categories,["prefix","range:1"]);
});

test("exact image identity, local cache, revision binding, disable and legacy reimport",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"regexile-art-test-"));
  const original=process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA=dir;
  t.after(async()=>{
    if(original===undefined)delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA=original;
    await rm(dir,{recursive:true,force:true});
  });
  let calls=0;
  t.mock.method(globalThis,"fetch",async(url:string,opts:RequestInit)=>{
    assert.equal(url,art.icon);
    assert.equal(opts.redirect,"error");
    assert.equal(opts.credentials,"omit");
    calls++;
    return new Response(new Uint8Array(png),{headers:{"Content-Type":"image/png"}});
  });
  const {activeId:profileId}=await characterCommand({action:"characterCreate",label:"Synthetic"});
  await characterCommand({action:"characterPobLink",profileId,name:"Synthetic"});
  const text=(await fixture()).replace("Evasion: 21","Unique ID: "+id+"\nEvasion: 21");
  const input={action:"characterPobImport",profileId,name:"Synthetic",text};
  const {active}=await characterCommand({...input,art:[art]});
  assert.ok(active);
  assert.ok(!JSON.stringify(active).includes("web.poecdn.com"));
  const scope={profileId:active.id,effectiveRevision:active.effectiveRevision};
  const before=await readBuildSnapshot(active.id);
  const list=await equipment(scope);
  const ref=list.items.find(e=>e.slot==="Helmet")?.art;
  assert.ok(ref);
  assert.equal(list.items.filter(e=>e.art).length,1);
  assert.ok(!ref.src);
  const request={action:"build.art",...scope,key:ref.key};
  assert.deepEqual(await artworkRequest({...request,key:"c".repeat(64)}),{ok:true});
  await assert.rejects(artworkRequest({...request,key:art.icon}));
  assert.equal(calls,0);
  const first=await artworkRequest(request);
  assert.ok("src" in first && first.src?.startsWith("data:image/png;base64,"));
  assert.deepEqual(await artworkRequest(request),first);
  assert.equal(calls,1);
  assert.equal((await equipment(scope)).items.find(e=>e.slot==="Helmet")?.art?.src,first.src);
  await characterCommand({action:"build.artPreference",...scope,enabled:false});
  assert.deepEqual(await artworkRequest(request),{ok:true});
  assert.equal((await equipment(scope)).items.some(e=>e.art),false);
  await assert.rejects(artworkRequest({...request,effectiveRevision:randomUUID()}));
  await characterCommand({action:"build.artPreference",...scope,enabled:true});
  assert.deepEqual(await readBuildSnapshot(active.id),before);
  const next=await characterCommand(input);
  await assert.rejects(artworkRequest(request));
  assert.equal((await equipment({profileId:next.active?.id})).items.some(e=>e.art),false);
  assert.equal(calls,1);
});

test("fallback does not guess by rare name, duplicate unique or variant",async()=>{
  const build=parsePob(await fixture());
  const raw="Rarity: Unique\nTest Hood\nShabby Hood\nUnique ID: "+id;
  build.items[0].raw=raw;
  const index=imageIndex(build,[art]);
  assert.ok(await index.candidate(raw));
  assert.equal(await index.candidate(raw.replace("Unique","Rare")),undefined);
  assert.equal(await index.candidate(raw+"\nSelected Variant: 2"),undefined);
  const other="cd".repeat(32);
  build.items[1].raw=raw.replace(id,other);
  const ambiguous=imageIndex(build,[art,{...art,id:other,icon:art.icon.replace("Fixture","Second")}]);
  assert.equal(await ambiguous.candidate(raw),undefined);
});

test("legacy artwork needs a matching PoB character and item, respects opt-out and never changes the snapshot",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"regexile-old-art-"));
  const original=process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA=dir;
  t.after(async()=>{
    if(original===undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA=original;
    await rm(dir,{recursive:true,force:true});
  });
  const {activeId:profileId}=await characterCommand({action:"characterCreate",label:"Synthetic"});
  await characterCommand({action:"characterPobLink",profileId,name:"Synthetic"});
  const text=(await fixture()).replace("Evasion: 21","Unique ID: "+id+"\nEvasion: 21");
  const {active}=await characterCommand({action:"characterPobImport",profileId,name:"Synthetic",text});
  assert.ok(active);
  const scope={profileId:active.id,effectiveRevision:active.effectiveRevision};
  const companion=join(dir,"Regexile","Companion");
  const file=join(companion,"characters.json");
  const before=await readFile(file);
  const executable=join(dir,"Path of Building-PoE2.exe");
  await mkdir(join(dir,"Modules"));
  await writeFile(executable,"fixture");
  await writeFile(join(dir,"Launch.lua"),"-- Path of Building (PoE2)\nfunction launch:OnFrame() end");
  await writeFile(join(companion,"pob-installation.json"),JSON.stringify({executable}));
  const path=join(dir,"poe_api_response.json");
  const response=(name:string,items:unknown[])=>writeFile(path,JSON.stringify({character:{name,equipment:items,jewels:[]}}));
  const records=async()=>(await readArtwork(active.id,active.effectiveRevision)).records;
  await response("Other",[art]);
  assert.deepEqual(await records(),[]);
  await response("Synthetic",[{...art,id:"ff".repeat(32)},{...art,icon:"https://example.org/invalid.png"}]);
  assert.deepEqual(await records(),[]);
  await response("Synthetic",[{...art,irrelevant:"discarded",socketedItems:[{...art,id:"cd".repeat(32),socket:0,baseType:"Test Rune"}]}]);
  const recovered=await records();
  assert.equal(recovered.length,2);
  assert.deepEqual(recovered[0],art);
  assert.equal(recovered[1].parentId,id);
  assert.equal((await equipment(scope)).items.filter(e=>e.art).length,1);
  assert.deepEqual(await readFile(file),before);
  await characterCommand({action:"build.artPreference",...scope,enabled:false});
  assert.deepEqual(await records(),[]);
  await characterCommand({action:"build.artPreference",...scope,enabled:true});
  await writeFile(path,"{");
  assert.deepEqual(await records(),[]);
});
