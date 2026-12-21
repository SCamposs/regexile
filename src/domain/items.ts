import categories from "./item-classes.json";
import type { Candidate, Plan } from "@/src/server/storage";
import type { PobEquipment } from "./pob/types";

export const stats = [
  "Fire Resistance", "Cold Resistance", "Lightning Resistance", "Chaos Resistance",
  "Strength", "Dexterity", "Intelligence", "Spirit", "Maximum Life", "Maximum Energy Shield",
  "Movement Speed", "Item Rarity", "Sockets", "Skill Slots",
] as const;
type Stat = (typeof stats)[number];

const bases = new Map(Object.entries(categories).flatMap(([kind,names])=>
  names.map(name=>[name.toLowerCase(),{kind,name}] as const)));
const byLength = [...bases.keys()].sort((a,b)=>b.length-a.length);

function detectBase(line:string|undefined, rarity:string|null) {
  if (!line) return null;
  const key=line.toLowerCase();
  const exact=bases.get(key);
  if(exact) return exact.name;
  if(/^normal$/i.test(rarity??"")) return bases.get(key.replace(/^superior /,""))?.name??line;
  if(!/^magic$/i.test(rarity??"") || key.length>256) return line;
  // PoB2's longest matching base, bounded to complete words. Ties need inspection.
  const padded=" "+key+" ";
  let best="";
  for(const name of byLength) {
    if(best.length>name.length) break;
    if(!padded.includes(" "+name+" ")) continue;
    if(best) return line;
    best=name;
  }
  return bases.get(best)?.name??line;
}

function numberOf(digits?:string) {
  return digits && /^\d{1,9}$/.test(digits) ? Number(digits) : null;
}
function value(raw: string, key: string) {
  return numberOf(raw.match(new RegExp("^" + key + ": *\\+?(\\d+)\\b", "im"))?.[1]);
}

export function multipleItems(raw:string) {
  return (raw.match(/^[ \t]*Rarity:/gim)?.length??0)>1 || (raw.match(/^[ \t]*Item Class:/gim)?.length??0)>1;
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
  const base = detectBase(header.at(-1),rarity);
  const required = lines.find(l=>/^Requires?:? Level \d+/i.test(l));
  const attribute=(name:string)=>{
    const token=name.slice(0,3)+"(?:"+name.slice(3)+")?";
    return value(raw,token) ??
      numberOf(required?.match(new RegExp("\\b(\\d+) (?:\\(unmet\\) )?"+token+"\\b","i"))?.[1]);
  };
  const totals: Partial<Record<Stat, number>> = {};
  const unknown: string[] = [], modifiers: string[] = [], runes: string[] = [];
  if(required && !/^Requires?:? Level \d{1,9}(?:,? \d{1,9} (?:\(unmet\) )?(?:Str(?:ength)?|Dex(?:terity)?|Int(?:elligence)?))*$/i.test(required))
    unknown.push(required);
  const add = (key: Stat, n: number) => { totals[key] = (totals[key] ?? 0) + n; };
  for (const original of lines.slice(start + header.length)) {
    const line = original.replace(/ \((implicit|rune|enchant)\)$/i, "");
    if (/\(rune\)$|^Rune:/i.test(original)) runes.push(original);
    if (line===required || !line || /^-+$|^(?:Twice )?Corrupted$|^Requirements:?$|^(?:Item Level|Quality|Level|LevelReq|Evasion|Sockets|Implicits|Str(?:ength)?|Dex(?:terity)?|Int(?:elligence)?|Variant|Rune|Evasion Rating|Energy Shield|Armour):/i.test(line)) continue;
    if (/\d{10}/.test(line)) { unknown.push(original); continue; }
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
  if (sockets && /^S(?:[ -]S)*$/.test(sockets)) totals.Sockets = sockets.split(/[ -]/).length;
  return {
    name: header[0] ?? "Unidentified item", base, rarity, itemClass, raw, modifiers, unknown, totals,
    itemLevel: value(raw, "Item Level"), requiredLevel: numberOf(required?.match(/Level (\d+)/i)?.[1]) ?? value(raw,"Level") ?? value(raw,"LevelReq"),
    attributes: { Strength:attribute("Strength"), Dexterity:attribute("Dexterity"), Intelligence:attribute("Intelligence") },
    quality: value(raw,"Quality"), sockets, runes, variant: raw.match(/^Variant: *(.+)$/im)?.[1] ?? null,
    corrupted: /^(?:Twice )?Corrupted$/im.test(raw) ? true : null,
  };
}

const offhandOnly = new Set(["Quiver","Focus","TowerShield","CrestShield","Buckler","Targe"]);
const armour = new Set(["Helmet","Body Armour","Boots","Gloves","Ring","Belt","Amulet"]);
export function compatibleItem(item:ReturnType<typeof itemFacts>, slot:string) {
  if(multipleItems(item.raw)) throw new Error("Paste one item per candidate.");
  const kind=bases.get(item.base?.toLowerCase()??"")?.kind;
  if (/\b(?:tablet|waystone|currency|map fragment)s?\b/i.test([item.itemClass,item.base].join(" ")))
    throw new Error("Tablets, Waystones and currency cannot replace equipment.");
  if(!kind || !/^(NORMAL|MAGIC|RARE|UNIQUE|RELIC)$/i.test(item.rarity??"") ||
      /^Unidentified$/im.test(item.raw)) return false;

  // Structural slot rules from ItemsTab:IsItemValidForSlot. Character flags stay with PoB2.
  const weapon=/^Weapon ([12])(?: Swap| Set 3)?$/.exec(slot);
  let valid=false;
  if(weapon && !armour.has(kind) && !kind.endsWith("Flask")) {
    valid=weapon[1]==="1" ? !offhandOnly.has(kind)
      : !["Bow","Crossbow","Staff","Warstaff","Spear","Talisman","FishingRod"].includes(kind);
  } else if(kind==="Ring") valid=/^Ring [123]$/.test(slot);
  else if(kind==="LifeFlask") valid=slot==="Flask 1";
  else if(kind==="ManaFlask") valid=slot==="Flask 2";
  else if(kind==="UtilityFlask") valid=/^Charm [1-6]$/.test(slot) && !!item.base?.endsWith("Charm");
  else valid=armour.has(kind) && slot===kind;

  const declared = item.itemClass?.toLowerCase().replace(/\s/g,"");
  const matches = !declared || !armour.has(kind)
    || [kind,kind+"s"].some(value=>value.toLowerCase().replace(/\s/g,"")===declared);
  if(!valid || !matches) throw new Error("The candidate item class does not match the chosen slot.");
  return true;
}

// PoB2 0.25.0 ItemsTab:IsItemValidForSlot. Only the engine can confirm
// character flags. Evaluate the entire final pair, after simultaneous swaps.
function handPair(mainItem:ReturnType<typeof itemFacts>,offItem:ReturnType<typeof itemFacts>) {
  if (!offItem.raw) return "ok";
  const main=bases.get(mainItem.base?.toLowerCase()??"")?.kind;
  const off=bases.get(offItem.base?.toLowerCase()??"")?.kind;
  if(!off || (!main && mainItem.raw) || off==="TrapTool" || main==="TrapTool") return "unknown";
  if(main==="Bow") return off==="Quiver" ? "ok" : off==="Wand" ? "Arcane Archery" : "conflict";
  if(main==="Talisman") return off==="Sceptre" && !/^(unique|relic)$/i.test(offItem.rarity??"")
    ? "Lord of the Wilds" : "conflict";
  if(main==="Staff" || main==="Warstaff") return off==="Focus" ? "Instruments of Power" : "conflict";
  if(main==="Crossbow" || main==="FishingRod" || off==="Quiver" || off==="Wand") return "conflict";
  const giant=/^Two Hand (?:Sword|Mace|Axe)$/;
  if(!offhandOnly.has(off) && off!=="Sceptre" && (main==="Wand" || main==="Sceptre")
     && !/^(?:One|Two) Hand (?:Sword|Mace|Axe)$/.test(off)) return "conflict";
  if(giant.test(main??"") || giant.test(off) ||
    ((main==="Wand" || main==="Sceptre") && off.startsWith("One Hand "))) return "Giant's Blood";
  return "ok";
}

type Scenario = Pick<Plan, "swaps" | "constraints" | "budget">;
export function compareItems(equipment: PobEquipment[], candidates: Candidate[], scenario: Scenario) {
  const changes = scenario.swaps.map(({ slot, itemId, owned }) => {
    const item = candidates.find(c => c.id === itemId);
    const old = equipment.find(e => e.slot === slot);
    if (!old || !item) throw new Error("Choose an equipped slot and a saved item from this workspace.");
    const after = itemFacts(item.raw);
    const recognized=compatibleItem(after,slot);
    return { slot, itemId, recognized, owned, before: itemFacts(old.raw), after, price: item.price ?? null };
  });
  if (new Set(changes.map(c=>c.slot)).size !== changes.length || new Set(changes.map(c=>c.itemId)).size !== changes.length)
    throw new Error("Choose a different item for each distinct slot.");
  const conditions = new Set<string>();
  for(const c of changes) {
    if(!c.slot.startsWith("Weapon ")) continue;
    const slot=(hand:string)=>c.slot.replace(/^Weapon [12]/,"Weapon "+hand);
    const final=(hand:string)=>changes.find(x=>x.slot===slot(hand))?.after ??
      itemFacts(equipment.find(e=>e.slot===slot(hand))?.raw??"");
    const pair=handPair(final("1"),final("2"));
    if(pair==="conflict") throw new Error("These weapon slots conflict. Check the main hand and off hand together in PoB2.");
    if(pair!=="ok") conditions.add(pair==="unknown"?"unconfirmed equipment class":pair);
  }
  const missingSockets = changes.some(c=>c.before.totals.Sockets===undefined || c.after.totals.Sockets===undefined);
  const incomplete = conditions.size>0 || changes.some(({before,after,recognized}) => !recognized || [before, after].some(item => item.unknown.length > 0 || !item.base || !item.rarity || (!item.modifiers.length && /^(rare|magic|unique|relic)$/i.test(item.rarity))));
  const deltas = stats.flatMap(stat => {
    if (stat==="Sockets" && missingSockets) return [];
    if (!changes.some(c => c.after.totals[stat] !== undefined || c.before.totals[stat] !== undefined)) return [];
    const sum = (which: "before" | "after") => changes.reduce((total,change) => total + (change[which].totals[stat] ?? 0), 0);
    return [{ stat, removed:sum("before"), added:sum("after"), delta:sum("after")-sum("before") }];
  });
  const checks = (scenario.constraints ?? []).map(c => {
    const d = deltas.find(d => d.stat === c.stat);
    const known = c.stat!=="Maximum Energy Shield" && c.stat!=="Maximum Life" &&
      (c.stat!=="Sockets" || !missingSockets);
    const projected = known && !incomplete && d && c.current !== undefined ? c.current + d.delta : null;
    return { ...c, projected, status: projected === null ? "unknown" as const : projected >= c.minimum ? "met" as const : "unmet" as const };
  });
  const shopping=changes.filter(c=>!c.owned);
  const unit = scenario.budget?.unit ?? shopping[0]?.price?.unit ?? changes[0]?.price?.unit;
  const total = unit && shopping.every(c => c.price?.unit === unit)
    ? { unit, amount: shopping.reduce((n,c) => n + c.price!.amount, 0) } : null;
  const withinBudget = total && scenario.budget ? total.amount <= scenario.budget.amount : null;
  return { changes, deltas, checks, total, withinBudget, incomplete,
    limitations: (conditions.size?"Verify in PoB2 · "+[...conditions].join(", ")+". ":"")+"Only known direct lines are summed. Life, energy shield, multipliers, passive effects and full equip eligibility require PoB2. Missing socket counts remain unknown." };
}
