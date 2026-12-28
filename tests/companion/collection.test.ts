import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { characterCommand, readBuildSnapshot, readCollection } from "../../src/companion/character-state";

test("collection survives imports, isolates characters and never changes the equipped build",async t=>{
  const root=await mkdtemp(join(tmpdir(),"regexile-collection-"));
  const previous=process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA=root;
  t.after(async()=>{
    if(previous===undefined)delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA=previous;
    await rm(root,{recursive:true,force:true});
  });
  const text=await readFile(new URL("../pob/ice-shot.xml",import.meta.url),"utf8");
  async function load(profileId:string){
    const {active}=await characterCommand({action:"characterImport",profileId,text});
    assert.ok(active?.effectiveRevision);
    return {profileId,effectiveRevision:active.effectiveRevision};
  }
  const create=async(label:string)=>{
    const {activeId}=await characterCommand({action:"characterCreate",label});
    assert.ok(activeId);
    return load(activeId);
  };
  const first=await create("First");
  // A pre-1.10.1 profile may still contain private manual entries.
  const file=join(root,"Regexile","Companion","characters.json");
  const profile=async()=>JSON.parse(await readFile(file,"utf8"));
  const legacy=await profile();
  const entries=[{id:first.profileId,at:"2026-01-01T00:00:00Z",league:"Standard",currency:"div",kind:"balance",quantity:15}];
  legacy.profiles[0].ledger=entries;
  legacy.profiles[0].shareLedger=true;
  await writeFile(file,JSON.stringify(legacy));
  const before=await readBuildSnapshot(first.profileId);
  const raw="Rarity: Rare\nFixture Hood\nShabby Hood\nItem Level: 44\n+80 to maximum Life";
  const add={...first,action:"collection.add",raw,slot:"Helmet",price:"1.5 div"};
  for(const invalid of [{slot:"Boots"},{raw:raw+"\nUnidentified"},{raw:raw+"\n"+raw},{price:"-1 div"},{trade:"https://example.org"}])
    await assert.rejects(characterCommand({...add,...invalid}));
  await characterCommand(add);
  assert.deepEqual((await profile()).profiles[0].ledger,entries);
  await assert.rejects(characterCommand({...add,raw:raw.replaceAll("\n","\r\n")}),/já está/);
  const [entry]=await readCollection(first.profileId,first.effectiveRevision);
  assert.equal(entry.price,add.price);
  await characterCommand({...first,action:"collection.favorite",id:entry.id,favorite:true});
  assert.deepEqual(await readBuildSnapshot(first.profileId),before);
  const fresh=await load(first.profileId);
  await assert.rejects(characterCommand({...first,action:"collection.remove",id:entry.id}));
  assert.equal((await readCollection(fresh.profileId,fresh.effectiveRevision))[0].favorite,true);
  const other=await create("Other");
  assert.deepEqual(await readCollection(other.profileId,other.effectiveRevision),[]);
  await assert.rejects(readCollection(fresh.profileId,fresh.effectiveRevision));
  await characterCommand({action:"characterSelect",id:first.profileId});
  await characterCommand({...fresh,action:"collection.remove",id:entry.id});
  assert.deepEqual(await readCollection(fresh.profileId,fresh.effectiveRevision),[]);
});
