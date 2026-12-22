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
