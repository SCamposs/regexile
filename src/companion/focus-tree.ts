import type { BuildFocus } from "./build-focus";

export function focusTreeAllocations(focus: BuildFocus | undefined, level: number | null) {
  const result = new Map<number, number>();
  if (!focus) return result;
  if (focus.source === "pob") {
    if (focus.treeVersion !== "1_0") return result;
    for (const id of focus.nodes) result.set(id, 0);
    for (const {id, weaponSet} of focus.weaponNodes) if (result.has(id)) result.set(id, weaponSet);
  } else {
    for (const {nodeId, weapon_set, level_interval} of focus.passives) {
      if (nodeId === undefined) continue;
      if (typeof level_interval === "number" && (level === null || level < level_interval)) continue;
      if (Array.isArray(level_interval) && (level === null || level < level_interval[0] || level > level_interval[1])) continue;
      result.set(nodeId, weapon_set ?? 0);
    }
  }
  return result;
}

export function compareFocusTree(current: ReadonlyMap<number, number>, target: ReadonlyMap<number, number>, visible: ReadonlySet<number>) {
  const missing = new Set<number>(), outside = new Set<number>(), reassigned = new Set<number>();
  for (const [id, mode] of target) {
    if (!visible.has(id)) continue;
    if (!current.has(id)) missing.add(id);
    else if (current.get(id) !== mode) reassigned.add(id);
  }
  for (const id of current.keys()) if (visible.has(id) && !target.has(id)) outside.add(id);
  return {missing, outside, reassigned};
}
