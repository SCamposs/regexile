import { getRegexEntry } from "@/src/content/regex";
import { canonical, compose, matchSearch } from "@/src/domain/regex";
import { farmInputSchema, getFarmRecipe, type FarmInput, type FarmRequirement } from "./recipes";

export * from "./recipes";

type Status = "met" | "unmet" | "unknown";
type Check = Pick<FarmRequirement, "id" | "label" | "required" | "detail"> & {
  status: Status;
  items: string[];
};
export type FarmCheck = {
  status: Status;
  checks: Check[];
  conflicts: string[];
  warnings: string[];
};

// A catalogue fragment is deliberately short. First require the whole English
// line in the appropriate item class, then check the actual catalogue filter.
const lines = {
  random: /^Map has (1) additional random Modifier$/i,
  pit: /^Abyssal Monsters have (\d+)% increased Effectiveness for each closed Pit, up to 100%$/i,
  four: /^Map has (\d+)% chance to contain four additional Abysses$/i,
  abyssal: /^(\d+)% increased chance for Abyssal monsters in Map to have Abyssal Modifiers$/i,
  rerolls: /^Ritual Altars in Map allow rerolling Favours (\d+) additional times?$/i,
  omens: /^Ritual Favours in Map have (\d+)% increased chance to be Omens$/i,
  defer: /^Deferring Favours at Ritual Altars in Map costs (\d+)% reduced Tribute$/i,
  economy: /^Rerolling Favours at Ritual Altars in Map costs (\d+)% reduced Tribute$/i,
  hiveblood: /^(\d+)% increased Quantity of Hiveblood found in Map$/i,
  wombgifts: /^(\d+)% increased Quantity of Wombgifts found in Map$/i,
};

type Roll = keyof typeof lines;
const limits: Record<Roll, [string | null, number, number]> = {
  random: [null, 1, 1],
  pit: ["abyss", 8, 12], four: ["abyss", 20, 40], abyssal: ["abyss", 20, 30],
  rerolls: ["ritual", 1, 3], omens: ["ritual", 35, 70], defer: ["ritual", 20, 30], economy: ["ritual", 20, 30],
  hiveblood: ["breach", 30, 60], wombgifts: ["breach", 30, 60],
};
const rolls = Object.keys(lines) as Roll[];

function clean(raw: string) {
  return raw.split(/\r\n?|\n/).map(s => s.trim().replace(/[ \t]+/g, " ")).filter(Boolean);
}

function inspectTablet(raw: string, i: number, result: FarmCheck) {
  const item = "Tablet " + (i + 1);
  const text = clean(raw);
  const bases = text.flatMap(s => {
    const m = /\b(Abyss|Breach|Delirium|Expedition|Irradiated|Overseer|Ritual|Temple) Tablet\b/i.exec(s);
    return m ? [m[1].toLowerCase()] : [];
  });
  const base = bases[0];
  const rarity = text.find(s => /^Rarity: /i.test(s))?.slice(8).toLowerCase();
  const freedom = text.some(s => /^Freedom of Faith$/i.test(s));
  const unique = freedom || rarity === "unique";
  const active = !text.some(s => /^0 uses? remaining\b/i.test(s));
  const hasDescription = text.some(s =>
    !/^(?:-+|Item Class:.*|Rarity:.*|Item Level:.*|\d+ uses? remaining.*|Adds .+ to a Map.*)$/i.test(s)
    && !/\bTablet\b/i.test(s));
  const unknown = !base || text.some(s => /^Unidentified$/i.test(s)) || !hasDescription;
  const matched = new Map<Roll, string>();
  const stale = new Set<Roll>();

  const conflict = (reason: string) => result.conflicts.push(item + " · " + reason);
  if (bases.length > 1 || text.filter(s => /^Rarity:/i.test(s)).length > 1 || text.some(s => /Waystone \(Tier /i.test(s))) {
    conflict("Paste just one Tablet in this slot.");
  }
  if (!active) conflict("No remaining uses.");
  if (freedom && ((base && base !== "ritual") || (rarity && rarity !== "unique"))) {
    conflict("Freedom of Faith needs its own unique Ritual Tablet slot.");
  }
  if (raw.trim() && unknown) result.warnings.push(item + " · Paste the identified English base and all modifier lines.");
  if (text.some(s => /^Map has 2 additional random Modifiers?$/i.test(s))) {
    stale.add("random");
    result.warnings.push(item + " · The old +2 roll is absent from the current Tablet pool.");
  }
  for (const id of rolls) {
    const [kind, min, max] = limits[id];
    for (const line of text) {
      const match = lines[id].exec(line);
      if (!match) continue;
      if (kind && base && base !== kind) conflict("This roll belongs to a different Tablet type.");
      if (matched.has(id) || stale.has(id)) conflict("Two rolls from the same modifier family cannot occupy one Tablet.");
      if (Number(match[1]) < min || Number(match[1]) > max) {
        result.warnings.push(item + " · A value is outside the reviewed roll range. Check the original.");
        stale.add(id);
      } else matched.set(id, line);
    }
  }
  if (unique && matched.size) conflict("Separate the unique Tablet from the regular suffixes.");
  if (matched.size > 2) conflict("Move one of these suffixes to another Tablet. This recipe allows two per rare.");
  if (matched.size > 1 && rarity === "magic") conflict("A Magic Tablet cannot cover both suffixes.");
  if (matched.size && rarity === "normal") conflict("Normal Tablets cannot have explicit suffixes.");
  return { item, base, freedom, unique, rarity, matched, stale, unknown, active };
}
type Tablet = ReturnType<typeof inspectTablet>;

function qualifies(t: Tablet, r: FarmRequirement): Status {
  if (t.unknown) return "unknown";
  if (!t.active) return "unmet";
  if (r.id === "freedom") return t.freedom && t.base === "ritual" ? "met" : "unmet";
  if (r.id === "wildwood") return t.base === "ritual" ? "met" : "unmet";
  if (r.id === "ritual") {
    if (t.base !== "ritual") return "unmet";
    if (t.freedom || t.rarity === "rare") return "met";
    return t.rarity ? "unmet" : "unknown";
  }
  if (r.id === "breach" || r.id === "abyss") return t.base === r.id ? "met" : "unmet";
  const id = r.id as Roll;
  if (t.stale.has(id)) return "unknown";
  const line = t.matched.get(id);
  if (!line || t.unique) return "unmet";
  const entry = getRegexEntry(r.entryIds[0]);
  // Report a mismatch between catalogue and game text as a data gap.
  return entry && matchSearch(canonical(entry), line) ? "met" : "unknown";
}

function tabletCheck(tablets: Tablet[], requirement: FarmRequirement) {
  const all = ["ritual", "breach", "abyss", "wildwood", "hiveblood", "wombgifts", "random"].includes(requirement.id);
  const evaluated = tablets.map(t => ({ item: t.item, status: qualifies(t, requirement) }));
  const items = evaluated.filter(t => t.status === "met").map(t => t.item);
  const unknown = evaluated.filter(t => t.status === "unknown").length + Math.max(0, 3 - tablets.length);
  const needed = all ? 3 : 1;
  const status: Status = items.length >= needed ? "met" : items.length + unknown >= needed ? "unknown" : "unmet";
  const missing = tablets.filter(t => !items.includes(t.item)).map(t => t.item);
  const detail = all && missing.length
    ? requirement.detail + " Check " + missing.join(", ") + "."
    : requirement.detail;
  return { status, items, detail };
}

function waystoneCheck(text: string[], requirement: FarmRequirement): Pick<Check, "status" | "detail" | "items"> {
  const answer = (status: Status, detail = requirement.detail) => ({
    status, detail, items: status === "met" ? ["Waystone"] : [],
  });
  const tiers = text.flatMap(line => {
    const m = /\bWaystone \(Tier (\d{1,2})\)/i.exec(line) ?? /^Waystone Tier: (\d{1,2})$/i.exec(line);
    return m ? [Number(m[1])] : [];
  });
  if (!tiers.length || new Set(tiers).size !== 1 || tiers[0] < 1 || tiers[0] > 16 ||
      text.some(s => /^Unidentified$/i.test(s))) {
    return answer("unknown", "Paste an identified English Waystone with a single readable tier.");
  }
  if (requirement.id === "tier") return answer(tiers[0] >= 15 ? "met" : "unmet", "Read Tier " + tiers[0] + ". " + requirement.detail);
  if (requirement.id === "corrupt") return answer(text.some(s => /^Corrupted$/i.test(s)) ? "met" : text.length > 1 ? "unmet" : "unknown");
  const first = requirement.id === "density" ? "Pack Size" : "Item Rarity";
  for (const field of [first, "Monster Rarity"]) {
    const values = text.filter(s => s.toLowerCase().startsWith(field.toLowerCase() + ":"));
    if (values.length !== 1 || !/: \+?\d+%$/.test(values[0])) return answer("unknown", "Check the " + field + " line on this Waystone.");
  }
  const minimums = requirement.id === "density" ? { packSize: 25, monsterRarity: 25 } : { itemRarity: 40, monsterRarity: 40 };
  const result = compose({ entryIds: [], minimums }, text.join("\n"));
  return answer(result.matches ? "met" : "unmet");
}

export function checkFarm(slug: string, raw: FarmInput): FarmCheck {
  const recipe = getFarmRecipe(slug);
  if (!recipe) throw new Error("Select an existing farm.");
  const input = farmInputSchema.parse(raw);
  const extra = new Set(input.extraRequirements);
  const result: FarmCheck = { status: "unknown", checks: [], conflicts: [], warnings: [] };
  if ([...extra].some(id => !recipe.requirements.some(r => r.id === id && !r.required))) {
    result.conflicts.push("Review the selected options. A requirement is unavailable for this recipe.");
  }
  const tablets = input.tablets.map((s, i) => inspectTablet(s, i, result));
  const filled = input.tablets.filter(s => s.trim()).length;
  const waystone = clean(input.waystone);
  if (waystone.filter(s => /Waystone \(Tier /i.test(s)).length > 1 || waystone.filter(s => /^Rarity:/i.test(s)).length > 1) {
    result.conflicts.push("Check one Waystone at a time.");
  }
  if (waystone.some(s => /^Unidentified$/i.test(s))) result.conflicts.push("Identify the Waystone before use.");
  if (input.slots === undefined) result.warnings.push("Confirm the active slots for this map in the Map Device.");
  else if (input.slots < 3 || filled > input.slots) result.conflicts.push("This setup needs three available slots. Check the map and Waystone.");
  if (input.slots === 4 || filled > 3) result.conflicts.push("The old fourth City slot is outside this three-slot recipe.");
  if (tablets.filter(t => t.freedom).length > 1) result.conflicts.push("Reserve exactly one role for Freedom of Faith. Use regular Tablets for the other two.");
  if (slug === "ritual") {
    result.warnings.push("Check the final deferral fee at the altar. Tablet percentages alone cannot establish free deferral.");
  }
  if (slug === "fractured-orb") {
    result.warnings.push("Confirm Cleansed and Healing the Land manually. Wildwood access is unverified for this league.");
  }
  result.checks = recipe.requirements.map(r => ({
    id: r.id, label: r.label, required: r.required || extra.has(r.id),
    ...(r.scope === "tablet" ? tabletCheck(tablets, r) : waystoneCheck(waystone, r)),
  }));
  const required = result.checks.filter(row => row.required);
  if (result.conflicts.length || required.some(row => row.status === "unmet")) result.status = "unmet";
  else if (filled === 3 && input.slots === 3 && required.every(row => row.status === "met")) result.status = "met";
  return result;
}
