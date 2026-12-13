import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { characterCommand, readCharacterForMcp } from "../../src/companion/character-state";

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

const lines=["Character","Character Name: QA_One","Level 44 Deadeye","Life 669","Mana 217","Fire Resistance −33%"];
const fresh=["Character","Character Name: QA_One","Life 706","Chaos Resistance 12%","this source cannot be persisted",
  "Character account note: fake account"];
const item="Item Class: Boots\r\nRarity: Rare\r\nNew Boots\r\nRawhide Boots\r\n--------\r\nItem Level: 20\r\n--------\r\n+10 to maximum Life";
const capture=(fields:string[],profileId?:string)=>characterCommand({action:"characterCapture",lines:fields,profileId});

test("approved MCP follows active updates, reports provenance and revokes instantly",async t=>{
  const file=await env(t);
  assert.deepEqual(await readCharacterForMcp(),{game:"PoE2",access:"disabled",character:null});
  const profile=await characterCommand({action:"characterCreate",label:"QA_One"});
  const first=await capture(lines);
  assert.equal(first.active?.observations.life?.value,669);
  const next=await capture(fresh);
  assert.equal(next.active?.observations.life?.value,706);
  assert.notEqual(next.active?.observations.life?.capturedAt, next.active?.observations.fireResistance?.capturedAt);
  assert.equal(next.active?.observations.fireResistance?.capturedAt,first.active?.lastCaptureAt);
  assert.equal(next.active?.observations.fireResistance?.source,"panel");
  assert.equal(next.active?.observations.fireResistance?.value,-33);
  assert.equal(next.active?.unknownFields.includes("coldResistance"),true);
  assert.equal(next.active?.unknownFields.includes("chaosResistance"),false);
  await characterCommand({action:"characterCapture",lines:["Character","Character Name: QA_One","Life 701"],
    capturedAt:"2026-01-01T00:00:00.000Z"});
  assert.equal((await characterCommand({action:"characterState"})).active?.observations.life?.value,706);
  const candidate=await characterCommand({action:"characterItem",profileId:profile.activeId,raw:item});
  assert.equal(candidate.active?.candidates.length,1);
  assert.equal(candidate.active?.candidates[0].source,"clipboard");
  const receipt=await readFile(file,"utf8");
  assert.doesNotMatch(receipt,/cannot be persisted|account note|Item Class:/);
  await characterCommand({action:"characterAccess",enabled:true});
  const result=await readCharacterForMcp();
  assert.equal(result.character?.observations.life?.value,706);
  assert.equal(result.character?.candidates[0].label,"New Boots");
  assert.doesNotMatch(JSON.stringify(result),/observedName|profiles|activeId/);
  await capture(["Character","Character Name: QA_One","Life 710"]);
  assert.equal((await readCharacterForMcp()).character?.observations.life?.value,710);
  await characterCommand({action:"characterAccess",enabled:false});
  assert.deepEqual(await readCharacterForMcp(),{game:"PoE2",access:"disabled",character:null});
  assert.equal((await characterCommand({action:"characterState"})).active?.observations.life?.value,710);
});

test("unknown identity requires explicit assignment and known identities cannot cross profiles",async t=>{
  const file=await env(t);
  const newcomer=await capture(lines);
  assert.equal(newcomer.active,null);
  assert.equal(newcomer.pendingCapture?.observedLabel,"QA_One");
  assert.equal(Object.hasOwn(newcomer.pendingCapture!,"lines"),false);
  const a=(await characterCommand({action:"characterCreate",label:"Alt A"})).activeId!;
  const bound=await capture(lines,a);
  assert.equal(bound.active?.observations.life?.value,669);
  const b=(await characterCommand({action:"characterCreate",label:"Alt B"})).activeId!;
  const wrong=await capture(fresh);
  assert.equal(wrong.pendingCapture?.observedLabel,"QA_One");
  await assert.rejects(capture(fresh,b),/Outro personagem/);
  await assert.rejects(capture(fresh,a),/perfil ativo mudou/);
  const unnamed=["Character","Life 333","Mana 99"];
  const before=await readFile(file,"utf8");
  assert.equal((await capture(unnamed)).pendingCapture?.observedLabel,null);
  assert.equal(await readFile(file,"utf8"),before);
  assert.equal((await capture(unnamed,b)).active?.observations.life?.value,333);
  const aAgain=await characterCommand({action:"characterSelect",id:a});
  assert.equal(aAgain.active?.observations.life?.value,669);
  const ambiguous=await capture(["Character","Character Name: QA_One","Character Name: QA_Two","Life 400"],a);
  assert.equal(ambiguous.pendingCapture,undefined);
  assert.equal(ambiguous.active?.observations.life?.value,669);
});

test("PoB and observed panels stay distinct, and corrupt storage never grants access",async t=>{
  const file=await env(t);
  const profile=(await characterCommand({action:"characterCreate",label:"QA_One"})).activeId!;
  await capture(lines);
  const input=await readFile(new URL("../pob/ice-shot.xml",import.meta.url),"utf8");
  const reference=await characterCommand({action:"characterImport",profileId:profile,text:input});
  assert.equal(reference.active?.reference?.source,"pob");
  assert.ok(reference.active?.reference?.equipment.length);
  assert.match(reference.active?.reference?.sheet??"",/Deadeye/i);
  assert.equal(reference.active?.observations.fireResistance?.value,-33);
  const data=await readFile(file,"utf8");
  assert.doesNotMatch(data,/<PathOfBuilding|<Notes>|Character Name:/);
  await characterCommand({action:"characterAccess",enabled:true});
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
