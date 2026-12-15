import { SEARCH_LIMIT, TARGET_PATCH } from "@/src/config/game";
import { getRegexEntry, type RegexEntry } from "@/src/content/regex";

import { numeric, properties, type Property } from "./waystone";
export { properties, type Property };
export type Preset = {
  entryIds: string[];
  minimums?: Partial<Record<Property, number>>;
  mode?: "and" | "or";
};

export function canonical(entry: RegexEntry) {
  return entry.combinedPattern ?? entry.patterns[0]?.value ?? "";
}

function clauses(pattern: string) {
  const parts = [...pattern.matchAll(/"([^"\r\n]+)"/g)];
  if (!parts.length || parts.map(part => part[0]).join(" ") !== pattern)
    throw new Error("Expected quoted filters separated by spaces.");
  return parts.map(part => part[1]);
}

// For trusted catalogue/compiler output only. Neither transport accepts an arbitrary expression.
export function matchSearch(pattern: string, text: string, limit = SEARCH_LIMIT) {
  if (text.length > 16384 || pattern.length > limit)
    throw new Error("Item or filter is too long.");
  return clauses(pattern).every(term => {
    const negative = term.startsWith("!");
    return new RegExp(negative ? term.slice(1) : term, "im").test(text) !== negative;
  });
}

function splitAnd(parts: string[], limit: number) {
  const batches: string[] = [];
  for (const part of parts) {
    if (part.length > limit) throw new Error("A single filter exceeds the search limit.");
    const last = batches.length - 1;
    if (last < 0 || batches[last].length + part.length + 1 > limit) batches.push(part);
    else batches[last] += " " + part;
  }
  return batches;
}

export type FilterCatalogue = { getEntry: typeof getRegexEntry; patch: string; limit: number };
const currentCatalogue: FilterCatalogue = { getEntry: getRegexEntry, patch: TARGET_PATCH, limit: SEARCH_LIMIT };

export function compose(input: Preset, text?: string, catalogue = currentCatalogue) {
  const { getEntry, patch, limit } = catalogue;
  if (input.entryIds.length > 20) throw new Error("Choose at most 20 catalogue entries.");
  if (input.mode !== undefined && input.mode !== "or" && input.mode !== "and") throw new Error("Select All or Any requirements.");
  const entries = [...new Set(input.entryIds)].map(id => {
    const entry = getEntry(id);
    if (!entry || !canonical(entry)) throw new Error("Choose an existing filter with a pattern.");
    if (entry.verification === "historical") throw new Error("This filter uses a retired Tablet modifier.");
    return entry;
  });
  if (text !== undefined) {
    if (text.length > 16384) throw new Error("Paste up to 16,384 characters per item.");
    const duplicate = [
      /^[ \t]*Item Class:/gim, /^[ \t]*Rarity:/gim, /\bWaystone \(Tier \d+\)/gi, /^[ \t]*Waystone Tier:/gim,
      /\b(?:Abyss|Breach|Delirium|Expedition|Irradiated|Overseer|Ritual|Temple|Precursor) Tablet\b/gi,
    ];
    if (duplicate.some(re => (text.match(re)?.length ?? 0) > 1))
      throw new Error("Paste one item at a time. Requirements must be met on the same item.");
  }
  const numericParts = Object.entries(input.minimums ?? {}).map(([key, n]) => {
    const property = key as Property;
    const value = numeric(property, n);
    return { value, label: properties[property]+" ≥ "+n+(key==="tier"||key==="revives"?"":"%") };
  });
  const isMap = (e: RegexEntry) => e.id.startsWith("maps-");
  if (entries.some(e => !isMap(e)) && (entries.some(isMap) || numericParts.length))
    throw new Error("Check Tablets and Waystones separately.");
  const requirements = new Map<string, {value:string;label:string}[]>();
  for (const entry of entries) {
    const pattern = canonical(entry);
    if (!requirements.has(pattern)) {
      requirements.set(pattern, entry.patterns.map(p => ({value:p.value,label:p.label ?? entry.title})));
    }
  }
  for (const part of numericParts) if (!requirements.has(part.value)) requirements.set(part.value, [part]);
  const parts = [...requirements.keys()];
  if (!parts.length) throw new Error("Choose a filter or set a minimum first.");
  const any = input.mode === "or" && parts.length > 1;
  const terms = parts.map(clauses);
  const canCombine = !any || terms.every(group => group.length === 1 && !group[0].startsWith("!"));
  const combined = any ? '"' + terms.map(group => group[0]).join("|") + '"' : [...new Set(terms.flat())].map(term => '"' + term + '"').join(" ");
  const fits = canCombine && combined.length <= limit;
  const searches = fits ? [combined] : any ? parts : splitAnd([...new Set(terms.flat())].map(term => '"' + term + '"'), limit);
  const checks = parts.map(pattern => {
    const clauses = requirements.get(pattern)!.map(({value,label}) => ({
      label, pattern:value, matches:text === undefined ? null : matchSearch(value,text,limit),
    }));
    return {pattern, matches:text === undefined ? null : clauses.every(c=>c.matches), clauses};
  });
  const matches = text === undefined ? null : any ? checks.some(c => c.matches) : checks.every(c => c.matches);
  return {
    patch, clientTested: false, limit, mode: any ? "or" : "and",
    length: canCombine ? combined.length : null, searches, matches, checks,
    guidance: fits ? null : any
      ? "Run each search separately and keep items matching any one. A single OR cannot preserve all these clauses within the limit."
      : "Over the limit. Run each search separately on the same item and require every search to match.",
  };
}
