import assert from "node:assert/strict";
import { test } from "node:test";
import { compose, type Preset } from "../../src/domain/regex";
import { exportPreset, importPreset, maxPresetBytes, maxSaved, presetKey, readSaved, updateSaved } from "../../src/domain/regex/presets";

const setup:Preset={entryIds:["maps-pack-size","maps-monster-rarity"],mode:"or",minimums:{tier:15,revives:2}};
const data=exportPreset(setup);
const file=JSON.parse(data);

test("version 1 preset transport rebuilds expressions from trusted IDs and minimums only",()=>{
  const preview=importPreset(data);
  assert.equal(preview.changed,false);
  assert.deepEqual(preview.preset,setup);
  assert.deepEqual(preview.current,compose(setup).searches);
  const changed=importPreset(JSON.stringify({...file,searches:["stale search"]}));
  assert.equal(changed.changed,true);
  assert.deepEqual(changed.current,preview.current);
  assert.equal(importPreset(JSON.stringify({...file,targetPatch:"0.5.5"})).changed,true);
  assert.equal(importPreset(exportPreset({entryIds:[],minimums:{packSize:25}})).changed,false);
});

test("presets reject oversized files, invalid metadata, unknown fields and incompatible selections",()=>{
  for (const invalid of [
    "", "null", "[]", data+" ".repeat(maxPresetBytes),
    JSON.stringify({...file,searches:["é".repeat(maxPresetBytes/2)]}),
    ...[{version:0},{targetPatch:"latest"},{searches:[]},{searches:[42]},{text:"private item"}]
      .map(change=>JSON.stringify({...file,...change})),
    ...[null, [], {mode:"and"}, {...setup,mode:"either"}, {...setup,minimums:null},
      {...setup,minimums:{packSize:"2"}}, {...setup,minimums:{tier:17}}, {...setup,minimums:{tier:1.2}},
      {...setup,minimums:{constructor:5}}, {...setup,minimums:{unknown:2}}, {...setup,text:"private item"},
      {entryIds:[2]}, {entryIds:[]}, {entryIds:["obsolete"]}, {entryIds:["general-two-random-modifiers"]},
      {entryIds:["ritual-rare-monsters","maps-pack-size"]}, {entryIds:["maps-pack-size","maps-pack-size"]},
    ].map(preset=>JSON.stringify({...file,preset})),
  ]) assert.throws(()=>importPreset(invalid));
});

test("updating the latest storage snapshot preserves other presets and merges reordered duplicates",()=>{
  const alternative:Preset={entryIds:["ritual-rare-monsters"]};
  const first=updateSaved("",setup);
  const second=updateSaved(first,alternative);
  const reordered={...setup,entryIds:[...setup.entryIds].reverse(),minimums:{revives:2,tier:15}};
  assert.equal(presetKey(setup),presetKey(reordered));
  const updated=updateSaved(second,reordered);
  assert.deepEqual(readSaved(updated).saved.map(presetKey),[presetKey(setup),presetKey(alternative)]);
  assert.deepEqual(readSaved(updateSaved(updated,setup,true)).saved.map(presetKey),[presetKey(alternative)]);
  assert.notEqual(presetKey(setup),presetKey({...setup,mode:"and"}));
});

test("a full or corrupted browser library never silently loses an entry",()=>{
  let full="";
  for(let i=0;i<maxSaved;i++) full=updateSaved(full,{entryIds:[],minimums:{packSize:i}});
  assert.throws(()=>updateSaved(full,setup),/slots/);
  assert.equal(readSaved(full).saved.length,maxSaved);
  const partial=JSON.stringify([setup, {entryIds:["missing"]}]);
  assert.equal(readSaved(partial).saved.length,1);
  for(const text of [partial,"{","null","[true]","[]".repeat(maxPresetBytes+1)]) {
    assert.equal(readSaved(text).invalid,true);
    assert.throws(()=>updateSaved(text,setup),/cannot be read/);
    assert.throws(()=>updateSaved(text,setup,true),/cannot be read/);
  }
});
