import { getTechnicalFarmFilter, technicalFarmFilterEvidence, technicalFarmRevision, technicalFarmWaystoneRequirements } from "@/src/content/farm-archive";
import { canonical, matchSearch } from "@/src/domain/regex";
import { farmInputSchema, getFarmRecipe, type FarmInput, type FarmRequirement } from "./recipes";
import { ritualRouteRevision, isRitualSetupRecipe, readFreedomCost, ritualVariantFor, ritualTabletRoles, ritualVariants } from "./ritual";
import affixes from "./tablet-affixes-1-0-0.json";

export * from "./recipes";

type Status = "met" | "unmet" | "unknown";
type Check = Pick<FarmRequirement, "id" | "label" | "required" | "detail"> & {
  status: Status;
  items: string[];
};
export type FarmCheck = {
  status: Status;
  checks: Check[];
  tablets: { item: string; base: string; prefixes: number; suffixes: number; usesRemaining: number | null }[];
  conflicts: string[];
  warnings: string[];
  ritual?: { deferralRolls: number[]; freedomCost?: number; cityEconomy: boolean };
};

// Match a complete English line against the pinned pool. Even a roll outside
// the recipe occupies a slot and can conflict with another modifier family.
const pool = new Map(affixes.map(row => [row.line, row]));
const rolls: Record<string, string> = {
  random: "MapAdditionalModifier",
  pit: "AbyssEffectivenessPerChasm", four: "Abyss4AdditionalChance", abyssal: "AbyssExtraModifiers",
  rerolls: "RitualAdditionalReroll", omens: "RitualOmenChance",
  defer: "RitualDeferCostIncrease", economy: "RitualRerollCostIncrease",
  hiveblood: "BreachHivebloodQuantity", wombgifts: "BreachWombgiftQuantity",
};

function clean(raw: string) {
  return raw.split(/\r\n?|\n/).map(s => s.trim().replace(/[ \t]+/g, " ")).filter(Boolean);
}

const tabletBase = /\b(Abyss|Breach|Delirium|Expedition|Irradiated|Overseer|Ritual|Temple) Tablet\b/i;
const waystoneTier = /\bWaystone \(Tier (\d{1,2})\)/i;
const tierLine = /^Waystone Tier: (\d{1,2})$/i;

function inspectTablet(raw: string, i: number, result: FarmCheck) {
  const item = "Tablet " + (i + 1);
  const text = clean(raw);
  const bases = text.flatMap((line, index) => {
    const match = tabletBase.exec(line);
    return match ? [{ key: match[1].toLowerCase(), index }] : [];
  });
  const base = bases[0]?.key;
  const rarity = text.find(s => /^Rarity: /i.test(s))?.slice(8).toLowerCase();
  const freedom = text.some(s => /^Freedom of Faith$/i.test(s));
  const unique = freedom || rarity === "unique";
  const description = base ? text.slice(bases[0].index + 1) : [];
  const hasDescription = description.some(s =>
    !/^(?:-+|Item Class:.*|Rarity:.*|Item Level:.*|\d+ uses? remaining.*|Adds .+ to a Map.*|Corrupted|Mirrored)$/i.test(s));
  const unknown = !base || text.some(s => /^Unidentified$/i.test(s)) || !hasDescription ||
    (!!rarity && !["unique", "rare", "magic", "normal"].includes(rarity));
  const matched = new Map<string, string>();
  const stale = new Set<string>();
  let unsupported = false, outOfRange = false;
  const families = new Set<string>();
  const conflicts = new Set<string>();
  const counts = { prefix: 0, suffix: 0 };
  const uses = text.flatMap(s => {
    const m = /^(\d+) uses? remaining\b/i.exec(s);
    return m ? [Number(m[1])] : [];
  });
  const classes = text.filter(s => /^Item Class:/i.test(s));
  if (classes.some(s => !/^Item Class: (?:(?:Precursor )?Tablets?|TowerAugmentation)$/i.test(s))) {
    conflicts.add("The item class is not a Tablet.");
  }
  if (bases.length > 1 || classes.length > 1 || text.filter(s => /^Rarity:/i.test(s)).length > 1 ||
    text.some(s => waystoneTier.test(s) || tierLine.test(s))) {
    conflicts.add("Paste just one Tablet in this slot.");
  }
  if (uses.includes(0)) conflicts.add("No remaining uses.");
  if (uses.length > 1 || uses.some(n => !Number.isSafeInteger(n))) conflicts.add("Check the remaining uses.");
  if (freedom && ((base && base !== "ritual") || (rarity && rarity !== "unique"))) {
    conflicts.add("Freedom of Faith needs its own unique Ritual Tablet slot.");
  }
  if (raw.trim() && unknown) result.warnings.push(item + " · Paste the identified English base and all modifier lines.");
  for (const line of description) {
    if (/^Map has 2 additional random Modifiers?$/i.test(line)) {
      if (!stale.has(rolls.random)) result.warnings.push(item + " · The old +2 roll is absent from the current Tablet pool.");
      stale.add(rolls.random);
      continue;
    }
    const template = line.toLowerCase().replace(/\b1 additional time$/, "1 additional times").replace(/\d+/, "#");
    const rule = !line.includes("#") && pool.get(template);
    if (!rule) {
      if (!unique && /(?:\d+%|^(?:Map has|Map contains|Ritual Favours) )/i.test(line)) unsupported = true;
      continue;
    }
    if (rule.base && rule.base !== base) conflicts.add("This roll belongs to a different Tablet type.");
    if (families.has(rule.family)) conflicts.add("Two rolls from the same modifier family cannot occupy one Tablet.");
    families.add(rule.family);
    const value = Number(/\d+/.exec(line)?.[0]);
    if (rule.min !== null && rule.max !== null && !(value >= rule.min && value <= rule.max)) {
      stale.add(rule.id);
      outOfRange = true;
      continue;
    }
    counts[rule.type === "prefix" ? "prefix" : "suffix"]++;
    matched.set(rule.id, line);
  }
  if (outOfRange) result.warnings.push(item + " · A value is outside the reviewed roll range. Check the original.");
  if (unsupported) result.warnings.push(item + " · A possible modifier is unrecognized. Check the original English lines.");
  if (unique && matched.size) conflicts.add("Separate the unique Tablet from regular affixes.");
  if (matched.size && rarity === "normal") conflicts.add("Normal Tablets cannot have explicit affixes.");
  const limit = rarity === "magic" ? 1 : 2;
  for (const type of ["prefix", "suffix"] as const) {
    if (counts[type] > limit) conflicts.add("Too many " + type + "es. Move a roll to a different Tablet.");
  }
  for (const issue of conflicts) result.conflicts.push(item + " · " + issue);
  if (base) result.tablets.push({
    item, base, prefixes: counts.prefix, suffixes: counts.suffix,
    usesRemaining: uses.length === 1 && Number.isSafeInteger(uses[0]) ? uses[0] : null,
  });
  return { item, base, freedom, unique, rarity, matched, stale, unknown: unknown || unsupported, active: !conflicts.size };
}
type Tablet = ReturnType<typeof inspectTablet>;

function qualifies(t: Tablet, r: FarmRequirement): Status {
  if (!t.active) return "unmet";
  if (t.unknown) return "unknown";
  if (r.id === "freedom") return t.freedom && t.base === "ritual" ? "met" : "unmet";
  if (r.id === "wildwood") return t.base === "ritual" ? "met" : "unmet";
  if (r.id === "ritual") {
    if (t.base !== "ritual") return "unmet";
    if (t.freedom || t.rarity === "rare") return "met";
    return t.rarity ? "unmet" : "unknown";
  }
  if (r.id === "breach" || r.id === "abyss") return t.base === r.id ? "met" : "unmet";
  const id = rolls[r.id];
  if (t.stale.has(id)) return "unknown";
  const line = t.matched.get(id);
  if (!line || t.unique) return "unmet";
  const entry = getTechnicalFarmFilter(r.entryIds[0]);
  // Report a mismatch between catalogue and game text as a data gap.
  return entry && matchSearch(canonical(entry), line, technicalFarmFilterEvidence.limit) ? "met" : "unknown";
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
    const m = waystoneTier.exec(line) ?? tierLine.exec(line);
    return m ? [Number(m[1])] : [];
  });
  if (!tiers.length || new Set(tiers).size !== 1 || tiers[0] < 1 || tiers[0] > 16 ||
      text.some(s => /^Unidentified$/i.test(s))) {
    return answer("unknown", "Paste an identified English Waystone with a single readable tier.");
  }
  if (requirement.id === "tier") return answer(tiers[0] >= 15 ? "met" : "unmet", "Read Tier " + tiers[0] + ". " + requirement.detail);
  if (requirement.id === "corrupt") return answer(text.some(s => /^Corrupted$/i.test(s)) ? "met" : text.length > 1 ? "unmet" : "unknown");
  if (requirement.id === "tribute-pack-size") {
    const sizes = text.flatMap(line => /^Pack Size: \+?(\d+)%$/i.exec(line)?.[1] ?? []);
    return answer(sizes.length !== 1 ? "unknown" : Number(sizes[0]) >= 30 ? "met" : "unmet");
  }
  const first = requirement.id === "density" ? "Pack Size" : "Item Rarity";
  const properties: string[] = [];
  for (const field of [first, "Monster Rarity"]) {
    const values = text.filter(s => s.toLowerCase().startsWith(field.toLowerCase() + ":"));
    if (values.length !== 1 || !/: \+?\d+%$/.test(values[0])) return answer("unknown", "Check the " + field + " line on this Waystone.");
    properties.push(values[0]);
  }
  const pattern = technicalFarmWaystoneRequirements[requirement.id === "density" ? "density" : "rarity"];
  return answer(matchSearch(pattern, properties.join("\n"), technicalFarmFilterEvidence.limit) ? "met" : "unmet");
}

function ritualTabletCheck(tablet: Tablet | undefined, mods: readonly string[], alternate: boolean): Status {
  if (!tablet) return "unknown";
  if (!tablet.active || (tablet.base && tablet.base !== "ritual")) return "unmet";
  if (tablet.unknown || tablet.stale.size) return "unknown";
  if (!mods.length) return tablet.freedom ? "met" : "unmet";
  if (tablet.rarity !== "rare") return tablet.rarity ? "unmet" : "unknown";
  return alternate || mods.every(id => tablet.matched.has(id)) ? "met" : "unmet";
}

// Keep the 1.0.0 technical recipe and its reports intact for archived sessions.
export function checkFarm(slug: string, raw: FarmInput, version = technicalFarmRevision): FarmCheck {
  const recipe = getFarmRecipe(slug, version);
  if (!recipe) throw new Error("Select an existing farm.");
  const input = farmInputSchema.parse(raw);
  const extra = new Set(input.extraRequirements);
  const result: FarmCheck = { status: "unknown", checks: [], tablets: [], conflicts: [], warnings: [] };
  if ([...extra].some(id => !recipe.requirements.some(r => r.id === id && !r.required))) {
    result.conflicts.push("Review the selected options. A requirement is unavailable for this recipe.");
  }
  const isRitualV2 = isRitualSetupRecipe(recipe.version);
  const variant = ritualVariantFor(recipe.version, input.ritualVariant);
  const needed = isRitualV2 ? ritualVariants[variant].slots : 3;
  const selected = isRitualV2 ? input.tablets.slice(0, needed) : input.tablets;
  const tablets = selected.map((s, i) => inspectTablet(s, i, result));
  const filled = selected.filter(s => s.trim()).length;
  const waystone = clean(input.waystone);
  const classes = waystone.filter(s => /^Item Class:/i.test(s));
  const titles = Array.from(input.waystone.matchAll(/\bWaystone[ \t]+\(Tier[ \t]+(\d+)\)/gi), m=>m[1]);
  const tiers = waystone.map(s => tierLine.exec(s)?.[1]).filter(Boolean);
  const priorConflicts=result.conflicts.length;
  if (classes.some(s => !/^Item Class: (?:Waystones?|Maps?)$/i.test(s)) || waystone.some(s => tabletBase.test(s) || /\bPrecursor Tablet\b/i.test(s))) {
    result.conflicts.push("Paste a Waystone in the Waystone field.");
  }
  if (titles.length > 1 || tiers.length > 1 || classes.length > 1 || waystone.filter(s => /^Rarity:/i.test(s)).length > 1) {
    result.conflicts.push("Check one Waystone at a time.");
  }
  if (titles[0] && tiers[0] && Number(titles[0]) !== Number(tiers[0])) {
    result.conflicts.push("The Waystone title and tier disagree.");
  }
  if (waystone.some(s => /^Unidentified$/i.test(s))) result.conflicts.push("Identify the Waystone before use.");
  const readableWaystone=priorConflicts===result.conflicts.length ? waystone : [];
  if (input.slots === undefined) result.warnings.push("Confirm the active slots for this map in the Map Device.");
  else if (input.slots < needed || filled > input.slots) result.conflicts.push(isRitualV2
    ? `This variant needs ${needed} active slots. Check the Map Device for inactive Tablets.`
    : "This setup needs three available slots. Check the map and Waystone.");
  if (!isRitualV2 && (input.slots === 4 || input.tablets[3]?.trim())) result.conflicts.push("The old fourth City slot is outside this three-slot recipe.");
  if (tablets.filter(t => t.freedom).length > 1) result.conflicts.push(isRitualV2
    ? "Reserve exactly one slot for Freedom of Faith."
    : "Reserve exactly one role for Freedom of Faith. Use regular Tablets for the other two.");
  if (slug === "ritual") {
    result.warnings.push("Check the final deferral fee at the altar. Tablet percentages alone cannot establish free deferral.");
  }
  if (slug === "fractured-orb") {
    result.warnings.push("Confirm Cleansed and Healing the Land manually. Wildwood access is unverified for this league.");
  }
  if (isRitualV2) {
    const economy = tablets[2]?.matched;
    const cityEconomy = variant === "city" && Boolean(economy?.has(rolls.omens) && economy.has(rolls.economy));
    const roles = ritualTabletRoles(variant);
    const roleIndices: Record<string, number> = { "tribute-engine": 0, "reroll-engine": 0, "omen-engine": 1, "city-engine": 2, freedom: needed - 1 };
    const deferralRolls = tablets.slice(0, needed - 1).map(tablet => tablet.active && !tablet.unknown
      ? Number(/\d+/.exec(tablet.matched.get(rolls.defer) ?? "")?.[0] ?? 0) : 0);
    const unique = tablets[needed - 1];
    const freedomCost = unique?.freedom && unique.active && !unique.unknown
      ? readFreedomCost(clean(selected[needed - 1])) : undefined;
    result.ritual = { deferralRolls, freedomCost, cityEconomy };
    if (cityEconomy) result.warnings.push("Check the remaining two deferral rolls at the altar before using the reroll-cost alternative.");
    if (freedomCost !== undefined && freedomCost > 10) result.warnings.push(`Freedom of Faith · ${freedomCost}% cost is usable. Look for 10% to improve the deferral margin.`);
    if (variant === "tribute" && deferralRolls.every(Boolean) && deferralRolls.length === 2) {
      const sum = deferralRolls.reduce((total, roll) => total + roll, 0);
      if (sum < 50) result.warnings.push("Aim for at least 50% combined deferral reduction on the two Rare Tablets.");
    }
    result.checks = recipe.requirements.filter(r => {
      if (recipe.version === ritualRouteRevision && variant !== "city") {
        return !["city-engine", "density", variant === "tribute" ? "reroll-engine" : "tribute-engine"].includes(r.id);
      }
      if (r.id === "city-engine") return variant === "city";
      if (["tribute-engine", "tribute-pack-size", "corrupt"].includes(r.id)) return variant === "tribute";
      return variant !== "tribute" || !["reroll-engine", "density"].includes(r.id);
    }).map(r => {
      if (recipe.version === ritualRouteRevision && variant === "city" && r.id === "tier") {
        r = { ...r, required: true, detail: "Confirm all four active Tablets in the Map Device." };
      }
      const required = r.required || extra.has(r.id);
      if (r.scope === "waystone") return { id: r.id, label: r.label, required, ...waystoneCheck(readableWaystone, r) };
      const index = roleIndices[r.id];
      const status = ritualTabletCheck(tablets[index], roles[index].mods, r.id === "city-engine" && cityEconomy);
      if (status === "met" && r.id !== "freedom") {
        const target = ritualVariants[variant].targetDeferral;
        const reroller = index === 0;
        const tributeEngine = r.id === "tribute-engine";
        const ideal = reroller ? (tributeEngine ? 25 : 3) : 60;
        const mainMod = reroller ? (tributeEngine ? rolls.economy : rolls.rerolls) : rolls.omens;
        const mainRoll = Number(/\d+/.exec(tablets[index].matched.get(mainMod) ?? "")?.[0] ?? 0);
        const useEconomy = r.id === "city-engine" && cityEconomy;
        if (mainRoll < ideal || (!useEconomy && deferralRolls[index] < target)) {
          const primary = tributeEngine ? mainRoll + "% reduced reroll cost (target 25–30%)" : reroller ? `+${mainRoll} rerolls (target +${ideal})` : `${mainRoll}% Omen chance (target ${ideal}–70%)`;
          const defer = useEconomy ? "" : ` and ${deferralRolls[index]}% reduced deferral (target ${target}–30%)`;
          result.warnings.push(`Tablet ${index + 1} · Starter roll: ${primary}${defer}.`);
        }
      }
      return { id: r.id, label: r.label, required, status, items: status === "met" ? [tablets[index].item] : [], detail: r.detail };
    });
  } else {
    result.checks = recipe.requirements.map(r => ({
      id: r.id, label: r.label, required: r.required || extra.has(r.id),
      ...(r.scope === "tablet" ? tabletCheck(tablets, r) : waystoneCheck(readableWaystone, r)),
    }));
  }
  const required = result.checks.filter(row => row.required);
  if (result.conflicts.length || required.some(row => row.status === "unmet")) result.status = "unmet";
  else if (filled === needed && (isRitualV2 ? (input.slots ?? 0) >= needed : input.slots === 3) && tablets.every(t => !t.stale.size) &&
    required.every(row => row.status === "met")) result.status = "met";
  return result;
}
