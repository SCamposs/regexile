import categories from "./item-classes.json";
import type { Candidate, Plan } from "@/src/server/storage";
import type { PobEquipment } from "./pob/types";

export const stats = [
  "Fire Resistance", "Cold Resistance", "Lightning Resistance", "Chaos Resistance",
  "Strength", "Dexterity", "Intelligence", "Spirit", "Maximum Life", "Maximum Energy Shield",
  "Movement Speed", "Item Rarity", "Sockets", "Skill Slots",
] as const;
type Stat = (typeof stats)[number];

function value(raw: string, key: string) {
  const n = raw.match(new RegExp("^" + key + ": *\\+?(\\d+)", "im"))?.[1];
  return n == null ? null : Number(n);
}

// Facts are limited to explicit, unconditional flat values and listed percentage points.
// PoB metadata, conditional modifiers and unfamiliar lines are kept for inspection.
export function itemFacts(raw: string) {
  const lines = raw.trim().split(/\r?\n/).map(s => s.trim());
  const rarity = raw.match(/^Rarity: *(.+)$/im)?.[1]?.trim() ?? null;
  const itemClass = raw.match(/^Item Class: *(.+)$/im)?.[1]?.trim() ?? null;
  const start = lines.findIndex(l => /^Rarity:/i.test(l)) + 1;
  const header = [];
  for (const line of lines.slice(start, start + 2)) {
    if (!line || line.includes(":") || line.startsWith("--") || /^[+{]/.test(line)) break;
    header.push(line);
  }
  const base = header.at(-1) ?? null;
  const totals: Partial<Record<Stat, number>> = {};
  const unknown: string[] = [], modifiers: string[] = [], runes: string[] = [];
  const add = (key: Stat, n: number) => { totals[key] = (totals[key] ?? 0) + n; };
  for (const original of lines.slice(start + header.length)) {
    const line = original.replace(/ \((implicit|rune|enchant)\)$/i, "");
    if (/\(rune\)$|^Rune:/i.test(original)) runes.push(original);
    if (!line || /^-+$|^Corrupted$|^Requirements:?$|^(?:Item Level|Quality|Level|LevelReq|Evasion|Sockets|Implicits|Str|Dex|Int|Variant|Rune|Evasion Rating|Energy Shield|Armour):/i.test(line)) continue;
    let match = line.match(/^([+-]?\d+)% to (Fire|Cold|Lightning|Chaos|all Elemental) Resistance[s]?$/i);
    if (match) {
      for (const element of ["Fire","Cold","Lightning","Chaos"] as const) {
        if (element.toLowerCase() === match[2].toLowerCase() || (/^all /i.test(match[2]) && element !== "Chaos"))
          add((element + " Resistance") as Stat, Number(match[1]));
      }
    } else if ((match = line.match(/^([+-]?\d+) to (maximum Life|maximum Energy Shield|Spirit|Strength|Intelligence|Dexterity|all Attributes)$/i))) {
      for (const key of stats)
        if (key.toLowerCase() === match[2].toLowerCase() || (/^all /i.test(match[2]) && ["Strength","Intelligence","Dexterity"].includes(key)))
          add(key, Number(match[1]));
    } else if ((match = line.match(/^(\d+)% (increased|reduced) (Movement Speed|Rarity of Items found)$/i))) {
      add(/^movement/i.test(match[3]) ? "Movement Speed" : "Item Rarity", Number(match[1]) * (/^reduced$/i.test(match[2]) ? -1 : 1));
    } else {
      unknown.push(original);
      continue;
    }
    modifiers.push(original);
  }
  const sockets = raw.match(/^Sockets: *(.*)$/im)?.[1]?.trim() ?? null;
  if (sockets && /^[A-Za-z](?:[ -][A-Za-z])*$/.test(sockets)) totals.Sockets = sockets.split(/[ -]/).length;
  const required = raw.match(/^(?:Requires? |Requirements:\s*)Level[: ]+(\d+)/im)?.[1];
  return {
    name: header[0] ?? "Unidentified item", base, rarity, itemClass, raw, modifiers, unknown, totals,
    itemLevel: value(raw, "Item Level"), requiredLevel: required ? Number(required) : value(raw,"Level") ?? value(raw,"LevelReq"),
    attributes: { Strength:value(raw,"Str"), Dexterity:value(raw,"Dex"), Intelligence:value(raw,"Int") },
    quality: value(raw,"Quality"), sockets, runes, variant: raw.match(/^Variant: *(.+)$/im)?.[1] ?? null,
    corrupted: /^Corrupted$/im.test(raw) ? true : null,
  };
}

const bases = new Map(Object.entries(categories).flatMap(([kind,names])=>names.map(n=>[n.toLowerCase(),kind] as const)));
function compatible(item:ReturnType<typeof itemFacts>, slot:string) {
  const kind=bases.get(item.base?.toLowerCase()??"");
  if (/\b(?:tablet|waystone|currency|map fragment)s?\b/i.test([item.itemClass,item.base,item.name].join(" ")))
    throw new Error("Tablets, Waystones and currency cannot replace equipment.");
  if(!kind || !item.rarity) return false;
  const group = slot.replace(/ (?:1|2|3)(?: Swap| Set 3)?$/, "");
  const compatible = group==="Weapon"
    ? !["Helmet","Body Armour","Boots","Gloves","Ring","Belt","Amulet"].includes(kind) && !kind.endsWith("Flask")
    : kind === group || (kind.endsWith("Flask") && /Flask|Charm/.test(group));
  const declared = item.itemClass?.toLowerCase().replace(/\s/g,"");
  const standard=["Helmet","Body Armour","Boots","Gloves","Ring","Belt","Amulet"];
  const matches = !declared || !standard.includes(kind)
    || [kind,kind+"s"].some(value=>value.toLowerCase().replace(/\s/g,"")===declared);
  if(!compatible || !matches) throw new Error("The candidate item class does not match the chosen slot.");
  return true;
}

type Scenario = Pick<Plan, "swaps" | "constraints" | "budget">;
export function compareItems(equipment: PobEquipment[], candidates: Candidate[], scenario: Scenario) {
  const changes = scenario.swaps.map(({ slot, itemId, owned }) => {
    const item = candidates.find(c => c.id === itemId);
    const old = equipment.find(e => e.slot === slot);
    if (!old || !item) throw new Error("Choose an equipped slot and a saved item from this workspace.");
    const after = itemFacts(item.raw);
    const recognized=compatible(after,slot);
    return { slot, itemId, recognized, owned, before: itemFacts(old.raw), after, price: item.price ?? null };
  });
  if (new Set(changes.map(c=>c.slot)).size !== changes.length || new Set(changes.map(c=>c.itemId)).size !== changes.length)
    throw new Error("Choose a different item for each distinct slot.");
  const incomplete = changes.some(({before,after,recognized}) => !recognized || [before, after].some(item => item.unknown.length > 0 || !item.base || !item.rarity));
  const deltas = stats.flatMap(stat => {
    if (!changes.some(c => c.after.totals[stat] !== undefined || c.before.totals[stat] !== undefined)) return [];
    const sum = (which: "before" | "after") => changes.reduce((total,change) => total + (change[which].totals[stat] ?? 0), 0);
    return [{ stat, removed:sum("before"), added:sum("after"), delta:sum("after")-sum("before") }];
  });
  const checks = (scenario.constraints ?? []).map(c => {
    const d = deltas.find(d => d.stat === c.stat);
    const projected = !incomplete && d && c.current !== undefined ? c.current + d.delta : null;
    return { ...c, projected, status: projected === null ? "unknown" as const : projected >= c.minimum ? "met" as const : "unmet" as const };
  });
  const shopping=changes.filter(c=>!c.owned);
  const unit = scenario.budget?.unit ?? shopping[0]?.price?.unit ?? changes[0]?.price?.unit;
  const total = unit && shopping.every(c => c.price?.unit === unit)
    ? { unit, amount: shopping.reduce((n,c) => n + c.price!.amount, 0) } : null;
  const withinBudget = total && scenario.budget ? total.amount <= scenario.budget.amount : null;
  return { changes, deltas, checks, total, withinBudget, incomplete,
    limitations: "Only recognized direct contributions are summed. Compare against uncapped, additive values. Local defences, multipliers, skill interactions and equip eligibility require review in PoB2." };
}
