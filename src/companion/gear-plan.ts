import { z } from "zod";
import { itemFacts } from "../domain/items";
import { equippedItems, type PobBuild } from "../domain/pob";
import planner from "../domain/pob/planner-ids.json";
import { gearSignature, type BuildFocus } from "./build-focus";
import { plainText } from "./recommendations";
import { gameName, isGearSlot, itemSummary } from "./sheet-items";

const proposal = z.strictObject({
  slot: plainText(40),
  upgrade: plainText(140),
  reason: plainText(360),
});
const plan = z.strictObject({
  strategy: z.enum(["focus", "independent"]),
  gear: z.array(proposal).min(1).max(12),
});
export const gearPlanInput = plan.extend({ revision:z.uuid() });
export const gearPlanRecord = plan.extend({ id:z.uuid(), effectiveRevision:z.uuid() });
export type GearPriority = z.infer<typeof proposal> & { priority:number; strategy:"focus"|"independent" };
type Target = BuildFocus["equipment"][number];
export type FocusGear = Pick<Target,"slot"|"details"|"name"|"base"|"rarity"|"requiredLevel"|"levels"|"hasVariant"> & {
  status:"match"|"different"|"missing"|"unknown"|"ambiguous"|"guide";
  gaps?:{stat:string;current:number;target:number}[];
  art?:{key:string;w:number;h:number};
};

function activeSlots(build:PobBuild) {
  const slots=build.itemSets.find(s=>s.id===build.active.itemSetId)?.slots??[];
  return new Map(slots.filter(s=>isGearSlot(s.name)&&(!s.weaponSet||s.weaponSet===build.active.weaponSet))
    .map(s=>[s.name,s.itemId]));
}

// Planner flasks and charms share an inventory id. Missing coordinates cannot
// safely resolve to the first match. Weapon sets remain distinct.
function resolveSlot(entry:Target, source:BuildFocus["source"]) {
  if(source==="pob") return isGearSlot(entry.slot)?entry.slot:undefined;
  const slots=Object.entries(planner.slots).filter(([,mapping])=>
    mapping.inventory_id===entry.slot && (entry.slotX===undefined||mapping.slot_x===entry.slotX));
  return slots.length===1?slots[0][0]:undefined;
}

export function compareGear(build:PobBuild,focus:BuildFocus|undefined,level=build.level):FocusGear[] {
  if(!focus) return [];
  const selected=activeSlots(build);
  const equipped=new Map(equippedItems(build).map(item=>[item.slot,item.raw]));
  const targets=new Map<string,Target[]>();
  for(const target of focus.equipment) {
    const range=target.levels;
    if(range!==undefined && (level===null || (typeof range==="number" ? level<range : level<range[0]||level>range[1]))) continue;
    const slot=resolveSlot(target,focus.source);
    if(!slot) continue;
    if(slot.startsWith("Weapon ") && !selected.has(slot)) continue;
    const values=targets.get(slot)??[];
    values.push(target);
    targets.set(slot,values);
  }
  return Array.from(targets,([slot,values]):FocusGear=>{
    if(values.length>1) return {slot,status:"ambiguous",details:values.map(t=>t.details).join("\n").slice(0,1000)};
    const {details,name,base,rarity,levels,requiredLevel,stats,hasVariant}=values[0];
    const common={slot,details,name,base,rarity,levels,requiredLevel,hasVariant};
    const raw=equipped.get(slot);
    if(!raw) return {...common,status:selected.get(slot)===null?"missing":"unknown"};
    if(values[0].signature===gearSignature(raw)) return {...common,status:"match",gaps:[]};
    const item=itemFacts(raw);
    const gaps=stats?.flatMap(({stat,value:target})=>{
      const current=item.totals[stat]??0;
      return current<target?[{stat,current,target}]:[];
    });
    const currentName=gameName(item.name);
    const currentBase=gameName(item.base);
    let status:FocusGear["status"]="unknown";
    if(focus.source==="planner" && !name) status="guide";
    else if(rarity==="Unique" || rarity==="Relic") {
      if(item.rarity && rarity.toLowerCase()!==item.rarity.toLowerCase()) status="different";
      else if(name && currentName && (!base || currentBase))
        status=name===currentName && (!base||base===currentBase)?"match":"different";
    } else if(base && currentBase) {
      // Never infer equivalence from a shared base or a random rare name.
      if(base!==currentBase || (rarity && item.rarity && rarity.toLowerCase()!==item.rarity.toLowerCase()) ||
        (name && currentName && name!==currentName) || gaps?.length) status="different";
      else if(!values[0].signature && itemSummary(raw)===details && !details.includes("não interpretada")) status="match";
    }
    if(status==="match" && (hasVariant || /^(?:(?:Selected |Base )*Variant|Selected Version|Version)(?: \d+)?:/im.test(raw)))
      status="unknown";
    return {...common,status,gaps};
  });
}

export function prioritySlots(build:PobBuild,targets:FocusGear[]){
  return [...new Set([...activeSlots(build).keys(),...targets.map(t=>t.slot)])];
}
