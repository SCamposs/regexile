import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { characterCommand, readBuildSnapshot, readHistory } from "../../src/companion/character-state";
import { buildHistory } from "../../src/companion/history";

test("a timeline protects the active import, respects profile, retention and stale revisions", async t=>{
  const root=await mkdtemp(join(tmpdir(),"regexile-history-"));
  const original=process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA=root;
  t.after(async()=>{
    if(original===undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA=original;
    await rm(root,{recursive:true,force:true});
  });
  const {activeId:profileId}=await characterCommand({action:"characterCreate",label:"Timeline"});
  assert.ok(profileId);
  async function load(name:string){
    const text=await readFile(new URL("../pob/"+name+".xml",import.meta.url),"utf8");
    const {active}=await characterCommand({action:"characterImport",profileId,text});
    assert.ok(active?.effectiveRevision);
    return {profileId:active.id,effectiveRevision:active.effectiveRevision};
  }
  const old=await load("ice-shot");
  const next=await load("ice-upgrade");
  const view=await buildHistory(next);
  assert.equal(view.entries.length,1);
  assert.ok(view.entries[0].gear.length);
  assert.ok(!("input" in view.entries[0]));
  await assert.rejects(characterCommand({action:"history.clear",...old}));
  await characterCommand({action:"history.retention",...next,count:1});
  const latest=await load("ice-shot");
  assert.equal((await buildHistory(latest)).entries.length,1);
  const active=await readBuildSnapshot(profileId);
  await characterCommand({action:"characterCreate",label:"Unrelated"});
  await assert.rejects(readHistory(profileId,latest.effectiveRevision));
  await characterCommand({action:"characterSelect",id:profileId});
  await characterCommand({action:"history.clear",...latest});
  assert.equal((await buildHistory(latest)).entries.length,0);
  assert.deepEqual(await readBuildSnapshot(profileId),active);
  await characterCommand({action:"history.retention",...latest,count:0});
  assert.equal((await buildHistory(await load("ice-upgrade"))).entries.length,0);
});
