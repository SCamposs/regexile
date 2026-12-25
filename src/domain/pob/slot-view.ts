import { allocations, effectiveAllocation } from "./passive-data";
import { gameName } from "../item-inspection";
import type { PobBuild } from "./types";
import { equippedItems } from "./equipment";

// Only a literal zero proves an empty PoB slot. Missing references stay visible.
export function slotView(build: Pick<PobBuild, "active" | "items" | "itemSets" | "trees">) {
  const selected = build.itemSets.find(set => set.id === build.active.itemSetId);
  const equipped = new Map(equippedItems(build).map(item => [item.slot, item.raw]));
  const gear = (selected?.slots ?? [])
    .filter(slot => !slot.weaponSet || slot.weaponSet === build.active.weaponSet)
    .map(slot => ({
      name: slot.name,
      raw: equipped.get(slot.name),
      runes: (selected?.runes ?? []).flatMap(rune => {
        const stem = (slot.name === "Body Armour" ? "Body" : slot.name) + " Rune ";
        const label = rune.slotName ?? "";
        const name = gameName(rune.runeName ?? null);
        return label.startsWith(stem) && /^[1-9]\d?$/.test(label.slice(stem.length)) && name
          ? [label + " · " + name] : [];
      }),
      empty: slot.attributes.itemId === "0",
    }));
  const tree = build.trees.find(tree => tree.id === build.active.treeId);
  const byId = new Map(build.items.map(item => [item.id, item.raw]));
  const allocation = allocations(tree);
  const jewels = (tree?.jewels ?? []).map(jewel => ({
    name: "Jewel · node " + jewel.nodeId + (effectiveAllocation(allocation.get(jewel.nodeId), build.active.weaponSet) ? "" : " · activity unconfirmed"),
    runes: [],
    raw: byId.get(jewel.itemId),
    empty: false,
  }));
  return { gear, jewels };
}
