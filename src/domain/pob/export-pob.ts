import { deflateSync } from "node:zlib";
import { selectContext } from "./context";
import { equippedItems } from "./equipment";
import type { PobBuild, PobContext, PobSwap } from "./types";
import { checkSecrets, child, elements, POB_INPUT_BYTES, POB_XML_BYTES, readPob, serialize, type Xml } from "./xml";

function replaceItems(root: Xml, inventory: Xml, activeSet: Xml, build: PobBuild, swaps: readonly PobSwap[]) {
  const itemNodes = elements(inventory, "Item");
  let nextId = 1;
  const used = new Set(itemNodes.map(node => node.attrs.id));
  // An unresolved ID in another set or jewel socket must stay unresolved.
  // Reserving references in the XML also covers extensions that we preserve verbatim.
  function reserveReferences(node: Xml) {
    if (node.attrs.itemId) used.add(node.attrs.itemId);
    for (const nested of elements(node)) reserveReferences(nested);
  }
  reserveReferences(root);
  const equipped = new Set(equippedItems(build).map(item => item.slot));
  const slots = new Map(elements(activeSet, "Slot").map(slot => [slot.attrs.name, slot]));
  const changed = new Set<string>();
  if (swaps.length > 32 || itemNodes.length + swaps.length > 4096) {
    throw new Error("Too many items for a single PoB2 export.");
  }
  for (const { slot, raw } of swaps) {
    const target = slots.get(slot);
    if (changed.has(slot) || !target || !equipped.has(slot))
      throw new Error("Each replacement needs a distinct equipped slot in the active item and weapon sets.");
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

function omitAnnotations(node: Xml) {
  delete node.attrs.itemPbURL;
  delete node.attrs.note;
  node.content = node.content.filter(child => typeof child === "string" ||
    !["SocketIdURL", "Notes", "URL"].includes(child.name));
  for (const nested of elements(node)) omitAnnotations(nested);
}

const calculationSections = new Set(["Build", "Items", "Skills", "Tree", "Calcs", "Config", "Party"]);

/** Keep the data needed by the desktop calculations, including loadout selection. */
export function buildSnapshotCode(build: PobBuild) {
  const { root } = readPob(build.original);
  root.content = elements(root).filter(node=>calculationSections.has(node.name)||node.name==="Loadouts");
  omitAnnotations(root);
  const code=deflateSync(serialize(root)).toString("base64url");
  if(code.length>POB_INPUT_BYTES) throw new Error("Build snapshot exceeds 1 MiB.");
  return code;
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
    replaceItems(root, inventory, selectedSet, build, swaps);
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
    root.content = elements(root).filter(node => calculationSections.has(node.name));
    metadata.attrs.viewMode = "TREE";
    omitAnnotations(root);
    for (const spec of elements(child(root, "Tree"), "Spec")) {
      if (!/^(?:0_[1-5]|1_0)$/.test(spec.attrs.treeVersion) || !Object.hasOwn(spec.attrs, "nodes")) {
        throw new Error("This worker needs supported tree versions and explicit passive node lists. Re-export the build in PoB2.");
      }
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
