import { z } from "zod";
import { parsePob, type PobBuild, type PobSwap } from "../domain/pob";
import { child, elements, readPob, serialize, type Xml } from "../domain/pob/xml";
import { simulate } from "../server/worker";
import { CharacterError } from "./character-state";
import { comparison } from "./workbench";
import { selectSkill } from "./build-analysis";

export const swapInput=z.strictObject({slot:z.string().min(1).max(80),item:z.string().min(1).max(8192)});
export const gemInput=z.strictObject({socket:z.int().min(1).max(32),level:z.int().min(1).max(40).optional(),
  quality:z.int().min(0).max(40).optional(),enabled:z.boolean().optional()});
export const metric=z.enum(["AverageHit","TotalDPS","Life","EnergyShield","TotalEHP","FireResist","ColdResist","LightningResist","ChaosResist","Spirit"]);

// The XML is derived exclusively from the private snapshot. Accept only typed
// scalar edits, never XML, formulas or arbitrary configuration from a tool.
export function gemScenario(build:PobBuild,edits:z.infer<typeof gemInput>[]) {
  const {root}=readPob(build.original);
  const skills=child(root,"Skills");
  const sets=elements(skills,"SkillSet");
  const selected=sets.length?sets.find(set=>set.attrs.id===build.active.skillSetId):skills;
  const group=elements(selected,"Skill").filter(s=>s.attrs.removed!=="true")[Number(build.active.mainSkillId)-1];
  const seen=new Set<number>();
  for(const {socket,level,quality,enabled} of edits) {
    const gem=elements(group,"Gem")[socket-1];
    if(!gem || seen.has(socket) || (level===undefined && quality===undefined && enabled===undefined))
      throw new CharacterError("Indique uma alteração por posição válida do grupo.");
    seen.add(socket);
    for(const [key,value] of Object.entries({level,quality,enabled}))
      if(value!==undefined) gem.attrs[key]=String(value);
  }
  return serialize(root);
}

function ensure(parent:Xml,name:string) {
  const existing=child(parent,name);
  if(existing) return existing;
  const created={name,attrs:{} as Record<string,string>,content:[]};
  parent.content.push(created);
  return created;
}

export function passiveScenario(build:PobBuild,nodes:number[],attributes:{nodeId:number;attribute:string}[]) {
  const {root}=readPob(build.original);
  const spec=elements(child(root,"Tree"),"Spec")[Number(build.active.treeId)-1];
  if(!spec || !nodes.length) throw new CharacterError("Nenhum ponto novo para simular.");
  spec.attrs.nodes=[spec.attrs.nodes,...nodes].filter(Boolean).join(",");
  if(attributes.length){
    const attrs=ensure(ensure(spec,"Overrides"),"AttributeOverride").attrs;
    for(const [key,name] of [["strNodes","Strength"],["intNodes","Intelligence"],["dexNodes","Dexterity"]]){
      const old=(attrs[key]??"").split(",").filter(id=>id && !nodes.includes(Number(id)));
      attrs[key]=[...old,...attributes.filter(a=>a.attribute===name).map(a=>a.nodeId)].join(",");
    }
  }
  return serialize(root);
}

export type Selection=ReturnType<typeof selectSkill>;
export function scenarioSelection(input:string,original:Selection) {
  const build=parsePob(input);
  const group=build.skillSets.find(s=>s.id===original.build.active.skillSetId)?.groups.find(g=>g.id===original.build.active.mainSkillId);
  if(!group || !original.selected) throw new CharacterError("Escolha uma habilidade válida.");
  build.active={...original.build.active};
  group.mainActiveSkill=original.selected.mainActiveSkill;
  return build;
}

export async function evaluateScenario(selection:Selection,signal:AbortSignal,swaps:PobSwap[]=[],modified?:PobBuild) {
  if(new Set(swaps.map(s=>s.slot)).size!==swaps.length) throw new CharacterError("Use apenas um item por espaço.");
  if(swaps.length) {
    try { comparison(selection.build,swaps); }
    catch { throw new CharacterError("Confira o slot e o texto em inglês de cada item identificado."); }
  }
  const options={allowUnmodelledExisting:true,expectedEffect:selection.expectedEffect};
  const first=await simulate(selection.build,swaps,signal,options);
  if(first.status!=="calculated") throw new CharacterError(first.reason);
  const second=modified?await simulate(modified,[],signal,options):first;
  if(second.status!=="calculated") throw new CharacterError(second.reason);
  if(first.baseline.skill!==second.candidate.skill) throw new CharacterError("A habilidade mudou no cenário. Escolha o mesmo efeito.");
  const before=first.baseline.metrics,after=second.candidate.metrics;
  const delta=Object.fromEntries(Object.keys(before).filter(k=>Object.hasOwn(after,k)).map(k=>[k,after[k]-before[k]]));
  return {skill:first.baseline.skill,before,after,delta,engine:first.engine.version,
    partialSlots:[...new Set([...(first.unmodelledSlots??[]),...(second.unmodelledSlots??[])])],
    limitations:[...new Set([first.limitations,second.limitations])],saved:false};
}
