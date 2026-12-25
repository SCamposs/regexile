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
  isFreeAllocate?: boolean;
  isAttribute?: boolean;
  links?: number[];
  variants?: Record<string, { name: string; stats: string[] }>;
}

export interface PassiveIndex {
  nodes: Passive[];
  byId: Map<number, Passive>;
  edges: [Passive, Passive][];
  searchable: Map<number, string>;
}

export function indexPassives(data: { version: string; nodes: Passive[] },
  current?: ReadonlyMap<number, number>, className?: string | null, ascendancy?: string | null): PassiveIndex {
  if (data.version !== "1.0.0" || !data.nodes?.length || data.nodes.length > 10_000) throw new Error("Unexpected tree data");
  const byId = new Map<number, Passive>();
  const searchable = new Map<number, string>();
  const nodes = data.nodes.map(node => {
    const variant = node.variants?.[className ?? ""] ?? node.variants?.[ascendancy ?? ""];
    if (!variant) return node;
    return { ...node, name: variant.name, stats: variant.stats };
  });
  for (const [index, node] of nodes.entries()) {
    if (![node.id, node.x, node.y].every(Number.isFinite) || byId.has(node.id)) throw new Error("Invalid tree coordinate or ID");
    byId.set(node.id, node);
    searchable.set(node.id, [node.name, data.nodes[index].name, node.key, node.id, node.type, ...node.stats].join(" ").toLowerCase());
  }
  const edges: [Passive, Passive][] = [];
  for (const node of nodes) for (const target of node.out) {
    const end = byId.get(target);
    if (end) edges.push([node, end]);
  }
  // PoB omits class-start connectors from its artwork. Show only the active start.
  for (const start of nodes) if (start.type === "Class start" && current?.has(start.id)) {
    for (const id of new Set(start.links)) {
      const end = byId.get(id);
      if (end?.planEligible) edges.push([start, end]);
    }
  }
  return { nodes, byId, edges, searchable };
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

// PoB2 0.28.0 TreeData/1_0 aliasPassiveSocket entries. A socketed item
// is inspectable even when its granting anoint/item is currently inactive.
const grantedSockets = new Map<number,string>([
  [11184,"Zarokh's Gift"],
  ...[62152,26178,23960,39087,3367].map(id=>[id,"Sinister Jewel Socket"] as const),
]);

export function grantedSocket(tree:PobTree,id:number) {
  return tree.version==="1_0" ? grantedSockets.get(id) : undefined;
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
