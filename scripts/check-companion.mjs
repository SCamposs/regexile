import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const dir=resolve("build/companion");
const scratch=mkdtempSync(join(tmpdir(),"regexile-check-"));
const env={ ...process.env, LOCALAPPDATA:scratch, OPENAI_API_KEY:"", NODE_OPTIONS:"" };
const opts={ cwd:process.cwd(),env, windowsHide:true,timeout:150000,encoding:"utf8",maxBuffer:12*1024*1024 };
function request(data) {
  const result=spawnSync(process.execPath,[join(dir,"bridge.cjs")],{...opts,input:JSON.stringify(data)});
  assert.equal(result.status,0,result.error?.message || result.stderr);
  return JSON.parse(result.stdout);
}
function success(data) {
  const result=request(data);
  assert.equal(result.ok,true,result.message);
  return result;
}
try {
  const gui=spawnSync(join(dir,"Regexile Companion.exe"),["--check"],opts);
  if(gui.status!==0) throw gui.error || new Error(readFileSync(join(dir,"qa.log"),"utf8"));
  assert.equal(readFileSync(join(dir,"qa.log"),"utf8"),"OK");
  console.log("WPF: 5 offscreen views, native process to bundled bridge, fixture comparison.");
  const text=readFileSync("tests/pob/ice-shot.xml","utf8");
  let current=success({action:"import",text});
  assert.equal(current.rows.find(r=>r.slot==="Helmet").after,"");
  const pieces=[
    "Item Class: Helmets\nRarity: Rare\nTest Hat\nShabby Hood\n--------\nItem Level: 43\n--------\n+49 to maximum Life\n+8% to Fire Resistance",
    "Item Class: Boots\nRarity: Rare\nTest Trail\nRawhide Boots\n--------\nItem Level: 44\n--------\n+45 to maximum Life\n+29% to Cold Resistance",
  ];
  for(const item of pieces) current=success({action:"add",text:item,memory:current.memory});
  assert.equal(current.deltas.find(m=>m.stat==="Maximum Life").delta,"+35");
  const {sheet,metrics,calculation,memory}=success({action:"calculate",memory:current.memory});
  if(env.REGEXILE_ENGINE!=="off"){
    assert.deepEqual(metrics.find(m=>m.stat==="Life"),{stat:"Life",from:"669",to:"706",delta:"+37"},calculation);
    assert.match(sheet,/706/);
    console.log("PoB2: 669 -> 706 life, +35 from equipment lines.");
  } else {
    assert.equal(metrics.length,0);
    assert.match(calculation,/offline/i);
    console.log("Offline: direct comparison only.");
  }
  const confirmed=success({action:"confirm",memory});
  assert.equal(confirmed.rows.filter(row=>row.confirmed).length,2);
  assert.equal(confirmed.metrics.length,0);
  assert.doesNotMatch(sheet,/<PathOfBuilding|<Import |<Notes>/);
  assert.equal(request({action:"publish",sheet,approved:false}).ok,false);
  const {path}=success({action:"publish",sheet,approved:true});
  assert.equal(path,join(scratch,"Regexile","Shared","atual.md"));
  assert.equal(readFileSync(path,"utf8"),sheet);
  assert.equal(success({action:"shared"}).shared,true);
  assert.equal(success({action:"revoke"}).shared,false);
  assert.equal(request({action:"ask",sheet,question:"Test",provider:"api",approved:false}).ok,false);
  console.log("Confirmed gear, local share, revoke, blocked unapproved send.");
} finally {
  rmSync(scratch,{recursive:true,force:true});
}
