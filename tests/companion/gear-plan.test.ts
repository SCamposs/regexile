import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parsePob } from "../../src/domain/pob";
import { parseBuildFocus } from "../../src/companion/build-focus";
import { analysisAccess, characterCommand, readBuildSnapshot, saveGearPlan } from "../../src/companion/character-state";
import { gearGuidance } from "../../src/companion/gear-focus";
import { compareGear, prioritySlots } from "../../src/companion/gear-plan";

const fixture=()=>readFile(new URL("../pob/ice-shot.xml",import.meta.url),"utf8");

test("reference comparison separates item identity from recognized modifier gaps",async()=>{
  const xml=await fixture();
  const build=parsePob(xml);
  const same=xml.replace("Evasion: 21","Unique ID: "+"af".repeat(32)+"\nEvasion: 21\nUnparsed extra modifier");
  const equivalent=same.replace("af".repeat(32),"bc".repeat(32));
  assert.equal(compareGear(parsePob(same),parseBuildFocus(equivalent)).find(t=>t.slot==="Helmet")?.status,"match");
  assert.notEqual(compareGear(parsePob(same),parseBuildFocus(equivalent.replace("extra modifier","other modifier"))).find(t=>t.slot==="Helmet")?.status,"match");
  const focus=parseBuildFocus(xml.replace("+35 to maximum Life","+54 to maximum Life"));
  const helm=compareGear(build,focus).find(t=>t.slot==="Helmet");
  assert.equal(helm?.status,"different");
  assert.equal(helm?.name,"Quiet Hood");
  assert.equal(helm?.base,"Shabby Hood");
  assert.deepEqual(helm?.gaps,[{stat:"Maximum Life",current:35,target:54}]);
  assert.equal(helm?.requiredLevel,undefined);
  assert.ok(!JSON.stringify(focus).includes("Unique ID"));
  const unique=xml.replace(/Rarity: RARE\r?\nQuiet Hood/,"Rarity: UNIQUE\nQuiet Hood");
  const rolled=unique.replace("+35 to maximum Life","+54 to maximum Life");
  const match=compareGear(parsePob(unique),parseBuildFocus(rolled)).find(t=>t.slot==="Helmet");
  assert.equal(match?.status,"match");
  assert.equal(match.gaps?.length,1);
  const variant=parseBuildFocus(rolled.replace("Evasion: 21","Variant: Inferno\nEvasion: 21"));
  const uncertain=compareGear(parsePob(unique),variant).find(t=>t.slot==="Helmet");
  assert.equal(uncertain?.hasVariant,true);
  assert.equal(uncertain.status,"unknown");
});

test("planner mapping respects stage, ambiguous alternatives, flask coordinates and active weapons",async()=>{
  const build=parsePob(await fixture());
  const focus=parseBuildFocus(JSON.stringify({name:"Guide",inventory_slots:[
    {inventory_id:"Helm1",additional_text:"Look for life",level_interval:[1,44]},
    {inventory_id:"Helm1",unique_name:"Example",level_interval:[45,100]},
    {inventory_id:"Flask1",additional_text:"Missing position"},
    {inventory_id:"Flask1",slot_x:3,additional_text:"Fire charm"},
    {inventory_id:"Boots1",additional_text:"first"},{inventory_id:"Boots1",additional_text:"second"},
    {inventory_id:"Weapon2",additional_text:"Alternative weapon"},
    {inventory_id:"Weapon1",additional_text:"Main weapon"},
  ]}));
  const result=compareGear(build,focus,44);
  assert.deepEqual(result.map(v=>[v.slot,v.status]),[
    ["Helmet","guide"],["Charm 2","missing"],["Boots","ambiguous"],["Weapon 1","guide"],
  ]);
  assert.equal(compareGear(build,focus,45)[0].status,"different");
  assert.equal(compareGear(build,focus,null).some(t=>t.slot==="Helmet"),false);
  assert.ok(!prioritySlots(build,result).includes("Weapon 1 Swap"));
});

test("gear priorities are revision-bound, consented, profile-scoped and never edit gear",async t=>{
  const previous=process.env.LOCALAPPDATA;
  const temporary=await mkdtemp(join(tmpdir(),"regexile-gear-scope-"));
  process.env.LOCALAPPDATA=temporary;
  t.after(async()=>{
    if(previous===undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA=previous;
    await rm(temporary,{recursive:true,force:true});
  });
  const {activeId:profileId}=await characterCommand({action:"characterCreate",label:"Gear"});
  assert.ok(profileId);
  const text=await fixture();
  const build=parsePob(text);
  await characterCommand({action:"characterImport",profileId,text});
  await characterCommand({action:"characterAccess",enabled:true});
  const expected=await analysisAccess();
  const before=await readBuildSnapshot(profileId);
  const gear=[{slot:"Helmet",upgrade:"Improve life",reason:"Low roll"},{slot:"Boots",upgrade:"Speed",reason:"Clear"}];
  const input={revision:expected.revision,gear,strategy:"independent"};
  await assert.rejects(saveGearPlan(expected,input));
  await assert.rejects(characterCommand({action:"characterGearPlanAccess",profileId:randomUUID(),enabled:true}));
  await characterCommand({action:"characterGearPlanAccess",profileId,enabled:true});
  await assert.rejects(saveGearPlan(expected,{...input,strategy:"focus"}));
  await assert.rejects(saveGearPlan(expected,{...input,gear:[gear[0],gear[0]]}));
  await assert.rejects(saveGearPlan(expected,{...input,gear:[{...gear[0],slot:"Bad"}]}));
  await saveGearPlan(expected,input);
  assert.deepEqual((await gearGuidance(build,profileId,expected.effectiveRevision)).priorities?.map(g=>g.priority),[1,2]);
  const {gearPlanId:id}=await characterCommand({action:"characterState"});
  const clear={action:"characterClearGearPlan",profileId,id,effectiveRevision:expected.effectiveRevision};
  await saveGearPlan(expected,input);
  await assert.rejects(characterCommand(clear));
  const current=await characterCommand({action:"characterState"});
  assert.equal((await characterCommand({...clear,id:current.gearPlanId})).gearPlanId,undefined);
  await saveGearPlan(expected,input);
  const changed=await characterCommand({action:"characterSetFocus",profileId,text});
  assert.equal(changed.gearPlanId,undefined);
  await assert.rejects(saveGearPlan(expected,input));
  const updated=await analysisAccess();
  await saveGearPlan(updated,{...input,revision:updated.revision,strategy:"focus"});
  assert.deepEqual(await readBuildSnapshot(profileId),before);
  const next=await characterCommand({action:"characterImport",profileId,text});
  assert.equal(next.gearPlanId,undefined);
  await characterCommand({action:"characterCreate",label:"Another"});
  const back=await characterCommand({action:"characterSelect",id:profileId});
  assert.equal(back.gearPlanEnabled,false);
});
