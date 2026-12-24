const rerolls = String.raw`favours \d+ add`;
const rerollCost = "rerolling favours.*reduced tribute";
const deferral = "deferring favours";
const omens = "be omens";

function quotePair(first: string, second: string) {
  return '"' + first + '" "' + second + '"';
}

export const ritualCraftSearches = {
  tributeBulk: { label: "Any essential modifier", value: '"' + [rerollCost, deferral, omens].join("|") + '"' },
  "ritual-tribute-deferral": { label: "Required combination", value: quotePair(rerollCost, deferral) },
  "ritual-omen-reroll-cost": { label: "City alternative", value: quotePair(omens, rerollCost) },
  bulk: { label: "Any essential modifier", value: `"${rerolls}|${deferral}|${omens}"` },
  "ritual-rerolls-deferral": { label: "Required combination", value: `"${rerolls}" "${deferral}"` },
  "ritual-omen-deferral": { label: "Required combination", value: `"${omens}" "${deferral}"` },
  freedom: { label: "Any roll", value: '"freedom of faith"' },
} as const;

export const tributeSingleSearches = [
  { label: "Reduced reroll cost", value: '"' + rerollCost + '"' },
  { label: "Reduced deferral cost", value: '"' + deferral + '"' },
  { label: "Increased Omen chance", value: '"' + omens + '"' },
];

export const ritualCraftCurrencies = {
  transmutation: "Orb of Transmutation",
  augmentation: "Orb of Augmentation",
  alchemy: "Orb of Alchemy",
  regal: "Regal Orb",
  exalted: "Exalted Orb",
  divine: "Divine Orb",
} as const;
