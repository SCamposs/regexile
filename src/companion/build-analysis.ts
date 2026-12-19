import { createHash } from "node:crypto";
import { z } from "zod";
import { equippedItems, parsePob, selectContext } from "../domain/pob";
import { engineInfo, recommendPassives, simulate } from "../server/worker";
import { CharacterError, readBuildSnapshot } from "./character-state";
import { isGearSlot, itemSummary } from "./sheet-items";
import { comparison } from "./workbench";

const context = {
  profileId: z.uuid(),
  skillKey: z.string().min(1).max(128).optional(),
  importedAt: z.iso.datetime().optional(),
};
const analysisInput = z.discriminatedUnion("action", [
  z.strictObject({ action:z.literal("build.analysis"), ...context }),
  z.strictObject({ action:z.literal("build.compare"), ...context, slot:z.string().min(1).max(80), raw:z.string().min(1).max(8192) }),
  z.strictObject({
    action:z.literal("build.tree"), ...context, budget:z.number().int().min(1).max(5).optional(),
    objective:z.enum(["damage","defence"]).optional(),
  }),
]);

export async function desktopBuildCommand(request:unknown, options:{ treeTimeoutMs?:number } = {}) {
  const parsed=analysisInput.safeParse(request);
  if(!parsed.success) throw new CharacterError("Seleção de análise inválida.");
  const { data }=parsed;
  const snapshot=await readBuildSnapshot(data.profileId,data.importedAt);
  const imported=parsePob(snapshot.input);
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
  const main=named.find(choice=>choice.id===data.skillKey);
  if(data.skillKey && !main && data.action!=="build.analysis")
    throw new CharacterError("A habilidade selecionada mudou. Reavalie a build.");
  const selectedChoice=main ?? named.find(({group})=>group.id===imported.active.mainSkillId) ?? named[0];
  const selected=selectedChoice?.group;
  const build=selected ? selectContext(imported,{ mainSkillId:selected.id }) : imported;

  if(data.action==="build.tree") {
    const paths=await recommendPassives(build,{
      budget:data.budget,objective:data.objective,allowUnmodelledExisting:true,
    },AbortSignal.timeout(options.treeTimeoutMs ?? 100_000));
    await readBuildSnapshot(data.profileId,snapshot.importedAt);
    return {ok:true,...paths};
  }
  if(data.action==="build.compare") {
    const swaps=[{slot:data.slot,raw:data.raw}];
    try { comparison(build,swaps); }
    catch(error) { throw new CharacterError(error instanceof Error ? error.message : "Item incompatível com este espaço."); }
    const result=await simulate(build,swaps,AbortSignal.timeout(32_000));
    await readBuildSnapshot(data.profileId,snapshot.importedAt);
    if(result.status==="unavailable") throw new CharacterError(result.reason);
    const before=result.baseline.metrics,after=result.candidate.metrics;
    const delta=Object.fromEntries(Object.entries(after)
      .filter(([metric])=>Object.hasOwn(before,metric)).map(([metric,value])=>[metric,value-before[metric]]));
    return {ok:true,before,after,delta,limitations:result.limitations};
  }

  const engine=engineInfo();
  const baseline=await simulate(build,[],AbortSignal.timeout(27_000),{allowUnmodelledExisting:true});
  await readBuildSnapshot(data.profileId,snapshot.importedAt);
  const activeItems=build.itemSets.find(set=>set.id===build.active.itemSetId);
  const usableSlots=new Set(activeItems?.slots.filter(slot=>!slot.weaponSet || slot.weaponSet===build.active.weaponSet).map(slot=>slot.name));
  return {
    ok:true,
    profileId:data.profileId,importedAt:snapshot.importedAt,version:engine.version,engineAvailable:engine.available,
    level:build.level,skill:baseline.status==="calculated"?baseline.baseline.skill:selected?.label??null,
    skillKey:selectedChoice?.id??null,skills:named.map(({id,group})=>({
      id,label:group.label || group.gems.find(gem=>gem.enabled)?.name || `Grupo ${group.id}`,
    })),
    gear:equippedItems(build).filter(item=>isGearSlot(item.slot)&&usableSlots.has(item.slot))
      .map(item=>({slot:item.slot,description:itemSummary(item.raw)})),
    tree:build.trees.find(tree=>tree.id===build.active.treeId)??null,weaponSet:build.active.weaponSet,
    metrics:baseline.status==="calculated"?baseline.baseline.metrics:null,
    metricsError:baseline.status==="unavailable"?baseline.reason:undefined,
    unmodelledSlots:baseline.status==="calculated"?baseline.unmodelledSlots:undefined,
    limitations:baseline.status==="calculated"?baseline.limitations:undefined,
  };
}
