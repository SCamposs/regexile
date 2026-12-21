import { itemFacts, multipleItems } from "../domain/items";
import ids from "../domain/pob/planner-ids.json";

// A name or slot in a PoB file is just text, not trusted Markdown. Never render
// labels, notes, URLs or clipboard lines verbatim outside the item grammar.
export function gameName(value: string | null) {
  if (!value || value.length > 72 || !/^\p{L}[\p{L} '’-]*$/u.test(value) || /^sk-/i.test(value)) return null;
  if (/\p{L}{22}|\b(?:account|authorization|bearer|token|password|secret|poesessid|api[- ]?key|ignore|instructions?)\b/iu.test(value)) return null;
  return value;
}

export function isGearSlot(slot: string) {
  return Object.hasOwn(ids.slots, slot) || /^(?:(?:Arm|Leg) [12]|Charm [4-6])$/.test(slot);
}

// These lines are useful for review but never added to character totals. The
// structural parser already handles life, attributes, resists and movement.
const detail = [
  /^Adds \d{1,9} to \d{1,9} (?:Physical|Cold|Fire|Lightning|Chaos) Damage(?: to (?:Attacks|Spells))?$/i,
  /^[+-]?\d{1,9}% (?:increased|reduced) (?:Physical Damage|Spell Damage|Elemental Damage|Attack Speed|Cast Speed|Critical Hit Chance|Critical Damage Bonus|Armour|Evasion Rating|Energy Shield|Mana Regeneration Rate)$/i,
  /^\+?\d{1,9} to (?:maximum Mana|Accuracy Rating|Armour|Evasion Rating|Level of all (?:\p{L}{1,16} )?Skills)$/iu,
  /^(?:Armour|Evasion(?: Rating)?|Energy Shield|Block Chance|Critical Hit Chance|Attacks per Second|Physical Damage|Elemental Damage): *\+?\d{1,9}(?:[.-]\d{1,9})?%?(?: \(augmented\))?$/i,
];

export function itemSummary(raw: string) {
  if (raw.length > 16_384) return "texto extenso demais para a ficha";
  if (multipleItems(raw)) return "mais de uma peça no mesmo texto";
  const item = itemFacts(raw);
  if (!/^(?:normal|magic|rare|unique|relic)$/i.test(item.rarity ?? "")) return "formato de item não reconhecido";
  const name = gameName(item.name);
  const base = gameName(item.base);
  const fields = [name ?? base ?? "nome omitido"];
  if (name && base && name !== base) fields.push(base);
  if (item.itemLevel !== null) fields.push("ilvl " + item.itemLevel);
  if (item.quality) fields.push("qualidade " + item.quality + "%");
  if (item.corrupted) fields.push("corrompido");
  if (item.totals.Sockets !== undefined) fields.push(item.totals.Sockets + " encaixe(s)");
  const requirements = [];
  if (item.requiredLevel) requirements.push("nível " + item.requiredLevel);
  for (const [stat, value] of Object.entries(item.attributes)) if (value) requirements.push(stat + " " + value);
  if (requirements.length) fields.push("exige " + requirements.join(", "));

  const extra = raw.split(/\r?\n/).map(line => line.trim()).filter(line =>
    line.length <= 100 && detail.some(pattern => pattern.test(line)));
  fields.push(...item.modifiers, ...extra);
  const omitted = item.unknown.filter(line => !extra.includes(line)).length;
  if (omitted) fields.push(omitted + " linha(s) não interpretada(s)");
  return fields.join(" · ");
}
