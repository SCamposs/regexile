import { projectedAllocation, transitionProgress } from "../../src/companion/transition";
import assert from "node:assert/strict";
import test from "node:test";
import { indexPassives } from "../../src/domain/pob/passive-data";
import { compareFocusTree, focusTreeAllocations } from "../../src/companion/focus-tree";
import { retainPassivePlan, routePassivePlan } from "../../src/companion/passive-plan";
import { parseBuildFocus } from "../../src/companion/build-focus";

const graph=indexPassives({version:"1.0.0",nodes:[
  [1,[2,5,7]],[2,[3]],[3,[4]],[4,[]],[5,[4,6]],[6,[8]],[7,[8]],[8,[]],
].map(([id,out])=>({id:id as number,out:out as number[],name:`Node ${id}`,key:`node${id}`,x:Number(id),y:0,
  type:id===1?"Class start":"Passive",stats:[],planEligible:id!==1&&id!==6}))});
const priority=(nodeId:number)=>({nodeId,reason:"Test priority"});

test("ordered plans spend points once and can choose a dedicated focus route",()=>{
  const current=new Map([[1,0],[7,2]]);
  const priorities=[priority(3),priority(4)];
  const plan=routePassivePlan(graph,current,{priorities,pointBudget:3});
  assert.equal(plan.points,3);
  assert.deepEqual(plan.priorities.map(({path,points})=>({path,points})),[{path:[1,2,3],points:2},{path:[3,4],points:1}]);
  const path={priorities:[priority(4)],pointBudget:3};
  assert.deepEqual(routePassivePlan(graph,current,path,new Map([[2,0],[3,0],[4,0]])).priorities[0].path,[1,2,3,4]);
  assert.deepEqual(routePassivePlan(graph,current,path).priorities[0].path,[1,5,4]);
  assert.throws(()=>routePassivePlan(graph,current,{...path,pointBudget:1}),/limite/);
  assert.throws(()=>routePassivePlan(graph,current,{priorities:[priority(8)],pointBudget:4}),/rota compartilhada/);
});

test("focus difference selects the planner stage and distinguishes weapon-set changes",()=>{
  const focus=parseBuildFocus(JSON.stringify({name:"Leveling",passives:[
    {id:"strength89",level_interval:[1,49]}, {id:"projectiles15",level_interval:[40,100],weapon_set:2},
  ]}));
  assert.ok(focus.source==="planner");
  const [first,second]=focus.passives.map(node=>node.nodeId!);
  assert.deepEqual([...focusTreeAllocations(focus,48)],[[first,0],[second,2]]);
  const current=new Map([[first,0],[second,0],[44,0]]);
  const result=compareFocusTree(current,focusTreeAllocations(focus,50),new Set([first,second,44]));
  assert.deepEqual([...result.reassigned],[second]);
  assert.deepEqual([...result.outside],[first,44]);
  assert.equal(result.missing.size,0);
});

test("a compatible reimport retains the plan while a broken anchor or weapon reassignment drops it",()=>{
  const routes=routePassivePlan(graph,new Map([[1,0]]),{priorities:[priority(3),priority(4)],pointBudget:3});
  const original={...routes,strategy:"independent" as const,focusLevel:null,
    importedAt:"2026-01-01T01:00:00Z",createdAt:"2026-01-01T01:00:10Z"};
  const next="2026-01-01T02:00:00Z";
  assert.deepEqual(retainPassivePlan(original,new Map([[1,0],[2,0]]),next),{...original,importedAt:next});
  assert.equal(retainPassivePlan(original,new Map([[2,0]]),next),undefined);
  assert.equal(retainPassivePlan(original,new Map([[1,0],[2,2]]),next),undefined);
});

test("exact plans retain acquisition order, attribute choices and branches without adding shortcuts",()=>{
  const start=54447;
  const ids=Array.from({length:109},(_,i)=>i+1);
  const source={version:"1.0.0",nodes:[start,...ids].map((id,i)=>({
    id,x:i,y:0,type:i?"Passive":"Class start",name:"Raw Power",key:String(id),stats:[],out:[],
    planEligible:!!i,isAttribute:i===2,variants:i===1?{Witch:{name:"Raw Destruction",stats:["Spell Damage"]}}:undefined,
    links:i===0?[1,109]:[i===1?start:i-1,...(i===109?[start]:[i+1])],
  }))};
  const current=new Map([[start,0]]);
  const witch=indexPassives(source,current,"Witch");
  assert.equal(witch.byId.get(1)?.name,"Raw Destruction");
  assert.equal(indexPassives(source,current,"Sorceress").byId.get(1)?.name,"Raw Power");
  const input={pointBudget:109,priorities:[priority(5)],exactNodeIds:ids,attributes:[{nodeId:2,attribute:"Intelligence" as const}]};
  const plan=routePassivePlan(witch,current,input);
  assert.deepEqual(plan.priorities.flatMap(p=>p.path.slice(1)),ids);
  assert.equal(plan.points,109);
  assert.deepEqual(plan.attributes,input.attributes);
  assert.equal(current.size,1);
  assert.equal(routePassivePlan(witch,new Map([...current,[1,0]]),input).points,108);
  assert.throws(()=>routePassivePlan(witch,current,{...input,pointBudget:108}),/limite/);
  assert.throws(()=>routePassivePlan(witch,current,{...input,exactNodeIds:[1,5]}),/conexão/);
  assert.throws(()=>routePassivePlan(witch,current,{...input,exactNodeIds:[1,1,5]}),/repetidos/);
  assert.throws(()=>routePassivePlan(witch,current,input,new Map([[1,0]])),/foco/);
  assert.throws(()=>routePassivePlan(witch,new Map([...current,[2,1]]),input),/incompatível/);
  assert.throws(()=>routePassivePlan(witch,current,{...input,attributes:[{nodeId:1,attribute:"Strength"}]}),/atributo/);
  assert.deepEqual(routePassivePlan(witch,current,{priorities:[priority(109)],pointBudget:1}).priorities[0].path,[start,109]);
});

test("transition refunds leaves first, protects roots, and never routes back through a refund",()=>{
  const owned=new Map([[1,0],[2,0],[3,0]]);
  const remove=(nodeId:number)=>({...priority(nodeId),action:"remove" as const});
  const input={priorities:[priority(4)],pointBudget:2,edits:[remove(3),remove(2)]};
  assert.throws(()=>routePassivePlan(graph,owned,{...input,edits:[remove(2)]}),/desconecta/);
  assert.throws(()=>routePassivePlan(graph,owned,{...input,edits:[remove(1)]}),/protegido/);
  assert.throws(()=>routePassivePlan(graph,owned,input,owned),/foco/);
  assert.throws(()=>routePassivePlan(graph,owned,{...input,exactNodeIds:[2,3,4]}));
  const route=routePassivePlan(graph,owned,input);
  assert.deepEqual(route.priorities[0].path,[1,5,4]);
  const result=projectedAllocation(route,owned);
  assert.deepEqual([...result],[[1,0],[5,0],[4,0]]);
  assert.equal(owned.size,3);
  const plan={...route,baseline:[4,8,12],strategy:"independent" as const,focusLevel:null,
    importedAt:"2026-01-01T01:00:00Z",createdAt:"2026-01-01T01:00:01Z",impact:{skill:"Test",partial:false,delta:{Life:-20}}};
  const partial=new Map([[1,0],[2,0],[5,0]]);
  const next="2026-01-01T02:00:00Z";
  const retained=retainPassivePlan(plan,partial,next)!;
  assert.ok(retained&&!retained.stale&&!retained.impact);
  const progress=transitionProgress(retained,partial,new Map());
  assert.equal(progress.refunds,1);
  assert.equal(progress.recovered,1);
  assert.deepEqual(progress.routes[0].remaining,[4]);
  assert.equal(transitionProgress(plan,result,new Map()).complete,true);
  assert.equal(retainPassivePlan(plan,partial.set(7,0),next)?.stale,true);
});

test("weapon changes use separate budgets and preserve connectivity for all sets",()=>{
  const owned=new Map([[1,0],[2,0],[3,2]]);
  const input={priorities:[],pointBudget:0,edits:[{...priority(2),action:"set1" as const}]};
  assert.throws(()=>routePassivePlan(graph,owned,input),/desconecta/);
  assert.throws(()=>routePassivePlan(graph,owned,{...input,edits:[{...priority(3),action:"set3"}]}),/terceiro conjunto/);
  const plan=routePassivePlan(graph,owned,{...input,edits:[{...priority(3),action:"set1"},...input.edits]});
  const progress=transitionProgress(plan,owned,new Map());
  assert.equal(progress.pools[1].required,2);
  assert.equal(progress.pools[2].refunds,1);
  assert.equal(progress.refunds,1);
  assert.equal(progress.required,0);
  assert.equal(transitionProgress(plan,projectedAllocation(plan,owned),new Map()).complete,true);
});
