import { createHash } from "node:crypto";
import { z } from "zod";
import { compatibleItem, compareItems, itemFacts } from "../domain/items";
import { equippedItems, parsePob, type PobBuild } from "../domain/pob";
import { applyEffectiveItems } from "../domain/pob/export-pob";
import { allocations, effectiveAllocation } from "../domain/pob/passive-data";
import { itemDetails, validateCorrectionText } from "./item-details";
import { isGearSlot, itemSummary } from "./sheet-items";

const digest=z.string().regex(/^[a-f0-9]{64}$/);
const raw=z.string().min(1).max(8192).nullable();
const target=z.discriminatedUnion("kind",[
  z.strictObject({kind:z.literal("gear"),slot:z.string().min(1).max(80)}),
  z.strictObject({kind:z.literal("jewel"),nodeId:z.number().int().positive().max(999999999)}),
]);
const patch=z.strictObject({target,raw,context:digest,original:digest});
const transition=z.strictObject({target,before:patch.nullable(),after:patch.nullable(),
  beforeLabel:z.string().max(2400),afterLabel:z.string().max(2400)});
const date=z.iso.datetime(), uuid=z.uuid();
const proposal=z.strictObject({id:uuid,at:date,reference:uuid,revision:uuid,grant:uuid,
  kind:z.enum(["edit","undo"]),related:uuid.optional(),
  changes:z.array(transition).min(1).max(12)});
const record=z.strictObject({id:uuid,at:date,reference:uuid,previous:uuid,next:uuid,
  origin:z.enum(["local_mcp","companion","pob"]),status:z.enum(["approved","rejected","incorporated","stale"]),
  kind:z.enum(["edit","undo","restore","reconcile"]),related:uuid.optional(),changes:z.array(transition).max(32)});
export const correctionsSchema=z.strictObject({
  reference:uuid,revision:uuid,active:z.array(patch).max(32),pending:proposal.optional(),
  character:z.string().max(80).optional(),
  review:z.array(z.strictObject({patch,status:z.enum(["compatible","conflict","suspended"])})).max(32),
  history:z.array(record).max(28),
});
export const changesInput=z.strictObject({revision:uuid,requestId:uuid,changes:z.array(z.strictObject({target,raw})).min(1).max(12)});
export type Corrections=z.infer<typeof correctionsSchema>;
type Target=z.infer<typeof target>;
type Patch=z.infer<typeof patch>;
type Transition=z.infer<typeof transition>;
type RecordEntry=z.infer<typeof record>;
type ItemEdit=z.infer<typeof changesInput>["changes"][number];
export const emptyCorrections=(reference:string,revision:string):Corrections=>({reference,revision,active:[],review:[],history:[]});
const hash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const targetKey=(target:Target)=>target.kind==="gear" ? "slot:"+target.slot : "jewel:"+target.nodeId;
const named=(raw:string|null)=>raw===null ? "Vazio" : itemSummary(raw).slice(0,2400);

function context(build:PobBuild) {
  const {itemSetId,weaponSet,treeId,loadoutId}=build.active;
  const set=build.itemSets.find(entry=>entry.id===itemSetId);
  const tree=build.trees.find(entry=>entry.id===treeId);
  if (!set || !weaponSet) throw new Error("Confirme os conjuntos ativos no PoB2.");
  return {set,tree,weaponSet,identity:hash([itemSetId,set.title,weaponSet,treeId,tree?.title,tree?.version,
    loadoutId,build.className,build.ascendancy])};
}

/** Read a position from the selected context. A dangling item ID is unknown, not an empty slot. */
function position(build:PobBuild, target:Target) {
  const {set,tree,weaponSet,identity}=context(build);
  let itemId:string|null=null, declared=false;
  if (target.kind==="gear") {
    if (!isGearSlot(target.slot)) throw new Error("Slot de equipamento desconhecido.");
    const slot=set.slots.find(entry=>entry.name===target.slot);
    declared=!!slot;
    const weapon=/^Weapon [12](?: (Swap|Set 3))?$/.exec(target.slot);
    const expected=weapon ? weapon[1]==="Swap" ? 2 : weapon[1]==="Set 3" ? 3 : 1 : null;
    if (expected && expected!==weaponSet || slot?.weaponSet && slot.weaponSet!==weaponSet)
      throw new Error("O slot pertence a outro conjunto de armas.");
    if (!slot && /^(?:Charm [4-6]|Ring 3|Arm [12]|Leg [12])$/.test(target.slot))
      throw new Error("O snapshot não declara esse slot adicional.");
    itemId=slot?.itemId??null;
  } else {
    const socket=tree?.jewels.find(entry=>entry.nodeId===target.nodeId);
    if (!socket || !effectiveAllocation(allocations(tree).get(target.nodeId),weaponSet))
      throw new Error("A joia precisa estar em um encaixe alocado na árvore e no conjunto ativos.");
    itemId=socket.itemId;
    declared=true;
  }
  const item=itemId ? build.items.find(entry=>entry.id===itemId) : null;
  if (itemId && !item) throw new Error("O snapshot aponta para um item ausente.");
  const text=item?.raw??null;
  return {raw:text,identity,declared,fingerprint:hash([text,item?.modRanges??[]])};
}

export function materializeCorrections(source:PobBuild, active:Patch[]) {
  if (!active.length) return source;
  const {set,tree}=context(source);
  const effective=active.map(patch=>{
    const current=position(source,patch.target);
    if (patch.context!==current.identity || patch.original!==current.fingerprint)
      throw new Error("A correção pertence a outra referência ou seleção.");
    return patch.target.kind==="gear" ? {slot:patch.target.slot,itemSetId:set.id,raw:patch.raw}
      : {nodeId:patch.target.nodeId,treeId:tree!.id,raw:patch.raw};
  });
  return {...parsePob(applyEffectiveItems(source,effective)),source:source.source};
}

const gemBase=/^(?:(?:Time-Lost )?(?:Ruby|Sapphire|Emerald|Diamond)|Timeless Jewel)$/i;
function validateItem(target:Target, text:string, reference:string|null) {
  const safe=validateCorrectionText(text);
  const facts=itemFacts(safe);
  if (target.kind==="gear") {
    if (!compatibleItem(facts,target.slot)) throw new Error("Base incompatível com o slot.");
  } else {
    const before=itemFacts(reference??"");
    const charm=before.base?.endsWith(" Charm");
    if (charm ? !compatibleItem(facts,"Charm 1") :
      !gemBase.test(facts.base??"") || !gemBase.test(before.base??"") ||
      (before.base?.startsWith("Time-Lost ")!==facts.base?.startsWith("Time-Lost ")) ||
      (before.base==="Timeless Jewel")!==(facts.base==="Timeless Jewel") ||
      (!/^(unique|relic)$/i.test(before.rarity??"") && /^(unique|relic)$/i.test(facts.rarity??""))) {
      throw new Error("A joia não corresponde à classe ou à raridade comprovada para o encaixe.");
    }
  }
  return safe;
}

export function planChanges(source:PobBuild, active:Patch[], requested:ItemEdit[]) {
  const current=materializeCorrections(source,active);
  const keys=new Set<string>();
  const currentGear=equippedItems(current);
  const changes=requested.map(({target,raw}):Transition=>{
    const key=targetKey(target);
    if (keys.has(key)) throw new Error("Use apenas uma operação por slot ou nó.");
    keys.add(key);
    const base=position(source,target);
    const before=active.find(entry=>targetKey(entry.target)===key)??null;
    const beforeText=before ? before.raw : base.raw;
    const text=raw===null ? null : validateItem(target,raw,base.raw);
    if (beforeText===text) throw new Error("A build já registra essa situação.");
    const after=text===base.raw ? null : {target,raw:text,context:base.identity,original:base.fingerprint};
    return {target,before,after,beforeLabel:named(beforeText),afterLabel:named(text)};
  });
  // Validate the final weapon pair for the whole batch, including empty hands.
  const gear=changes.filter(change=>change.target.kind==="gear");
  const gearForComparison=currentGear.filter(item=>!gear.some(change=>change.target.kind==="gear" &&
    change.target.slot===item.slot && change.after?.raw===null));
  const swaps=gear.flatMap((change,index)=>change.target.kind==="gear" && change.after?.raw ?
    [{slot:change.target.slot,id:String(index),raw:change.after.raw}] : []);
  if (swaps.some(swap=>swap.slot.startsWith("Weapon "))) {
    const equipped=[...gearForComparison,...swaps.filter(swap=>!gearForComparison.some(item=>item.slot===swap.slot))
      .map(swap=>({slot:swap.slot,raw:"",itemId:"0"}))];
    compareItems(equipped,swaps.map(swap=>({...swap,updatedAt:""})),{swaps:swaps.map(swap=>({slot:swap.slot,itemId:swap.id}))});
  }
  materializeCorrections(source,applyTransitions(active,changes));
  return changes;
}

export function applyTransitions(active:Patch[],changes:Transition[]) {
  const byTarget=new Map(active.map(entry=>[targetKey(entry.target),entry]));
  for (const change of changes) {
    const key=targetKey(change.target);
    if (hash(byTarget.get(key)??null)!==hash(change.before)) throw new Error("O item mudou depois da revisão da proposta.");
    if (change.after) byTarget.set(key,change.after);
    else byTarget.delete(key);
  }
  if (byTarget.size>32) throw new Error("Máximo de 32 correções ativas por personagem.");
  return [...byTarget.values()];
}

export function remember(state:Corrections, entry:RecordEntry) {
  state.history=[...state.history,entry].slice(-28);
  while (state.history.length>1 && Buffer.byteLength(JSON.stringify(state.history))>640*1024) state.history.shift();
}

export function reverseChanges(source:PobBuild, state:Corrections, id:string) {
  const index=state.history.findIndex(entry=>entry.id===id);
  const original=state.history[index];
  if (!original || original.reference!==state.reference || original.status!=="approved" || !original.changes.length)
    throw new Error("A alteração selecionada não pode ser revertida nesta referência.");
  const keys=new Set(original.changes.map(change=>targetKey(change.target)));
  for (const key of [...keys]) if (/^slot:Weapon [12]/.test(key))
    keys.add(key.replace(/^slot:Weapon ([12])/,(_,hand:string)=>"slot:Weapon "+(hand==="1"?"2":"1")));
  if (state.history.slice(index+1).some(entry=>entry.status==="approved"&&entry.changes.some(change=>keys.has(targetKey(change.target)))))
    throw new Error("Uma alteração posterior usa o mesmo slot ou nó. Reverta a mais recente primeiro.");
  const inverse=original.changes.map(change=>({...change,before:change.after,after:change.before,
    beforeLabel:change.afterLabel,afterLabel:change.beforeLabel}));
  materializeCorrections(source,applyTransitions(state.active,inverse));
  return inverse;
}

export function restoreChanges(source:PobBuild,state:Corrections):Transition[] {
  return state.active.map(entry=>({target:entry.target,before:entry,after:null,
    beforeLabel:named(entry.raw),afterLabel:named(position(source,entry.target).raw)}));
}

export function reconcile(source:PobBuild, old:Corrections, next:Corrections, now:string, eventId:string) {
  next.history=old.history;
  if (old.pending) remember(next,{id:old.pending.id,at:now,reference:old.reference,previous:old.revision,next:next.revision,
    origin:"local_mcp",status:"stale",kind:old.pending.kind,related:old.pending.related,changes:old.pending.changes});
  const incorporated:Transition[]=[];
  const candidates=[...old.active,...old.review.map(entry=>entry.patch)];
  for (const patch of candidates) {
    try {
      const current=position(source,patch.target);
      if (old.character && old.character!==next.character || current.identity!==patch.context ||
        !current.declared && current.fingerprint!==patch.original)
        next.review.push({patch,status:"suspended"});
      else if (current.raw===patch.raw) incorporated.push({target:patch.target,before:patch,after:null,
        beforeLabel:named(patch.raw),afterLabel:named(current.raw)});
      else next.review.push({patch,status:current.fingerprint===patch.original?"compatible":"conflict"});
    } catch { next.review.push({patch,status:"suspended"}); }
  }
  if (incorporated.length) remember(next,{id:eventId,at:now,reference:next.reference,previous:old.revision,next:next.revision,
    origin:"pob",status:"incorporated",kind:"reconcile",changes:incorporated});
}

export function changesView(state:Corrections, source?:PobBuild) {
  const review=state.review.map(({patch,status})=>({target:patch.target,status,description:named(patch.raw)}));
  const display=({target,beforeLabel,afterLabel}:Transition)=>({
    target,before:beforeLabel,after:afterLabel,
  });
  return {reference:state.reference,revision:state.revision,active:state.active.map(entry=>entry.target),review,
    pending:state.pending ? {id:state.pending.id,at:state.pending.at,revision:state.pending.revision,
      changes:state.pending.changes.map(entry=>{
        const original=entry.before ? entry.before.raw : source ? position(source,entry.target).raw : null;
        return {...display(entry),beforeText:original ? itemDetails({raw:original,modRanges:[]}).rawText : null,
          afterText:entry.after?.raw ? itemDetails({raw:entry.after.raw,modRanges:[]}).rawText : null};
      })} : null,
    history:state.history.slice().reverse().map(({changes,...entry})=>({...entry,changes:changes.map(display)})),
  };
}
