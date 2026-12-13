import { createHash } from "node:crypto";
import type { PobAttributes, PobBuild, PobDiff, PobItem, PobSkillGroup } from "./types";

function attrs(values: PobAttributes, skip: string[] = []) {
  return Object.keys(values).sort().filter(k => !skip.includes(k)).map(key => [key, values[key]]);
}

function sorted(values: unknown[]) {
  return values.map(value => JSON.stringify(value)).sort();
}

function mainGroup(group: PobSkillGroup) {
  // Group ordinals may move. Compare the selected group itself, never its position.
  return [
    attrs(group.attributes, ["label", "mainActiveSkill", "mainActiveSkillCalcs"]),
    group.mainActiveSkill ?? 1,
    sorted(group.gems.map(gem => [
      attrs(gem.attributes, ["note"]),
      sorted(gem.statSets.map(entry => attrs(entry))),
    ])),
  ];
}

function itemContent(item: PobItem) {
  const lines = item.raw.replaceAll("\r\n", "\n").split("\n");
  const start = lines.findIndex(line => /^Implicits: \d+$/.test(line)) + 1;
  const explicit = start + Number(lines[start - 1]?.split(": ")[1]);
  // ModRange references the original row index. Only canonicalize unindexed mods.
  const raw = !start || item.modRanges.length ? lines : [
    lines.slice(0, start), lines.slice(start, explicit).sort(), lines.slice(explicit).sort(),
  ];
  // A large shared item can appear in many slots. Fingerprint its content once.
  return createHash("sha256").update(JSON.stringify([
    raw,
    attrs(item.attributes, ["id"]),
    sorted(item.modRanges.map(range => attrs(range))),
  ])).digest("hex");
}

function facts(build: PobBuild) {
  const { active } = build;
  const equipment = new Map<string, unknown>();
  const skills = new Map<string, unknown>();
  const tree = new Map<string, unknown>();
  const configuration = new Map<string, unknown>();
  const inventory = build.itemSets.find(set => set.id === active.itemSetId);
  const items = new Map(build.items.map(item => [item.id, itemContent(item)]));
  if (inventory) {
    equipment.set("Weapon set", active.weaponSet);
    for (const slot of inventory.slots) {
      if (slot.itemId) equipment.set(slot.name, [items.get(slot.itemId) ?? "unknown", slot.attributes.active]);
    }
    equipment.set("Runes", sorted(inventory.runes.map(rune => attrs(rune))));
  }
  const groups = build.skillSets.find(set => set.id === active.skillSetId)?.groups;
  if (groups) {
    skills.set("Skill groups", sorted(groups.map(mainGroup)));
    const main = groups.find(group => group.id === active.mainSkillId);
    if (main) skills.set("Main skill", mainGroup(main));
  }
  const spec = build.trees.find(tree => tree.id === active.treeId);
  if (spec) {
    tree.set("Version", spec.version);
    tree.set("Class and ascendancy", attrs(spec.attributes, ["title", "treeVersion", "nodes", "masteryEffects"]));
    tree.set("Masteries", spec.attributes.masteryEffects?.match(/\{\d+,\d+\}/g)?.sort() ?? []);
    const weapons = new Map<number, number>();
    for (const weapon of [1, 2, 3] as const) for (const node of spec.weapons[weapon]) weapons.set(node, weapon);
    for (const node of spec.nodes) tree.set(`Passive ${node}`, weapons.get(node) ?? 0);
    for (const socket of spec.jewels) tree.set(`Jewel ${socket.nodeId}`, items.get(socket.itemId) ?? "unknown");
    tree.set("Overrides", sorted(spec.overrides.map(override => attrs(override).map(([key, value]) =>
      [key, key.endsWith("Nodes") ? value.split(",").sort() : value]))));
  }
  const config = build.configSets.find(set => set.id === active.configSetId);
  configuration.set("Character level", build.level);
  configuration.set("Automatic character level", build.attributes.characterLevelAutoMode === "true");
  configuration.set("Class", build.className);
  configuration.set("Ascendancy", build.ascendancy);
  if (config) {
    for (const input of config.inputs) configuration.set(`Input ${input.name}`, attrs(input));
    configuration.set("Placeholders", sorted(config.placeholders.map(value => attrs(value))));
    configuration.set("Custom modifiers", sorted(config.customModifiers));
  }
  return { equipment, skills, tree, configuration };
}

function changes(before: Map<string, unknown>, after: Map<string, unknown>) {
  const keys = [...new Set([...before.keys(), ...after.keys()])].sort();
  return keys.flatMap(key => {
    if (!before.has(key)) return [`Added · ${key}`];
    if (!after.has(key)) return [`Removed · ${key}`];
    if (JSON.stringify(before.get(key)) === JSON.stringify(after.get(key))) return [];
    return [`Changed · ${key}`];
  });
}

/** Compare selected sets. The original XML and both snapshots remain untouched. */
export function diffBuilds(before: PobBuild, after: PobBuild): PobDiff {
  const left = facts(before);
  const right = facts(after);
  return {
    equipment: changes(left.equipment, right.equipment),
    skills: changes(left.skills, right.skills),
    tree: changes(left.tree, right.tree),
    configuration: changes(left.configuration, right.configuration),
  };
}
