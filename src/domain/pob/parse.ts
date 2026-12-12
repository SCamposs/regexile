import { child, elements, readPob, textOf, type Xml } from "./xml";
import { contextFromImport, contextWarnings, linkedLoadouts, treeCharacter } from "./context";
import type {
  PobAttributes, PobBuild, PobItemSet, PobSkillGroup, PobTree, WeaponSet,
} from "./types";

function numberOrNull(value: string | undefined) {
  return value && /^\d{1,9}$/.test(value) ? Number(value) : null;
}

function requireId(value: string) {
  if (!value || !/^[1-9]\d{0,8}$/.test(value)) throw new Error("A PoB2 item or set has a missing or invalid ID.");
  return value;
}

function bounded<T>(values: T[], limit: number, label: string, key: (v: T) => string) {
  if (values.length > limit) throw new Error(`Too many ${label}. Export fewer sets.`);
  if (new Set(values.map(key)).size !== values.length) throw new Error(`Duplicate ${label}. Check the source file.`);
  return values;
}

function attributes(el: Xml | undefined, name?: string) {
  return elements(el, name).map(node => node.attrs);
}

function sets(el: Xml | undefined, type: string) {
  if (!el) return [];
  const named = elements(el, type);
  // Old exports put slots, skill groups and configuration directly on the parent.
  const list = named.length ? named : [el];
  return bounded(list.map(node => ({
    id: node === el ? "1" : requireId(node.attrs.id),
    title: node.attrs.title || "Default",
    node,
  })), 100, type + " IDs", v => v.id);
}

function weaponSlot(name: string): WeaponSet | null {
  if (!/^Weapon [12]\b/.test(name)) return null;
  if (/^Weapon [12] Swap\b/.test(name)) return 2;
  if (/^Weapon [12] Set 3\b/.test(name)) return 3;
  return 1;
}

function weaponSet(attrs: PobAttributes) {
  if (attrs.weaponSet) {
    if (!/^[123]$/.test(attrs.weaponSet)) throw new Error("Weapon set must be 1, 2 or 3.");
    return Number(attrs.weaponSet) as WeaponSet;
  }
  if (attrs.useSecondWeaponSet === "true") return 2;
  if (attrs.useSecondWeaponSet === "false") return 1;
  return null;
}

function parseEquipment(el: Xml | undefined, missing: Set<string>, itemIds: Set<string>): PobItemSet[] {
  return sets(el, "ItemSet").map(({ id, title, node }) => {
    const slots = attributes(node, "Slot").map(attrs => {
      const name = attrs.name;
      if (!name || name.length > 128) throw new Error("Invalid slot name in the item set.");
      const itemId = attrs.itemId && attrs.itemId !== "0" ? requireId(attrs.itemId) : null;
      if (itemId && !itemIds.has(itemId)) missing.add(itemId);
      return { name, itemId, weaponSet: weaponSlot(name), attributes: attrs };
    });
    return {
      id, title,
      weaponSet: weaponSet(node.attrs) ?? (el?.attrs.activeItemSet === id ? weaponSet(el.attrs) : null),
      slots: bounded(slots, 512, "slot names", slot => slot.name),
      runes: attributes(node, "RuneSlot"),
    };
  });
}

function parseGroup(node: Xml, index: number): PobSkillGroup {
  const attrs = node.attrs;
  const gems = elements(node, "Gem").map(gem => ({
    name: gem.attrs.nameSpec || gem.attrs.skillId || gem.attrs.gemId || "Unknown gem",
    gemId: gem.attrs.gemId || null,
    level: numberOrNull(gem.attrs.level),
    quality: numberOrNull(gem.attrs.quality),
    enabled: gem.attrs.enabled === undefined || gem.attrs.enabled === "true",
    attributes: gem.attrs,
    statSets: attributes(gem, "StatSetIndex"),
  }));
  // SkillsTab:LoadSkill treats absent flags as enabled. In older exports that
  // predate the third set, disabling either existing set also disabled set 3.
  const weaponSets = ([1, 2, 3] as const).filter(set => {
    const value = attrs["set" + set];
    if (value !== undefined) return value === "true";
    return set !== 3 || (attrs.set1 !== "false" && attrs.set2 !== "false");
  });
  return {
    // mainSocketGroup is a 1-based ordinal within the retained groups of one skill set.
    id: String(index + 1), label: attrs.label || gems.find(g => g.enabled)?.name || "Unnamed group",
    enabled: attrs.enabled === "true" || attrs.active === "true",
    weaponSets, mainActiveSkill: numberOrNull(attrs.mainActiveSkill),
    gems, attributes: attrs,
  };
}

function nodeIds(value = "") {
  if (!value.trim()) return [];
  if (value.length > 65536) throw new Error("Too many passive nodes.");
  const ids = value.split(",").map(v => {
    const id = numberOrNull(v.trim());
    if (id === null) throw new Error("A passive node has an invalid numeric ID.");
    return id;
  });
  return bounded(ids, 6000, "passive nodes", String);
}

function parseTree(node: Xml, index: number): PobTree {
  const weapons = {
    1: nodeIds(child(node, "WeaponSet1")?.attrs.nodes),
    2: nodeIds(child(node, "WeaponSet2")?.attrs.nodes),
    3: nodeIds(child(node, "WeaponSet3")?.attrs.nodes),
  };
  bounded(Object.values(weapons).flat(), 6000, "weapon allocations for a passive", String);
  const jewels = attributes(child(node, "Sockets"), "Socket").filter(attrs => attrs.itemId !== "0").map(attrs => ({
    nodeId: Number(requireId(attrs.nodeId)),
    itemId: requireId(attrs.itemId),
  }));
  const version = node.attrs.treeVersion || null;
  if (version && !/^[\d_]+$/.test(version)) throw new Error("Unexpected tree version. Use a PoB2 XML export.");
  return {
    id: String(index + 1),
    title: node.attrs.title || "Default",
    version,
    nodes: nodeIds(node.attrs.nodes),
    weapons,
    jewels: bounded(jewels, 512, "jewel socket IDs", j => String(j.nodeId)),
    overrides: elements(child(node, "Overrides")).flatMap(override => [
      { ...override.attrs, type: override.name },
      ...elements(override).map(detail => ({ ...detail.attrs, type: detail.name })),
    ]),
    attributes: node.attrs,
  };
}

export function parsePob(input: string): PobBuild {
  const { root, source } = readPob(input);
  const build = child(root, "Build")!;
  const inventory = child(root, "Items");
  const skills = child(root, "Skills");
  const tree = child(root, "Tree");
  const config = child(root, "Config");
  const warnings: string[] = [];
  const items = bounded(elements(inventory, "Item").map(node => ({
    id: requireId(node.attrs.id),
    raw: textOf(node).trim(),
    attributes: node.attrs,
    modRanges: attributes(node, "ModRange"),
  })), 4096, "item IDs", item => item.id);
  const itemIds = new Set(items.map(item => item.id));
  const missing = new Set<string>();
  const itemSets = parseEquipment(inventory, missing, itemIds);
  const skillSets = sets(skills, "SkillSet").map(({ id, title, node }) => {
    const groups = elements(node, "Skill");
    return {
      id, title,
      groups: groups.filter(g => g.attrs.removed !== "true").map(parseGroup),
      removedGroups: groups.filter(g => g.attrs.removed === "true").map(parseGroup),
    };
  });
  const trees = bounded(elements(tree ?? root, "Spec").map(parseTree), 100, "tree specs", v => v.id);
  for (const spec of trees) for (const { itemId } of spec.jewels) if (!itemIds.has(itemId)) missing.add(itemId);
  const configSets = sets(config, "ConfigSet").map(({ id, title, node }) => ({
    id, title,
    inputs: attributes(node, "Input"),
    placeholders: attributes(node, "Placeholder"),
    customModifiers: elements(node, "CustomModifierBlock").map(block => ({
      title: block.attrs.title || "Default", text: textOf(block), enabled: block.attrs.enabled !== "false",
    })),
  }));
  const data = { itemSets, skillSets, trees, configSets };
  const loadouts = linkedLoadouts(data, child(root, "Loadouts"), warnings);
  const active = contextFromImport(data, loadouts, {
    itemSetId: inventory?.attrs.activeItemSet,
    skillSetId: skills?.attrs.activeSkillSet,
    configSetId: config?.attrs.activeConfigSet,
    treeId: tree?.attrs.activeSpec,
    mainSkillId: build.attrs.mainSkillIndex || build.attrs.mainSocketGroup,
    loadoutId: child(root, "Loadouts")?.attrs.activeLoadout || build.attrs.activeLoadout,
    weaponSet: null,
  }, warnings);
  const importedStats = elements(build).filter(node => ["PlayerStat", "MinionStat", "FullDPSSkill"].includes(node.name))
    .map(node => ({ ...node.attrs, type: node.name }));
  const level = numberOrNull(build.attrs.level);
  const selected = trees.find(spec => spec.id === active.treeId);
  const character = treeCharacter(selected, build.attrs);
  if ((build.attrs.className && build.attrs.className !== character.className) ||
      (build.attrs.ascendClassName && build.attrs.ascendClassName !== (character.ascendancy ?? "None"))) {
    warnings.push("Saved character labels disagree with the imported tree. Review class and ascendancy before comparing.");
  }
  if (trees.some(spec => spec.version === "1_0" &&
      ((spec.attributes.classInternalId && !treeCharacter(spec).className) ||
       (spec.attributes.ascendancyInternalId && !treeCharacter(spec).ascendancy)))) {
    warnings.push("A tree contains an unrecognized class or ascendancy ID. Check it in PoB2.");
  }
  if (level === null || level < 1 || level > 100) warnings.push("Character level is missing or unsupported.");
  if (missing.size) warnings.push(`${missing.size} item references are missing. Check slots and jewels.`);
  if (trees.some(spec => !spec.attributes.nodes)) warnings.push("At least one passive tree has no explicit node list.");
  if (trees.some(spec => spec.version !== "1_0")) warnings.push("Only tree 1_0 has a verified passive ID mapping for .build export.");
  if (items.some(item => !item.raw)) warnings.push("At least one item is missing its original text.");
  return {
    game: "poe2", source, original: input, targetVersion: build.attrs.targetVersion || null,
    ...character,
    level: level && level <= 100 ? level : null, attributes: build.attrs, importAttributes: child(root, "Import")?.attrs ?? {},
    importWarnings: warnings,
    warnings: [...warnings, ...contextWarnings(data, active, !!importedStats.length, false)],
    active, importedContext: { ...active }, importedStats, items, ...data, loadouts,
  };
}
