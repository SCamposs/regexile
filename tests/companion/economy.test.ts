import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseBuildFocus,previewFocus} from "../../src/companion/build-focus";
import {costs,optimize} from "../../src/companion/budget";
import {summarize,type Entry} from "../../src/companion/ledger";
import type {Quote} from "../../src/domain/economy/quote";

const at=new Date().toISOString();
const pieces=["Helmet","Gloves"].map((slot,i)=>({slot,id:String(i),label:"Candidate",at,favorite:false,raw:"",price:"3 div"}));
const quote:Quote={status:"available",league:"Standard",rate:3,from:"div",to:"ex",asOf:at,source:"test",
  volumeFrom:10,volumeTo:30,stale:false,method:"volume"};
test("explicit prices only, cross-currency volume, stale and missing quotes",async()=>{
  const rows=await costs([...pieces,{...pieces[0],price:undefined}],"Standard","ex",async()=>quote);
  assert.equal((await costs([{...pieces[0],at:new Date(0).toISOString()}],"Standard","div"))[0].cost,null);
  assert.deepEqual(rows.map(p=>p.cost),[9,9,null]);
  for(const q of [{...quote,stale:true},{...quote,league:"Other"},{...quote,rate:null}]){
    assert.equal((await costs(pieces,"Standard","ex",async()=>q))[0].cost,null);
  }
});
test("simulated sets are not additive and a viable order must pass every intermediate floor",async()=>{
  const config={league:"Standard",currency:"div" as const,budget:6,ids:["0","1"],objective:"maps" as const};
  const calls:string[]=[];
  const measure=async(items:{id:string}[])=>{
    const k=items.map(i=>i.id).join("");
    calls.push(k);
    const after={Str:40,Int:50,Dex:30,ReqStr:k==="0"?41:40,SpiritUnreserved:0,FireResist:75,ColdResist:75,LightningResist:75,ChaosResist:20};
    return {before:after,after,skill:"Ice Shot",delta:{AverageHit:k==="01"?70:10},limitations:[],partialSlots:[],engine:"test",saved:false};
  };
  const run=(budget:number)=>optimize(pieces,{...config,budget},measure,new AbortController().signal,80);
  assert.equal((await run(2)).recommended,null);
  assert.equal(calls.length,0);
  const r=await run(6);
  assert.deepEqual(r.recommended,["1","0"]);
  assert.equal(r.ranked[0].gain,70);
  assert.equal(r.ranked[0].costPerGain,6/70);
  assert.deepEqual(r.excluded[0].failed,["Str"]);
  assert.deepEqual((await run(3)).recommended,["1"]);
});
test("linked PoB variants, unsupported trees and staged planner previews",()=>{
  const xml=readFileSync(new URL("../pob/ice-shot.xml",import.meta.url),"utf8");
  const [a,b]=previewFocus(xml).variants;
  assert.ok(a&&b);
  assert.notEqual(previewFocus(xml,{variant:a.value}).nodes,previewFocus(xml,{variant:b.value}).nodes);
  assert.throws(()=>previewFocus(xml,{variant:"missing"}));
  assert.throws(()=>previewFocus(xml.replaceAll('treeVersion="1_0"','treeVersion="0_1"')));
  assert.throws(()=>previewFocus('{"name":"Empty"}'));
  const guide=JSON.stringify({name:"Stages",passives:[{id:"first",level_interval:[1,20]},{id:"last",level_interval:21}]});
  const focus=parseBuildFocus(guide,undefined,{stage:30});
  assert.ok(focus.source==="planner");
  assert.deepEqual(focus.passives.map(p=>p.id),["last"]);
});
test("wealth excludes transfers from profit, handles partial stacks and separates leagues, prices and interrupted sessions",()=>{
  const base:Entry={league:"Standard",currency:"div",kind:"farm",quantity:2,farm:"Ritual",minutes:30,expense:1,unitPrice:5,at,id:"1"};
  const summary=summarize([base,{...base,unitPrice:4},{...base,kind:"transferOut",quantity:0.5},{...base,league:"Other"},
    {...base,currency:"ex"},{...base,kind:"goal",quantity:30}],"Standard","div");
  assert.equal(summary.balance,15.5);
  assert.equal(summary.farms[0].hourly,16);
  assert.equal(summary.farms[0].hoursToGoal,14.5/16);
  const partial=summarize([base,{...base,unitPrice:undefined},{...base,interrupted:true}],"Standard","div");
  assert.equal(partial.farms[0].hourly,18);
  assert.equal(partial.unpriced,1);
  assert.equal(partial.farms[0].interrupted,1);
  assert.equal(partial.farms[0].hoursToGoal,null);
});
