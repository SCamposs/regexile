import { deflateSync } from "node:zlib";
import { selectContext } from "./context";
import { equippedItems } from "./equipment";
import type { PobBuild, PobContext, PobSwap } from "./types";
import { checkSecrets, child, elements, POB_INPUT_BYTES, POB_XML_BYTES, readPob, serialize, type Xml } from "./xml";

function itemAllocator(root:Xml, inventory:Xml) {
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
  let count=itemNodes.length;
  return (raw:string)=>{
    if (count++>=4096) throw new Error("Too many items for PoB2 export.");
    while (used.has(String(nextId))) nextId++;
    const id=String(nextId++);
    used.add(id);
    inventory.content.push({name:"Item",attrs:{id},content:[raw]});
    return id;
  };
}

function replaceItems(root: Xml, inventory: Xml, activeSet: Xml, build: PobBuild, swaps: readonly PobSwap[]) {
  const allocate=itemAllocator(root,inventory);
  const equipped = new Set(equippedItems(build).map(item => item.slot));
  const slots = new Map(elements(activeSet, "Slot").map(slot => [slot.attrs.name, slot]));
  const changed = new Set<string>();
  if (swaps.length > 32) {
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
    // A PoB2 item may be shared with other sets. Redirect this slot to a new item.
    target.attrs.itemId = allocate(raw.trim().replaceAll("\r\n","\n"));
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
    const skills=child(root,"Skills");
    const sets=elements(skills,"SkillSet");
    const selected=sets.length ? sets.find(set=>set.attrs.id===active.skillSetId) : skills;
    const index=Number(active.mainSkillId)-1;
    const effect=build.skillSets.find(set=>set.id===active.skillSetId)?.groups[index]?.mainActiveSkill;
    if (effect) setAttr(elements(selected,"Skill").filter(s=>s.attrs.removed!=="true")[index],"mainActiveSkill",effect);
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

type EffectiveEdit={raw:string|null}&({slot:string;itemSetId:string}|{nodeId:number;treeId:string});

/** Derive a private copy with slot/socket references changed, retaining the source XML in the snapshot. */
export function applyEffectiveItems(build:PobBuild, edits:readonly EffectiveEdit[]) {
  const {root}=readPob(build.original);
  const inventory=child(root,"Items");
  if (!inventory) throw new Error("No inventory in the PoB2 snapshot.");
  const allocate=itemAllocator(root,inventory);
  const sets=elements(inventory,"ItemSet");
  const trees=elements(child(root,"Tree")??root,"Spec");
  for (const edit of edits) {
    if (edit.raw!==null) checkSecrets(edit.raw);
    if ("slot" in edit) {
      const set=sets.find(node=>node.attrs.id===edit.itemSetId) ?? (!sets.length&&edit.itemSetId==="1"?inventory:undefined);
      if (!set) throw new Error("Item set not found.");
      let target=elements(set,"Slot").find(node=>node.attrs.name===edit.slot);
      if (!target && edit.raw!==null) {
        target={name:"Slot",attrs:{name:edit.slot},content:[]};
        set.content.push(target);
      }
      if (target) {
        target.attrs.itemId=edit.raw===null ? "0" : allocate(edit.raw);
        delete target.attrs.itemPbURL;
        delete target.attrs.note;
      }
      const runeBase=edit.slot==="Body Armour"?"Body":edit.slot;
      set.content=set.content.filter(node=>typeof node==="string" || node.name!=="RuneSlot" ||
        !(node.attrs.slotName??"").startsWith(runeBase+" Rune "));
    } else {
      const spec=trees[Number(edit.treeId)-1];
      const sockets=child(spec,"Sockets");
      const socket=elements(sockets,"Socket").find(node=>node.attrs.nodeId===String(edit.nodeId));
      if (!sockets || !socket) throw new Error("Jewel socket not found.");
      if (edit.raw===null) sockets.content=sockets.content.filter(node=>node!==socket);
      else socket.attrs.itemId=allocate(edit.raw);
    }
  }
  const metadata=child(root,"Build")!;
  metadata.content=metadata.content.filter(node=>typeof node==="string" || !["PlayerStat","MinionStat","FullDPSSkill"].includes(node.name));
  const xml=serialize(root);
  if(Buffer.byteLength(xml)>POB_XML_BYTES) throw new Error("Derived PoB2 XML exceeds the allowed size.");
  return xml;
}
