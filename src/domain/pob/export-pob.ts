import { deflateSync } from "node:zlib";
import { selectContext } from "./context";
import type { PobBuild, PobContext, PobSwap } from "./types";
import { checkSecrets, child, elements, POB_INPUT_BYTES, POB_XML_BYTES, readPob, serialize, type Xml } from "./xml";

function replaceItems(inventory: Xml, activeSet: Xml, swaps: readonly PobSwap[]) {
  const itemNodes = elements(inventory, "Item");
  let nextId = 1;
  const used = new Set(itemNodes.map(node => node.attrs.id));
  const slots = new Map(elements(activeSet, "Slot").map(slot => [slot.attrs.name, slot]));
  const changed = new Set<string>();
  if (swaps.length > 32 || itemNodes.length + swaps.length > 4096) {
    throw new Error("Too many items for a single PoB2 export.");
  }
  for (const { slot, raw } of swaps) {
    const target = slots.get(slot);
    if (changed.has(slot) || !target) throw new Error("Each replacement needs a distinct existing slot in the selected item set.");
    if (typeof raw !== "string" || raw.length > 32768 || !/^(?:Item Class: [^\n]+\n)?Rarity: [A-Za-z]+\r?\n\S/.test(raw.trim())
      || /[\p{Cc}]/u.test(raw.replace(/[\r\n\t]/g, ""))) {
      throw new Error("Use complete English item text, including the Rarity line.");
    }
    checkSecrets(raw);
    changed.add(slot);
    while (used.has(String(nextId))) nextId++;
    const id = String(nextId++);
    // A PoB2 item may be shared with other sets. Redirect this slot to a new item.
    inventory.content.push({ name: "Item", attrs: { id }, content: [raw.trim().replaceAll("\r\n", "\n")] });
    target.attrs.itemId = id;
    delete target.attrs.itemPbURL;
    delete target.attrs.note;
  }
}

function setAttr(el: Xml | undefined, name: string, value: string | number | null) {
  if (!el) return;
  if (value !== null) el.attrs[name] = String(value);
  else delete el.attrs[name];
}

function project(build: PobBuild, swaps: readonly PobSwap[], worker: boolean) {
  const { root, xml } = readPob(build.original);
  const { active } = selectContext(build, build.active);
  const changed = Object.keys(active).some(key =>
    active[key as keyof PobContext] !== build.importedContext[key as keyof PobContext]);
  if (!worker && !changed && !swaps.length) return { xml, slots: new Map<string, string>() };
  const metadata = child(root, "Build")!;
  const inventory = child(root, "Items");
  const selectedSet = elements(inventory, "ItemSet").find(node => node.attrs.id === active.itemSetId)
    ?? (elements(inventory, "ItemSet").length === 0 && active.itemSetId === "1" ? inventory : undefined);
  if (swaps.length) {
    if (!inventory || !selectedSet) throw new Error("Select an item set before exporting replacements.");
    replaceItems(inventory, selectedSet, swaps);
  }
  if ((build.itemSets.length && !active.itemSetId) || (build.skillSets.length && !active.skillSetId)
      || (build.configSets.length && !active.configSetId) || (build.trees.length && !active.treeId)) {
    throw new Error("Resolve the active sets and tree before exporting these changes to PoB2.");
  }
  if (build.skillSets.find(set => set.id === active.skillSetId)?.groups.length && !active.mainSkillId) {
    throw new Error("Select the main skill group before exporting this context to PoB2.");
  }
  setAttr(inventory, "activeItemSet", active.itemSetId);
  setAttr(selectedSet, "weaponSet", active.weaponSet);
  setAttr(inventory, "weaponSet", active.weaponSet);
  setAttr(child(root, "Tree"), "activeSpec", active.treeId);
  setAttr(child(root, "Skills"), "activeSkillSet", active.skillSetId);
  setAttr(child(root, "Config"), "activeConfigSet", active.configSetId);
  setAttr(child(root, "Loadouts"), "activeLoadout", active.loadoutId);
  if ("activeLoadout" in metadata.attrs) setAttr(metadata, "activeLoadout", active.loadoutId);
  delete metadata.attrs.mainSkillIndex;
  setAttr(metadata, "mainSocketGroup", active.mainSkillId);
  setAttr(metadata, "className", build.className);
  setAttr(metadata, "ascendClassName", build.ascendancy);
  const cached = new Set(["PlayerStat", "MinionStat", "FullDPSSkill"]);
  metadata.content = metadata.content.filter(value => typeof value === "string" || !cached.has(value.name));
  if (worker) {
    // The local recalculation only needs game state. Omit notes, import metadata,
    // provider URLs, UI state and extension sections from the process input.
    const sections = new Set(["Build", "Items", "Skills", "Tree", "Calcs", "Config", "Party"]);
    root.content = elements(root).filter(node => sections.has(node.name));
    metadata.attrs.viewMode = "TREE";
    for (const set of [inventory, ...elements(inventory, "ItemSet")]) {
      for (const slot of elements(set, "Slot")) {
        delete slot.attrs.itemPbURL;
        delete slot.attrs.note;
      }
    }
    for (const spec of elements(child(root, "Tree"), "Spec")) {
      if (!/^(?:0_[1-5]|1_0)$/.test(spec.attrs.treeVersion) || !Object.hasOwn(spec.attrs, "nodes")) {
        throw new Error("This worker needs supported tree versions and explicit passive node lists. Re-export the build in PoB2.");
      }
      spec.content = elements(spec).filter(node => node.name !== "URL");
    }
  }
  const output = '<?xml version="1.0" encoding="UTF-8"?>\n' + serialize(root);
  if (Buffer.byteLength(output) > POB_XML_BYTES) throw new Error("Updated PoB2 XML exceeds 4 MiB. Export fewer sets.");
  const slots = new Map(elements(selectedSet, "Slot").map(slot => [slot.attrs.name, slot.attrs.itemId]));
  return { xml: output, slots };
}

/** XML for PoB2, only changing selected references and requested item slots. */
export function exportPob(build: PobBuild, swaps: readonly PobSwap[] = []): string {
  return project(build, swaps, false).xml;
}

/** Return the exact slot IDs written to XML for comparison with the engine's active items. */
export function engineProjection(build: PobBuild, swaps: readonly PobSwap[] = []) {
  return project(build, swaps, true);
}

export function exportPobCode(build: PobBuild, swaps: readonly PobSwap[] = []): string {
  const code = deflateSync(exportPob(build, swaps)).toString("base64").replaceAll("+", "-").replaceAll("/", "_");
  if (code.length > POB_INPUT_BYTES) throw new Error("The updated share code exceeds 1 MiB. Download the XML instead.");
  return code;
}
