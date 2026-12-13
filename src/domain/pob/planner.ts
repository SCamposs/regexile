import { z } from "zod";
import ids from "./planner-ids.json";
import type { BuildExport, PobBuild, PobGem, PobSkillGroup, PobTree } from "./types";
import { checkSecrets } from "./xml";

const passives: Record<string, string> = ids.passive;
const passiveIds = new Set(Object.values(passives));
const gemRoles: Record<string, string> = ids.gems;
const inventorySlots: Record<string, { inventory_id: string; slot_x: number }> = ids.slots;
const asc: Record<string, { name: string; className: string }> = ids.ascendancies;
const classes: Record<string, string> = ids.classes;
const inventoryEntries = Object.values(inventorySlots);

const text = z.string().min(1).max(1024);
const itemHint = z.strictObject({
  inventory_id: z.string(), slot_x: z.int().nonnegative(), additional_text: text,
}).refine(slot => inventoryEntries.some(s => s.inventory_id === slot.inventory_id && s.slot_x === slot.slot_x));
const gemFields = (role: "active" | "support") => ({
  id: z.string().refine(v => gemRoles[v] === role),
  additional_text: text.optional(),
});

// The strict subset Regexile emits of GGG's experimental Build Planner v1 format.
// Every field inside the saved JSON is a Build field. No envelope or custom metadata.
export const plannerSchema = z.strictObject({
  name: z.string().trim().min(1).max(128),
  ascendancy: z.string().refine(v => Object.hasOwn(asc, v)).optional(),
  passives: z.array(z.strictObject({
    id: z.string().refine(v => passiveIds.has(v)),
    weapon_set: z.int().min(0).max(2),
  })),
  skills: z.array(z.strictObject({
    ...gemFields("active"),
    support_skills: z.array(z.strictObject(gemFields("support"))),
  })),
  inventory_slots: z.array(itemHint),
});

type Plan = z.infer<typeof plannerSchema>;
type OmitReason = (reason: string) => void;

function addTree(plan: Plan, tree: PobTree | undefined, omit: OmitReason) {
  if (!tree || tree.version !== "1_0") {
    omit("Passive tree and ascendancy require a selected 1_0 tree.");
    return;
  }
  const { ascendancyInternalId, classInternalId } = tree.attributes;
  if (ascendancyInternalId && Object.hasOwn(asc, ascendancyInternalId) &&
      asc[ascendancyInternalId].className === classes[classInternalId]) {
    plan.ascendancy = ascendancyInternalId;
  } else if (ascendancyInternalId || Number(tree.attributes.ascendClassId) > 0) {
    omit("Ascendancy has no verified internal ID for this class.");
  }
  const sets = new Map<number, number>();
  for (const weapon of [1, 2, 3] as const) for (const node of tree.weapons[weapon]) sets.set(node, weapon);
  for (const node of [...tree.nodes].sort((a, b) => a - b)) {
    if (!Object.hasOwn(passives, node)) {
      omit("Passive without an official 1.0.0 table ID.");
      continue;
    }
    // PoB2 writes allocMode directly: 0 shared, 1 and 2 specific.
    // Its 0.25.0 test also emits 3, outside the documented GGG range.
    const weapon = sets.get(node) ?? 0;
    if (weapon === 3) {
      omit("Weapon set 3 passive. GGG documents weapon_set 0–2 only.");
      continue;
    }
    plan.passives.push({ id: passives[node], weapon_set: weapon });
  }
  if (tree.jewels.length || tree.overrides.some(a => a.type !== "AttributeOverride" || a.strNodes || a.dexNodes || a.intNodes)) {
    omit("Jewel contents, attribute choices and passive overrides.");
  }
}

function gemHint(gem: PobGem) {
  const hints: string[] = [];
  if (gem.level !== null) hints.push(`Level ${gem.level}`);
  if (gem.quality !== null) hints.push(`${gem.quality}% quality`);
  return { id: gem.gemId!, ...(hints.length ? { additional_text: hints.join(", ") } : {}) };
}

function addSkill(plan: Plan, group: PobSkillGroup, omit: OmitReason) {
  if (!group.enabled) return omit("Disabled skill group.");
  if (group.attributes.source) return omit("Granted skill without an independent socket group.");
  const active: PobGem[] = [];
  const supports: PobGem[] = [];
  for (const gem of group.gems) {
    if (!gem.enabled) { omit("Disabled gem."); continue; }
    const role = gem.gemId && gemRoles[gem.gemId];
    if (role === "active") active.push(gem);
    else if (role === "support") supports.push(gem);
    else if (role === "meta") return omit("Meta gem group unsupported by the Build Planner.");
    else omit("Gem without a recognized PoB2 game ID.");
  }
  // mainActiveSkill points into the engine's display list, not the Gem array.
  if (active.length !== 1) return omit("Group without one unambiguous active gem.");
  plan.skills.push({ ...gemHint(active[0]), support_skills: supports.map(gemHint) });
}

function equipmentHint(raw: string) {
  // Both PoB2 and English clipboard items start with a rarity and one or
  // two name lines. Never copy a URL, annotation, separator or stat line.
  const lines = raw.split(/\r?\n/, 4).map(line => line.trim());
  if (lines[0]?.startsWith("Item Class: ")) lines.shift();
  const rarity = /^Rarity: (Normal|Magic|Rare|Unique|Relic)$/i.exec(lines.shift() ?? "")?.[1];
  if (!rarity) return null;
  const count = /^(Rare|Unique|Relic)$/i.test(rarity) ? 2 : 1;
  const names = lines.slice(0, count);
  if (names.length !== count || names.some(line => !/^\p{L}[\p{L}\p{M}\d '’(),-]{0,126}$/u.test(line))) return null;
  return names.join("\n");
}

function addSlots(plan: Plan, build: PobBuild, omit: OmitReason) {
  const itemSet = build.itemSets.find(set => set.id === build.active.itemSetId);
  if (!itemSet) return omit("No selected item set.");
  const items = new Map(build.items.map(item => [item.id, item.raw]));
  for (const slot of itemSet.slots) {
    if (!slot.itemId) continue;
    const raw = items.get(slot.itemId);
    if (!raw || !Object.hasOwn(inventorySlots, slot.name)) {
      omit("Missing item or slot without a confirmed inventory ID.");
      continue;
    }
    const hint = equipmentHint(raw);
    if (!hint) { omit("Item without a usable hint."); continue; }
    plan.inventory_slots.push({ ...inventorySlots[slot.name], additional_text: hint });
  }
}

export function exportBuild(build: PobBuild, name: string): BuildExport {
  if (!name?.trim() || name.trim().length > 128) throw new Error("Enter a plan name between 1 and 128 characters.");
  checkSecrets(name);
  const plan: Plan = { name: name.trim(), passives: [], skills: [], inventory_slots: [] };
  const reasons = new Map<string, number>();
  const omit = (reason: string) => { reasons.set(reason, (reasons.get(reason) ?? 0) + 1); };
  addTree(plan, build.trees.find(tree => tree.id === build.active.treeId), omit);
  const skills = build.skillSets.find(set => set.id === build.active.skillSetId);
  if (skills) for (const group of skills.groups) addSkill(plan, group, omit);
  else omit("No selected skill set.");
  addSlots(plan, build, omit);
  if (!plan.passives.length && !plan.skills.length && !plan.inventory_slots.length && !plan.ascendancy) {
    throw new Error("No supported data in this context. Select a tree, gems or equipment with recognized IDs.");
  }
  const checked = plannerSchema.safeParse(plan);
  if (!checked.success) throw new Error("The projected plan failed Build Planner v1 validation.");
  const content = JSON.stringify(checked.data, null, 2);
  checkSecrets(content);
  return {
    content,
    included: [
      `Passives · ${plan.passives.length}`, `Skills · ${plan.skills.length}`,
      `Support gems · ${plan.skills.reduce((n, g) => n + g.support_skills.length, 0)}`,
      `Equipment hints · ${plan.inventory_slots.length}`,
      ...(plan.ascendancy ? [`Ascendancy ${plan.ascendancy}`] : []),
    ],
    omitted: [
      "Non-selected sets, combat configuration, cached stats and private notes.",
      "Exact equipment, rolls and skill weapon assignments. Gem level and quality are hints.",
      ...[...reasons].map(([reason, count]) => count > 1 ? `${reason} (×${count})` : reason),
    ],
  };
}
