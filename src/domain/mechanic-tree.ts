export type TreeNode = {
  id: number;
  x: number;
  y: number;
  kind: "root" | "minor" | "notable" | "choice";
  name: string;
  effects: readonly string[];
  symbol?: "deferral" | "reroll" | "rite" | "crown" | "reward" | "tribute" | "wildwood";
  requires?: string;
  options?: readonly { name: string; effect?: string }[];
};

export type TreeEdge = readonly [from: number, to: number, bend?: number];

export type TreeRoute = {
  id: string;
  label: string;
  nodes: readonly number[];
  optional?: readonly number[];
  choices?: Readonly<Record<number, string>>;
};

export type MechanicTreeData = {
  name: string;
  patch: string;
  width: number;
  height: number;
  root: number;
  nodes: readonly TreeNode[];
  edges: readonly TreeEdge[];
  routes: readonly [TreeRoute, ...TreeRoute[]];
  initialNode?: number;
};

// Join each target to the root through the exported graph, including travel nodes.
export function routeToTargets(root: number, edges: readonly TreeEdge[], targets: readonly number[]) {
  const neighbours = new Map<number, number[]>();
  for (const [a, b] of edges) {
    neighbours.set(a, [...(neighbours.get(a) ?? []), b]);
    neighbours.set(b, [...(neighbours.get(b) ?? []), a]);
  }
  const parent = new Map<number, number | null>([[root, null]]);
  const queue = [root];
  for (const id of queue) {
    for (const adjacent of neighbours.get(id) ?? []) {
      if (parent.has(adjacent)) continue;
      parent.set(adjacent, id);
      queue.push(adjacent);
    }
  }
  const route = new Set<number>();
  for (const target of targets) {
    if (!parent.has(target)) throw new Error(`Atlas node ${target} is disconnected from root ${root}`);
    for (let id: number | null = target; id !== null && !route.has(id); id = parent.get(id) ?? null) route.add(id);
  }
  return [...route].filter(id => id !== root);
}
