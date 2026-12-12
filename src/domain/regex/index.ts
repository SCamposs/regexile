import { SEARCH_LIMIT, TARGET_PATCH } from "@/src/config/game";
import { getRegexEntry, type RegexEntry } from "@/src/content/regex";

export const properties = {
  packSize: "Pack Size", itemRarity: "Item Rarity", monsterRarity: "Monster Rarity",
  tier: "Tier", revives: "Revives Available",
} as const;
export type Property = keyof typeof properties;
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
export function matchSearch(pattern: string, text: string) {
  if (text.length > 16384 || pattern.length > SEARCH_LIMIT)
    throw new Error("Item or filter is too long.");
  return clauses(pattern).every(term => {
    const negative = term.startsWith("!");
    return new RegExp(negative ? term.slice(1) : term, "im").test(text) !== negative;
  });
}

function digitRange(from: number, to = 9) {
  return from === to ? String(from) : "[" + from + "-" + to + "]";
}

// Require either the exact lower bound prefix or a greater digit followed by a fixed suffix.
function atLeast(n: number) {
  const digits = String(n);
  const alternatives: string[] = [];
  for (let i = digits.length - 1; i >= 0; i--) {
    const min = Number(digits[i]) + Number(i !== digits.length - 1);
    if (min <= 9) alternatives.push(digits.slice(0, i) + digitRange(min) + "\\d".repeat(digits.length - i - 1));
  }
  alternatives.push("\\d".repeat(digits.length + 1) + "+");
  return "(" + alternatives.join("|") + ")";
}

function numeric(property: Property, value: number) {
  const limit = property === "tier" ? 16 : property === "revives" ? 6 : 999;
  if (!Object.hasOwn(properties, property) || !Number.isInteger(value) || value < Number(property === "tier") || value > limit)
    throw new Error("Check the range for " + property + ".");
  if (property === "tier") {
    const range = value < 10 ? digitRange(value) + "|1[0-6]" : "1" + digitRange(value - 10, 6);
    return '"Tier (' + range + ')\\)"';
  }
  if (property === "revives") return '"^Revives Available: ' + digitRange(value, 6) + '$"';
  return '"^' + properties[property] + ': \\+?' + atLeast(value) + '%"';
}

function splitAnd(parts: string[]) {
  const batches: string[] = [];
  for (const part of parts) {
    if (part.length > SEARCH_LIMIT) throw new Error("A single filter exceeds the search limit.");
    const last = batches.length - 1;
    if (last < 0 || batches[last].length + part.length + 1 > SEARCH_LIMIT) batches.push(part);
    else batches[last] += " " + part;
  }
  return batches;
}

export function compose(input: Preset, text?: string) {
  if (input.entryIds.length > 20) throw new Error("Choose at most 20 catalogue entries.");
  const entries = [...new Set(input.entryIds)].map(id => {
    const entry = getRegexEntry(id);
    if (!entry || !canonical(entry)) throw new Error("Choose an existing filter with a pattern.");
    if (entry.verification === "historical") throw new Error("This filter uses a retired Tablet modifier.");
    return entry;
  });
  const numericParts = Object.entries(input.minimums ?? {}).map(([key,n]) => numeric(key as Property, n));
  const isMap = (e: RegexEntry) => e.id.startsWith("maps-");
  if (entries.some(e => !isMap(e)) && (entries.some(isMap) || numericParts.length))
    throw new Error("Check Tablets and Waystones separately.");
  const parts = [...new Set([...entries.map(canonical), ...numericParts])];
  if (!parts.length) throw new Error("Choose a filter or set a minimum first.");
  const any = input.mode === "or" && parts.length > 1;
  const terms = parts.map(clauses);
  const canCombine = !any || terms.every(group => group.length === 1 && !group[0].startsWith("!"));
  const combined = any ? '"' + terms.map(group => group[0]).join("|") + '"' : parts.join(" ");
  const fits = canCombine && combined.length <= SEARCH_LIMIT;
  const searches = fits ? [combined] : any ? parts : splitAnd(terms.flat().map(term => '"' + term + '"'));
  const checks = parts.map(pattern => ({ pattern, matches: text === undefined ? null : matchSearch(pattern, text) }));
  const matches = text === undefined ? null : any ? checks.some(c => c.matches) : checks.every(c => c.matches);
  return {
    patch: TARGET_PATCH, clientTested: false, limit: SEARCH_LIMIT, mode: any ? "or" : "and",
    length: canCombine ? combined.length : null, searches, matches, checks,
    guidance: fits ? null : any
      ? "Run each search separately and keep items matching any one. A single OR cannot preserve all these clauses within the limit."
      : "Over the limit. Run each search separately on the same item and require every search to match.",
  };
}
