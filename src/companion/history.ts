import { z } from "zod";
import { parsePob, diffBuilds } from "../domain/pob";
import { simulate } from "../server/worker";
import { readHistory, readBuildSnapshot, CharacterError } from "./character-state";
import { selectSkill } from "./build-analysis";
import { focusTreeAllocations } from "./focus-tree";

const query=z.object({profileId:z.uuid(),effectiveRevision:z.uuid(),id:z.uuid().optional(),skillKey:z.string().max(128).optional()});
export async function buildHistory(input:unknown) {
  const {profileId,effectiveRevision,id,skillKey}=query.parse(input);
  const data=await readHistory(profileId,effectiveRevision);
  const snapshot=await readBuildSnapshot(profileId,undefined,effectiveRevision);
  const current=parsePob(snapshot.input);
  const nodes=new Set(current.trees.find(t=>t.id===current.active.treeId)?.nodes);
  const level=current.level;
  const focus=data.focus;
  const milestones=focus ? [...new Set([level,focus.targetLevel].filter((n):n is number=>!!n && n>0))].map(stage=>{
    const target=focusTreeAllocations(focus,stage);
    return {stage,total:target.size,missing:[...target.keys()].filter(n=>!nodes.has(n)).length};
  }).filter(m=>m.total) : [];
  const entries=data.entries.map(({input:oldInput,...entry})=>{
    const delta=diffBuilds(parsePob(oldInput),current);
    return {...entry,gear:delta.equipment,skills:delta.skills.length,tree:delta.tree.length,
      differentConfig:delta.configuration.some(c=>!c.endsWith("· Character level"))};
  });
  const result={ok:true,retention:data.retention,entries,milestones,upgrades:data.upgrades};
  if(!id) return result;
  const old=data.entries.find(e=>e.id===id);
  if(!old || !skillKey) throw new CharacterError("Escolha uma revisão e uma habilidade.");
  if(entries.find(e=>e.id===id)?.differentConfig) throw new CharacterError("Configurações diferentes. Compare apenas as mudanças estruturais.");
  const before=selectSkill(old.input,skillKey);
  const after=selectSkill(snapshot.input,skillKey);
  if(before.build.active.weaponSet!==after.build.active.weaponSet || snapshot.extendedCharms.length)
    throw new CharacterError("O conjunto de armas ou os espaços de amuletos impedem a comparação.");
  const measure=async (selection:typeof before)=>{
    const result=await simulate(selection.build,[],AbortSignal.timeout(45000),{expectedEffect:selection.expectedEffect,allowUnmodelledExisting:true});
    if(result.status!=="calculated") throw new CharacterError(result.reason);
    return result;
  };
  const a=await measure(before),b=await measure(after);
  const fresh=await readHistory(profileId,effectiveRevision);
  if(!fresh.entries.some(e=>e.id===id)||a.baseline.skill!==b.baseline.skill)
    throw new CharacterError("A revisão ou a habilidade mudou.");
  return {...result,comparison:{skill:a.baseline.skill,before:a.baseline.metrics,after:b.baseline.metrics,
    partial:!!(a.unmodelledSlots?.length || b.unmodelledSlots?.length)}};
}
export type HistoryData=Awaited<ReturnType<typeof buildHistory>>;
