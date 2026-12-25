import { createHash } from "node:crypto";
import { z } from "zod";
import { equippedItems, parsePob, selectContext } from "../domain/pob";
import { engineInfo, recommendPassives, simulate } from "../server/worker";
import { CharacterError, readBuildSnapshot } from "./character-state";
import { gameName, isGearSlot, itemSummary } from "./sheet-items";
import { itemFacts } from "../domain/items";
import { grantedSocket } from "../domain/pob/passive-data";
import { comparison } from "./workbench";

const context = {
  profileId: z.uuid(),
  skillKey: z.string().min(1).max(128).optional(),
  importedAt: z.iso.datetime().optional(),
  effectiveRevision: z.uuid().optional(),
};
const analysisInput = z.discriminatedUnion("action", [
  z.strictObject({ action:z.literal("build.analysis"), ...context }),
  z.strictObject({ action:z.literal("build.compare"), ...context, slot:z.string().min(1).max(80), raw:z.string().min(1).max(8192) }),
  z.strictObject({
    action:z.literal("build.tree"), ...context, budget:z.number().int().min(1).max(5).optional(),
    objective:z.enum(["damage","defence"]).optional(),
    travelAttribute:z.enum(["Strength","Dexterity","Intelligence"]).optional(),
  }),
]);

export function selectSkill(input:string,requested?:string,fallback=false) {
  const imported=parsePob(input);
  const activeSet=imported.skillSets.find(set=>set.id===imported.active.skillSetId);
  const groups=activeSet?.groups.filter(group=>group.enabled && group.gems.some(gem=>gem.enabled) &&
    (imported.active.weaponSet===null || group.weaponSets.includes(imported.active.weaponSet))) ?? [];
  // Group positions may be renumbered by a fresh import. A changed group must
  // never inherit the old group's selection solely because its position matches.
  const choices=groups.map(group=>{
    const identity=group.gems.map(gem=>[gem.gemId??gem.name,gem.attributes.variantId??null,gem.enabled]);
    const key=createHash("sha256").update(JSON.stringify([identity,group.weaponSets,group.mainActiveSkill])).digest("hex");
    return {group,key};
  });
  const seen=new Set<string>(),duplicates=new Set<string>();
  for(const {key} of choices) {
    if(seen.has(key)) duplicates.add(key);
    seen.add(key);
  }
  const named=choices.map(({group,key})=>({group,id:duplicates.has(key)?`${key}:${group.id}`:key}));
  // Secondary keys bind the group, PoB selector position and actual effect ID.
  const effectKey=requested?.match(/^([^@]+)@([1-9]\d{0,2}):([A-Za-z0-9_]+)$/);
  const expectedEffect=effectKey?.[3];
  const main=named.find(choice=>choice.id===(effectKey?.[1]??requested));
  if(requested && !main && !fallback)
    throw new CharacterError("A habilidade selecionada mudou. Reavalie a build.");
  const selectedChoice=main ?? named.find(({group})=>group.id===imported.active.mainSkillId) ?? named[0];
  const selected=selectedChoice?.group;
  // parsePob created this request-local copy. Never write the selector to the snapshot.
  if(main && effectKey) main.group.mainActiveSkill=Number(effectKey[2]);
  const skillKey=main ? requested : selectedChoice?.id;
  const build=selected ? selectContext(imported,{ mainSkillId:selected.id }) : imported;
  return {build,named,selectedChoice,selected,skillKey,expectedEffect};
}

export async function desktopBuildCommand(request:unknown, options:{ treeTimeoutMs?:number } = {}) {
  const parsed=analysisInput.safeParse(request);
  if(!parsed.success) throw new CharacterError("Seleção de análise inválida.");
  const { data }=parsed;
  const snapshot=await readBuildSnapshot(data.profileId,data.importedAt,data.effectiveRevision);
  const {build,named,selectedChoice,selected,skillKey,expectedEffect}=selectSkill(snapshot.input,data.skillKey,data.action==="build.analysis");
  const extraCharms=snapshot.extendedCharms.length ? "O motor PoB2 empacotado só calcula três slots numerados de charm. Os slots adicionais ficam disponíveis na inspeção." : null;
  const verifySnapshot=()=>readBuildSnapshot(data.profileId,snapshot.importedAt,snapshot.effectiveRevision);

  if(data.action==="build.tree") {
    if (extraCharms) return {ok:true,status:"unavailable" as const,reason:extraCharms};
    const paths=await recommendPassives(build,{
      budget:data.budget,objective:data.objective,travelAttribute:data.travelAttribute,expectedEffect,
      allowUnmodelledExisting:true,allowUnresolvedPassives:true,
    },AbortSignal.timeout(options.treeTimeoutMs ?? 100_000));
    await verifySnapshot();
    return {ok:true,...paths};
  }
  if(data.action==="build.compare") {
    if(extraCharms) throw new CharacterError(extraCharms);
    const swaps=[{slot:data.slot,raw:data.raw}];
    try { comparison(build,swaps); }
    catch(error) { throw new CharacterError(error instanceof Error ? error.message : "Item incompatível com este espaço."); }
    // A partial modifier elsewhere in the loadout is constant on both sides.
    // Keep the replaced slot, its substitute and the full passive tree strict.
    const result=await simulate(build,swaps,AbortSignal.timeout(92_000),{allowUnmodelledExisting:true,expectedEffect});
    await verifySnapshot();
    if(result.status==="unavailable") throw new CharacterError(result.reason);
    const before=result.baseline.metrics,after=result.candidate.metrics;
    const delta=Object.fromEntries(Object.entries(after)
      .filter(([metric])=>Object.hasOwn(before,metric)).map(([metric,value])=>[metric,value-before[metric]]));
    return {ok:true,before,after,delta,limitations:result.limitations,skill:result.baseline.skill,
      skillKey:skillKey??null,unmodelledSlots:result.unmodelledSlots,version:result.engine.version};
  }

  const engine=engineInfo();
  const baseline=extraCharms ? {status:"unavailable" as const,reason:extraCharms} :
    await simulate(build,[],AbortSignal.timeout(47_000),{allowUnmodelledExisting:true,allowUnresolvedPassives:true,includeContext:true,expectedEffect});
  const effects=baseline.status==="calculated" ? baseline.effects?.map(effect=>({
    skillKey: selectedChoice?.id+"@"+effect.index+":"+effect.id,
    name:effect.name,selected:effect.index===baseline.selectedEffect,supports:effect.supports,
  })) : undefined;
  await verifySnapshot();
  const tree=build.trees.find(tree=>tree.id===build.active.treeId);
  const itemNames=new Map(build.items.map(item=>[item.id,gameName(itemFacts(item.raw).name)]));
  const activeItems=build.itemSets.find(set=>set.id===build.active.itemSetId);
  const usableSlots=new Set(activeItems?.slots.filter(slot=>!slot.weaponSet || slot.weaponSet===build.active.weaponSet).map(slot=>slot.name));
  return {
    ok:true,
    profileId:data.profileId,importedAt:snapshot.importedAt,effectiveRevision:snapshot.effectiveRevision,version:engine.version,engineAvailable:engine.available,
    level:build.level,className:build.className,ascendancy:build.ascendancy,
    skill:baseline.status==="calculated"?baseline.baseline.skill:selected?.label??null,
    skillKey:skillKey??null,effects,
    activeJewelNodeIds:baseline.status==="calculated"?baseline.activeJewels:undefined,
    skills:named.map(({id,group})=>({
      id,label:group.label || group.gems.find(gem=>gem.enabled)?.name || `Grupo ${group.id}`,
    })),
    gear:equippedItems(build).filter(item=>isGearSlot(item.slot)&&usableSlots.has(item.slot))
      .map(item=>({slot:item.slot,description:itemSummary(item.raw),
        corrected:snapshot.corrected.some(target=>target.kind==="gear"&&target.slot===item.slot)})),
    tree:tree ? {...tree,jewels:tree.jewels.map(socket=>({...socket,
      name:itemNames.get(socket.itemId),socketName:grantedSocket(tree,socket.nodeId),
      confirmed:baseline.status==="calculated"?baseline.activeJewels?.includes(socket.nodeId):undefined,
    }))} : null,weaponSet:build.active.weaponSet,
    metrics:baseline.status==="calculated"?baseline.baseline.metrics:null,
    metricsError:baseline.status==="unavailable"?baseline.reason:undefined,
    unmodelledSlots:baseline.status==="calculated"?baseline.unmodelledSlots:undefined,
    unresolvedPassives:baseline.status==="calculated"?baseline.unresolvedPassives:undefined,
    limitations:baseline.status==="calculated"?baseline.limitations:undefined,
  };
}
