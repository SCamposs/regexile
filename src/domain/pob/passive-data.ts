import type { PobTree } from "./types";

export interface Passive {
  id: number;
  name: string;
  key: string;
  x: number;
  y: number;
  type: string;
  stats: string[];
  icon?: [number, number, number, number];
  out: number[];
  planEligible?: boolean;
}

export interface PassiveIndex {
  nodes: Passive[];
  byId: Map<number, Passive>;
  edges: [Passive, Passive][];
  searchable: Map<number, string>;
}

export function indexPassives(data: { version: string; nodes: Passive[] }): PassiveIndex {
  if (data.version !== "1.0.0" || !data.nodes?.length || data.nodes.length > 10_000) throw new Error("Unexpected tree data");
  const byId = new Map<number, Passive>();
  const searchable = new Map<number, string>();
  for (const node of data.nodes) {
    if (![node.id, node.x, node.y].every(Number.isFinite) || byId.has(node.id)) throw new Error("Invalid tree coordinate or ID");
    byId.set(node.id, node);
    searchable.set(node.id, [node.name, node.key, node.id, node.type, ...node.stats].join(" ").toLowerCase());
  }
  const edges: [Passive, Passive][] = [];
  for (const node of data.nodes) for (const target of node.out) {
    const end = byId.get(target);
    if (end) edges.push([node, end]);
  }
  return { nodes: data.nodes, byId, edges, searchable };
}

export function allocations(spec?: PobTree) {
  const selected = new Map<number, number>();
  if (spec?.version !== "1_0") return selected;
  for (const id of spec.nodes) selected.set(id, 0);
  for (const weapon of [1, 2, 3] as const) {
    for (const id of spec.weapons[weapon]) if (selected.has(id)) selected.set(id, weapon);
  }
  return selected;
}

export function allocationLabel(value: number | undefined) {
  if (value === undefined) return "Unallocated";
  return value ? `Weapon set ${value}` : "Shared";
}

export function nodeDelta(active: Map<number, number>, previous: Map<number, number> | null, id: number) {
  if (!previous || active.get(id) === previous.get(id)) return "";
  if (!previous.has(id)) return "Added";
  if (!active.has(id)) return "Removed";
  return "Reassigned";
}

export function effectiveAllocation(allocation: number | undefined, weapon: number | null) {
  return allocation === 0 || allocation === weapon;
}

export function searchPassives(graph: PassiveIndex, current: Map<number, number>, previous: Map<number, number> | null,
  weapon: number | null, scope: string, query: string) {
  const tokens = query.trim().toLowerCase().split(/\s+/);
  const exact = tokens.find(token => /^#\d+$/.test(token));
  const candidate = exact && graph.byId.get(Number(exact.slice(1)));
  const entries = exact ? (candidate ? [candidate] : []) : graph.nodes;
  return entries.filter(node => {
    if (scope === "allocated" && !current.has(node.id)) return false;
    if (scope === "active" && !effectiveAllocation(current.get(node.id), weapon)) return false;
    if (scope === "changes" && !nodeDelta(current, previous, node.id)) return false;
    const search = graph.searchable.get(node.id)!;
    return tokens.every(token => token === exact || search.includes(token));
  });
}
