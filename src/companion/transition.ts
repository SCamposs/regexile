import type { PobTree } from "../domain/pob/types";
import type { PassivePlan } from "./passive-plan";

export const actions = ["remove","Strength","Dexterity","Intelligence","shared","set1","set2","set3"] as const;
export type Action = typeof actions[number];
export const modes:Partial<Record<Action,number>>={shared:0,set1:1,set2:2,set3:3};
export function attributeMap(tree?:PobTree){
  const result=new Map<number,string>();
  const data=tree?.overrides.find(o=>o.type==="AttributeOverride");
  for(const [key,name] of [["strNodes","Strength"],["dexNodes","Dexterity"],["intNodes","Intelligence"]]){
    for(const id of data?.[key]?.split(",")??[]) if(id)result.set(Number(id),name);
  }
  return result;
}

type Route=Pick<PassivePlan,"priorities"|"edits"|"attributes">;
export function transitionProgress(plan:Route,current:ReadonlyMap<number,number>,attrs:ReadonlyMap<number,string>){
  const steps=(plan.edits??[]).map(edit=>{
    const {nodeId,action}=edit;
    const mode=modes[action];
    const done=action==="remove"?!current.has(nodeId):mode!==undefined?current.get(nodeId)===mode:
      current.has(nodeId)&&attrs.get(nodeId)===action;
    return {...edit,done};
  });
  const pending=steps.filter(s=>!s.done);
  const routes=plan.priorities.map(({nodeId,path})=>{
    const remaining=path.slice(1).filter(id=>current.get(id)!==0);
    return {nodeId,remaining,done:remaining.length===0};
  });
  const pools=[0,1,2,3].map(set=>{
    const released=steps.filter(s=>s.from===set&&(s.action==="remove"||modes[s.action]!==undefined));
    const refunds=released.filter(s=>!s.done).length;
    const required=pending.filter(s=>modes[s.action]===set).length+
      (set===0?routes.reduce((n,r)=>n+r.remaining.length,0):0);
    return {set,refunds,required,recovered:released.length-refunds};
  });
  const {required,refunds,recovered}=pools[0];
  const attributesPending=(plan.attributes??[]).filter(a=>current.has(a.nodeId)&&attrs.get(a.nodeId)!==a.attribute);
  return {steps,routes,pools,required,refunds,recovered,net:required-refunds,attributesPending,
    complete:!pending.length&&!required&&!attributesPending.length};
}

export function projectedAllocation(plan:Route,current:ReadonlyMap<number,number>){
  const result=new Map(current);
  for(const {nodeId,action} of plan.edits??[]){
    if(action==="remove")result.delete(nodeId);
    else if(modes[action]!==undefined)result.set(nodeId,modes[action]!);
  }
  for(const p of plan.priorities)for(const id of p.path.slice(1))result.set(id,0);
  return result;
}
