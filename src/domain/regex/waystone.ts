export const properties = {
  packSize: "Pack Size", itemRarity: "Item Rarity", monsterRarity: "Monster Rarity",
  tier: "Tier", revives: "Revives Available",
} as const;
export type Property = keyof typeof properties;

function digitRange(from: number, to = 9) {
  return from === to ? String(from) : "[" + from + "-" + to + "]";
}

// Plain, non-negative decimal rolls only. A long string of leading zeros must
// never turn a low value into a high roll by matching a wider alternative.
function atLeast(n: number) {
  if (n === 0) return "(0|[1-9]\\d*)";
  if (n === 1) return "[1-9]\\d*";
  const digits = String(n);
  const alternatives: string[] = [];
  for (let i = digits.length - 1; i >= 0; i--) {
    const min = Number(digits[i]) + Number(i !== digits.length - 1);
    if (min <= 9) alternatives.push(digits.slice(0, i) + digitRange(min) + "\\d".repeat(digits.length - i - 1));
  }
  alternatives.push("[1-9]" + "\\d".repeat(digits.length) + "+");
  return "(" + alternatives.join("|") + ")";
}

export function numeric(property: Property, value: number) {
  const limit = property === "tier" ? 16 : property === "revives" ? 6 : 999;
  const start = Number(property === "tier");
  if (!Object.hasOwn(properties, property)) throw new Error("Unknown Waystone property.");
  if (!Number.isInteger(value) || value < start || value > limit)
    throw new Error(properties[property] + " needs a whole number from " + start + " to " + limit + ".");
  if (property === "tier") {
    const range = value < 10 ? digitRange(value) + "|1[0-6]" : "1" + digitRange(value - 10, 6);
    return '"Waystone \\(Tier (' + range + ')\\)|^Waystone Tier: (' + range + ')$"';
  }
  if (property === "revives") return '"^Revives Available: ' + digitRange(value, 6) + '$"';
  return '"^' + properties[property] + ': \\+?' + atLeast(value) + '%$"';
}
