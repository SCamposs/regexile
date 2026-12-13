import type { PobBuild, PobEquipment } from "./types";

export function equippedItems(build: Pick<PobBuild, "active" | "itemSets" | "items">): PobEquipment[] {
  const set = build.itemSets.find(s => s.id === build.active.itemSetId);
  const items = new Map(build.items.map(item => [item.id, item.raw]));
  return set?.slots.flatMap(slot => {
    if (!slot.itemId || (slot.weaponSet && slot.weaponSet !== build.active.weaponSet)) return [];
    const raw = items.get(slot.itemId);
    return raw ? [{ slot: slot.name, itemId: slot.itemId, raw }] : [];
  }) ?? [];
}
