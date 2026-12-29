import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { analysisAccess, characterCommand, readBuildSnapshot, readCharacterForMcp } from "../../src/companion/character-state";
import { parsePob } from "../../src/domain/pob";

async function env(t:TestContext){
  const root=await mkdtemp(join(tmpdir(),"regexile-characters-"));
  const old=process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA=root;
  t.after(async()=>{
    if(old===undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA=old;
    await rm(root,{recursive:true,force:true});
  });
  return join(root,"Regexile","Companion","characters.json");
}

const item="Item Class: Boots\r\nRarity: Rare\r\nNew Boots\r\nRawhide Boots\r\n--------\r\nItem Level: 20\r\n--------\r\n+10 to maximum Life";

test("approved MCP exposes candidates and revokes access immediately",async t=>{
  const file=await env(t);
  assert.deepEqual(await readCharacterForMcp(),{game:"PoE2",access:"disabled",character:null});
  const profile=await characterCommand({action:"characterCreate",label:"QA_One"});
  const candidate=await characterCommand({action:"characterItem",profileId:profile.activeId,raw:item});
  assert.equal(candidate.active?.candidates.length,1);
  assert.equal(candidate.active?.candidates[0].source,"clipboard");
  const receipt=await readFile(file,"utf8");
  assert.doesNotMatch(receipt,/cannot be persisted|account note|Item Class:/);
  await characterCommand({action:"characterAccess",enabled:true});
  const result=await readCharacterForMcp();
  assert.equal(result.character?.candidates[0].label,"New Boots");
  assert.doesNotMatch(JSON.stringify(result),/observedName|profiles|activeId/);
  await characterCommand({action:"characterAccess",enabled:false});
  assert.deepEqual(await readCharacterForMcp(),{game:"PoE2",access:"disabled",character:null});
});

test("PoB snapshot stays private and corrupt storage never grants access",async t=>{
  const file=await env(t);
  const profile=(await characterCommand({action:"characterCreate",label:"QA_One"})).activeId!;
  const input=await readFile(new URL("../pob/ice-shot.xml",import.meta.url),"utf8");
  const reference=await characterCommand({action:"characterImport",profileId:profile,text:input});
  assert.equal(reference.active?.reference?.source,"pob");
  assert.ok(reference.active?.reference?.equipment.length);
  assert.match(reference.active?.reference?.sheet??"",/Deadeye/i);
  const data=await readFile(file,"utf8");
  assert.doesNotMatch(data,/<PathOfBuilding|<Notes>|Character Name:/);
  assert.equal("buildInput" in reference.active!,false);
  const snapshot=await readBuildSnapshot(profile,reference.active!.reference!.capturedAt);
  const build=parsePob(snapshot.input);
  assert.equal(build.level,44);
  assert.doesNotMatch(build.original,/<Notes>|<Import/);
  await assert.rejects(readBuildSnapshot(profile,"2020-01-01T00:00:00.000Z"),/foi atualizada/);
  await assert.rejects(characterCommand({action:"characterImport",profileId:profile,text:"invalid"}),/arquivo XML/);
  assert.deepEqual(await readBuildSnapshot(profile),snapshot);
  await characterCommand({action:"characterAccess",enabled:true});
  const shared=await readCharacterForMcp();
  assert.ok(shared.character);
  assert.equal("buildInput" in shared.character,false);
  await writeFile(file,'{"version":2,"accessEnabled":true}');
  assert.deepEqual(await readCharacterForMcp(),{game:"PoE2",access:"unavailable",character:null});
  await assert.rejects(characterCommand({action:"characterAccess",enabled:true}),/indisponível/);
});

test("racing writes preserve profiles and a changed profile revokes prior opt-in",async t=>{
  await env(t);
  await Promise.all([
    characterCommand({action:"characterCreate",label:"A1"}),
    characterCommand({action:"characterCreate",label:"A2"}),
  ]);
  const read=await characterCommand({action:"characterState"});
  assert.deepEqual(read.profiles.map(p=>p.label).sort(),["A1","A2"]);
  assert.equal(read.accessEnabled,false);
  await characterCommand({action:"characterAccess",enabled:true});
  assert.equal((await characterCommand({action:"characterSelect",id:read.activeId})).accessEnabled,true);
  const other=read.profiles.find(p=>p.id!==read.activeId)!;
  assert.equal((await characterCommand({action:"characterSelect",id:other.id})).accessEnabled,false);
  await characterCommand({action:"characterAccess",enabled:true});
  assert.equal((await characterCommand({action:"characterCreate",label:"A3"})).accessEnabled,false);
});

test("focus accepts planner and PoB, survives refresh, and preserves the character snapshot",async t=>{
  const file=await env(t);
  const profileId=(await characterCommand({action:"characterCreate",label:"QA_One"})).activeId!;
  const input=await readFile(new URL("../pob/ice-shot.xml",import.meta.url),"utf8");
  const target=await readFile(new URL("../pob/ice-upgrade.xml",import.meta.url),"utf8");
  await characterCommand({action:"characterImport",profileId,text:input});
  const saved=JSON.parse(await readFile(file,"utf8"));
  Object.assign(saved.profiles[0],{observations:{life:{value:42}},lastCaptureAt:"legacy",observedName:"legacy"});
  await writeFile(file,JSON.stringify(saved));
  assert.equal("observations" in (await characterCommand({action:"characterState"})).active!,false);
  await assert.rejects(characterCommand({action:"characterCapture",profileId,lines:[]}),/inválido/);
  const base=await readBuildSnapshot(profileId);
  await characterCommand({action:"characterAccess",enabled:true});
  const previous=(await analysisAccess()).revision;
  const text=JSON.stringify({name:"Ice Shot guide",ascendancy:"Ranger1",inventory_slots:[{inventory_id:"Weapon1",additional_text:"Warbow",level_interval:[75,100]}],passives:["strength89",{id:"projectiles15",weapon_set:0,level_interval:[0,100]}],skills:[{id:"Metadata/Items/Gem/SkillGemIceShot",level_interval:[14,100]}]});
  const focused=await characterCommand({action:"characterSetFocus",profileId,text});
  assert.equal(focused.active?.focus?.source,"planner");
  assert.deepEqual(focused.active?.focus?.equipment[0].levels,[75,100]);
  const passives=focused.active?.focus?.source==="planner" ? focused.active.focus.passives : [];
  assert.equal(typeof passives[0]?.nodeId,"number");
  assert.equal(passives[1]?.weapon_set,0);
  assert.deepEqual(passives[1]?.level_interval,[0,100]);
  assert.equal((await readCharacterForMcp()).character?.focus?.skills[0].name,"Ice Shot");
  assert.notEqual((await analysisAccess()).revision,previous);
  assert.deepEqual(await readBuildSnapshot(profileId),base);
  await assert.rejects(characterCommand({action:"characterSetFocus",profileId,text:"{"}),/arquivo .build/);
  assert.equal((await readCharacterForMcp()).character?.focus?.source,"planner");
  await characterCommand({action:"characterSetFocus",profileId,text:target,label:"Target"});
  await characterCommand({action:"characterImport",profileId,text:input});
  assert.equal((await readCharacterForMcp()).character?.focus?.label,"Target");
  await characterCommand({action:"characterClearFocus",profileId});
  assert.equal((await readCharacterForMcp()).character?.focus,undefined);
});

test("only a successful account import replaces the XML link and revokes its grant",async t=>{
  await env(t);
  const {activeId:profileId}=await characterCommand({action:"characterCreate",label:"QA_One"});
  const text=await readFile("tests/pob/ice-shot.xml","utf8");
  await characterCommand({action:"characterImport",profileId,text,linkedXml:join(tmpdir(),"one.xml")});
  await characterCommand({action:"characterPobLink",profileId,name:"QA_One"});
  await characterCommand({action:"characterRefreshAccess",enabled:true});
  const command={action:"characterPobImport",profileId,name:"QA_One"};
  await assert.rejects(characterCommand({...command,text:"broken"}));
  const old=await characterCommand({action:"characterState"});
  assert.equal(old.active?.fileLinked,true);
  assert.equal(old.refreshEnabled,true);
  const next=await characterCommand({...command,text});
  assert.equal(next.active?.fileLinked,undefined);
  assert.equal(next.refreshEnabled,false);
});
