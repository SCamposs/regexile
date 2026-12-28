import {actions,attributeMap,modes} from "./transition";
import type {PobTree} from "../domain/pob/types";
import { z } from "zod";
import type { PassiveIndex } from "../domain/pob/passive-data";
import { plainText } from "./recommendations";

const id = z.int().min(1).max(65_535);
const reason = plainText(240);
const strategy = z.enum(["focus", "independent"]);
const pointBudget = z.int().min(1).max(120);
const level = z.int().min(1).max(100);

const attributes = z.array(z.strictObject({
  nodeId: id, attribute: z.enum(["Strength", "Dexterity", "Intelligence"]),
})).max(120).optional();

const edit = z.strictObject({nodeId:id,action:z.enum(actions),reason});
const savedEdit = edit.extend({from:z.int().min(0).max(3),previous:z.string().max(16).optional()});
export const passivePlanInput = z.strictObject({
  revision: z.uuid(), strategy, pointBudget:z.int().min(0).max(120),
  edits:z.array(edit).max(120).optional(),
  skillKey:z.string().min(1).max(128).optional(),
  travelAttribute:z.enum(["Strength","Dexterity","Intelligence"]).optional(), focusLevel: level.optional(),
  priorities: z.array(z.strictObject({nodeId: id, reason})).max(120).default([]),
  exactNodeIds: z.array(id).min(1).max(120).optional(), attributes,
});
export const passivePlanRecord = z.strictObject({
  importedAt: z.iso.datetime(), createdAt: z.iso.datetime(), strategy, focusLevel: level.nullable(),
  priorities: z.array(z.strictObject({nodeId: id, reason, points: pointBudget,
    path:z.array(id).min(2).max(121)})).max(120), attributes,
  edits:z.array(savedEdit).max(120).optional(),
  points:z.int().min(0).max(120),
  baseline:z.array(z.int()).max(6000).optional(),
  stale:z.boolean().optional(),
  impact:z.strictObject({skill:z.string().max(200),delta:z.record(z.string(),z.number()),partial:z.boolean()}).optional(),
});
export type PassivePlan = z.infer<typeof passivePlanRecord>;

export function retainPassivePlan(plan:PassivePlan, current:ReadonlyMap<number,number>, importedAt:string, tree?:PobTree) {
  const attrs=attributeMap(tree);
  const stale={...plan,importedAt,impact:undefined,stale:true};
  if(plan.stale)return stale;
  const touched=new Set(plan.edits?.map(e=>e.nodeId));
  const added=new Set(plan.priorities.flatMap(p=>p.path.slice(1)));
  if(plan.baseline){
    const before=new Set(plan.baseline);
    for(const [id,mode] of current)if(!touched.has(id)&&!added.has(id)&&!before.has(id*4+mode))return stale;
    for(const key of before)if(!touched.has(Math.floor(key/4))&&current.get(Math.floor(key/4))!==key%4)return stale;
  }
  for(const {nodeId,action,from,previous} of plan.edits??[]){
    const actual=current.get(nodeId);
    if(action==="remove"&&actual===undefined)continue;
    if(actual===undefined||actual!==from&&actual!==modes[action])return stale;
    if(previous&&attrs.get(nodeId)!==previous&&attrs.get(nodeId)!==action)return stale;
  }
  if(plan.attributes?.some(a=>current.has(a.nodeId)&&attrs.get(a.nodeId)!==a.attribute))return stale;
  const reachable = new Set([...current].filter(([,weapon])=>weapon===0).map(([id])=>id));
  for(const edit of plan.edits??[])if(edit.action==="shared")reachable.add(edit.nodeId);
  for (const {path} of plan.priorities) {
    const [root,...steps] = path;
    if (steps.some(id=>current.has(id) && current.get(id)!==0) ||
        (!reachable.has(root) && !steps.every(id=>reachable.has(id)))) return plan.baseline?stale:undefined;
    for (const id of steps) reachable.add(id);
  }
  return plan.impact?{...plan,importedAt,impact:undefined}:{...plan,importedAt};
}

export function routePassivePlan(graph: PassiveIndex, current: ReadonlyMap<number, number>,
  {priorities, pointBudget, exactNodeIds, attributes, edits=[],travelAttribute}: Omit<z.infer<typeof passivePlanInput>, "revision" | "strategy">,
  focus?: ReadonlyMap<number, number>,tree?:PobTree) {
  // Use PoB's logical links, including the invisible class exits. Older maps
  // and test fixtures only have drawn edges.
  const adjacency = new Map<number, number[]>();
  for (const node of graph.nodes) if (node.links) adjacency.set(node.id,node.links);
  for (const [a,b] of graph.edges) {
    if (!a.links) adjacency.set(a.id,[...(adjacency.get(a.id) ?? []),b.id]);
    if (!b.links) adjacency.set(b.id,[...(adjacency.get(b.id) ?? []),a.id]);
  }
  // Break equal-distance ties in favour of class passives over generic travel.
  for (const [id,links] of adjacency) adjacency.set(id,[...links].sort((a,b)=>
    Number(!!graph.byId.get(a)?.isAttribute)-Number(!!graph.byId.get(b)?.isAttribute) || a-b));
  const allocated=new Map(current);
  const changed=new Set<number>();
  const attrs=attributeMap(tree);
  const saved:NonNullable<PassivePlan["edits"]>=[];
  function connected(set:number){
    const reached=new Set([...allocated.keys()].filter(id=>graph.byId.get(id)?.type==="Class start"));
    for(const id of reached) for(const next of adjacency.get(id)??[]){
      if((allocated.get(next)===0||allocated.get(next)===set)&&graph.byId.get(next)?.planEligible)reached.add(next);
    }
    return reached;
  }
  for(const step of edits){
    const {nodeId,action}=step;
    const from=allocated.get(nodeId);
    const node=graph.byId.get(nodeId);
    if(from===undefined||!node?.planEligible||node.isFreeAllocate||changed.has(nodeId)||tree?.jewels.some(j=>j.nodeId===nodeId))
      throw new Error("Nó repetido, protegido, com joia ou não alocado: #"+nodeId);
    changed.add(nodeId);
    const mode=modes[action];
    if(focus && (action==="remove"?focus.has(nodeId):focus.get(nodeId)!==(mode??from)))
      throw new Error("Alteração incompatível com o foco: #"+nodeId);
    if(action!=="remove"&&mode===undefined){
      if(!node.isAttribute||attrs.get(nodeId)===action)throw new Error("Troca de atributo inválida: #"+nodeId);
      saved.push({...step,from,previous:attrs.get(nodeId)});
      continue;
    }
    if(mode===3&&![...current].some(([id,set])=>set===3||
        graph.byId.get(id)?.stats.some(stat=>stat==="Gain an additional Weapon Set")))
      throw new Error("O terceiro conjunto de armas não está disponível nesta árvore.");
    if(mode===from)throw new Error("O nó já usa esse conjunto: #"+nodeId);
    const sets=[0,1,2,3];
    const before=sets.map(connected);
    if(!before[from].has(nodeId))throw new Error("Não foi possível validar a conexão de #"+nodeId);
    if(action==="remove")allocated.delete(nodeId);
    else allocated.set(nodeId,mode!);
    for(const set of sets){
      const after=connected(set);
      if(set===mode&&!after.has(nodeId))throw new Error("Sem caminho neste conjunto para #"+nodeId);
      for(const id of before[set])if(id!==nodeId&&!after.has(id))
        throw new Error("Alterar #"+nodeId+" desconecta #"+id+". Revise a ordem da rota.");
    }
    saved.push({...step,from});
  }
  const roots = new Set([...allocated].filter(([id,mode])=>{
    const node = graph.byId.get(id);
    return mode===0 && (node?.planEligible || node?.type==="Class start");
  }).map(([id])=>id));
  const result: PassivePlan["priorities"] = [];
  const allowed = (id:number) => !changed.has(id) && graph.byId.get(id)?.planEligible === true && !allocated.has(id) &&
    (!focus || focus.get(id) === 0);
  if (exactNodeIds) {
    // An ordered export must never acquire a shortcut or an unrequested node.
    const ids = new Set(exactNodeIds);
    const notes = new Map(priorities.map(p=>[p.nodeId,p.reason]));
    if (ids.size!==exactNodeIds.length || notes.size!==priorities.length ||
        priorities.some(p=>!ids.has(p.nodeId))) throw new Error("Confira IDs repetidos ou prioridades fora da rota exata.");
    let path:number[]=[];
    const finish = () => {
      const nodeId = path.at(-1)!;
      result.push({nodeId,path,points:path.length-1,reason:notes.get(nodeId) ?? "Seguir a ordem da rota indicada."});
      path=[];
    };
    for (const id of exactNodeIds) {
      if (allocated.get(id)===0 && graph.byId.get(id)?.planEligible && (!focus || focus.get(id)===0)) continue;
      if (!allowed(id)) throw new Error("Nó incompatível com a rota compartilhada ou o foco: #"+id);
      const links = adjacency.get(id) ?? [];
      if (path.length && !links.includes(path.at(-1)!)) finish();
      if (!path.length) {
        const root = links.find(link=>roots.has(link));
        if (root===undefined) throw new Error("O nó #"+id+" exige uma conexão anterior. Confira a ordem dos pontos.");
        path=[root];
      }
      path.push(id);
      roots.add(id);
      if (notes.has(id)) finish();
    }
    if (path.length) finish();
  } else if (!priorities.length&&!edits.length) throw new Error("Informe prioridades ou uma sequência exata de pontos.");
  const seen = new Set<number>();
  let total = result.reduce((sum,entry)=>sum+entry.points,0);
  if (total>pointBudget) throw new Error("A rota exige "+total+" pontos e supera o limite de "+pointBudget+".");
  for (const priority of exactNodeIds ? [] : priorities) {
    const {nodeId} = priority;
    if (seen.has(nodeId) || allocated.has(nodeId)) throw new Error(`O nó #${nodeId} já está na árvore ou foi repetido.`);
    seen.add(nodeId);
    if (roots.has(nodeId)) continue; // Already reached while taking a higher priority.
    if (!allowed(nodeId)) throw new Error(`O nó #${nodeId} não pode entrar neste plano de pontos compartilhados.`);

    const queue = [...roots];
    const previous = new Map<number, number | null>(queue.map(id=>[id,null]));
    for (let index=0; index<queue.length && !previous.has(nodeId); index++) {
      const from = queue[index];
      for (const next of adjacency.get(from) ?? []) {
        if (previous.has(next) || !allowed(next)) continue;
        previous.set(next, from);
        queue.push(next);
      }
    }
    if (!previous.has(nodeId)) throw new Error(`Não encontrei uma rota compartilhada conectada até o nó #${nodeId}.`);
    const path = [nodeId];
    for (let from = previous.get(nodeId); from != null; from = previous.get(from)) path.push(from);
    path.reverse();
    const points = path.length - 1;
    total += points;
    if (total > pointBudget) throw new Error(`O plano passa do limite de ${pointBudget} pontos ao chegar ao nó #${nodeId}.`);
    for (const id of path) roots.add(id);
    result.push({...priority,path,points});
  }
  const planned = new Set(result.flatMap(p=>p.path.slice(1)));
  if (attributes && (new Set(attributes.map(a=>a.nodeId)).size!==attributes.length ||
      attributes.some(a=>!graph.byId.get(a.nodeId)?.isAttribute ||
        (!planned.has(a.nodeId) && !(exactNodeIds?.includes(a.nodeId) && allocated.get(a.nodeId)===0)))))
    throw new Error("Escolha um único atributo por nó de atributo da rota.");
  const choices=attributes?.filter(a=>planned.has(a.nodeId))??[];
  if(travelAttribute)for(const nodeId of planned)if(graph.byId.get(nodeId)?.isAttribute&&!choices.some(a=>a.nodeId===nodeId))
    choices.push({nodeId,attribute:travelAttribute});
  return {priorities:result,points:total,attributes:choices.length?choices:undefined,
    ...(saved.length?{edits:saved}:{} )};
}
