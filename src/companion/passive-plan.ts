import { z } from "zod";
import type { PassiveIndex } from "../domain/pob/passive-data";

const id = z.int().min(1).max(65_535);
const reason = z.string().trim().min(1).max(240).regex(/^[^\p{Cc}\p{Cf}]+$/u);
const strategy = z.enum(["focus", "independent"]);
const pointBudget = z.int().min(1).max(120);
const level = z.int().min(1).max(100);

export const passivePlanInput = z.strictObject({
  revision: z.uuid(), strategy, pointBudget, focusLevel: level.optional(),
  priorities: z.array(z.strictObject({nodeId: id, reason})).min(1).max(24),
});
export const passivePlanRecord = z.strictObject({
  importedAt: z.iso.datetime(), createdAt: z.iso.datetime(), strategy, focusLevel: level.nullable(),
  priorities: z.array(z.strictObject({nodeId: id, reason, points: pointBudget,
    path:z.array(id).min(2).max(121)})).min(1).max(24),
  points: pointBudget,
});
export type PassivePlan = z.infer<typeof passivePlanRecord>;

export function retainPassivePlan(plan:PassivePlan, current:ReadonlyMap<number,number>, importedAt:string) {
  const reachable = new Set([...current].filter(([,weapon])=>weapon===0).map(([id])=>id));
  for (const {path} of plan.priorities) {
    const [root,...steps] = path;
    if (steps.some(id=>current.has(id) && current.get(id)!==0) ||
        (!reachable.has(root) && !steps.every(id=>reachable.has(id)))) return undefined;
    for (const id of steps) reachable.add(id);
  }
  return {...plan,importedAt};
}

export function routePassivePlan(graph: PassiveIndex, allocated: ReadonlyMap<number, number>,
  {priorities, pointBudget}: Pick<z.infer<typeof passivePlanInput>, "priorities" | "pointBudget">,
  focus?: ReadonlyMap<number, number>) {
  const adjacency = new Map<number, number[]>();
  for (const [a,b] of graph.edges) {
    const fromA = adjacency.get(a.id) ?? [], fromB = adjacency.get(b.id) ?? [];
    fromA.push(b.id);
    fromB.push(a.id);
    adjacency.set(a.id,fromA);
    adjacency.set(b.id,fromB);
  }
  const roots = new Set([...allocated].filter(([id,mode])=>{
    const node = graph.byId.get(id);
    return mode===0 && (node?.planEligible || node?.type==="Class start");
  }).map(([id])=>id));
  const result: PassivePlan["priorities"] = [];
  const seen = new Set<number>();
  let total = 0;
  for (const priority of priorities) {
    const {nodeId} = priority;
    if (seen.has(nodeId) || allocated.has(nodeId)) throw new Error(`O nó #${nodeId} já está na árvore ou foi repetido.`);
    seen.add(nodeId);
    if (roots.has(nodeId)) continue; // Already reached while taking a higher priority.
    const allowed = (id:number) => graph.byId.get(id)?.planEligible === true && !allocated.has(id) &&
      (!focus || focus.get(id) === 0);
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
  return {priorities:result,points:total};
}
