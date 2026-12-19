const rerolls = String.raw`favours \d+ add`;
const deferral = "deferring favours";
const omens = "be omens";

export const ritualCraftSearches = {
  bulk: { label: "Any essential modifier", value: `"${rerolls}|${deferral}|${omens}"` },
  "ritual-rerolls-deferral": { label: "Required combination", value: `"${rerolls}" "${deferral}"` },
  "ritual-omen-deferral": { label: "Required combination", value: `"${omens}" "${deferral}"` },
  freedom: { label: "Any roll", value: '"freedom of faith"' },
} as const;

export const ritualCraftCurrencies = {
  transmutation: "Orb of Transmutation",
  augmentation: "Orb of Augmentation",
  alchemy: "Orb of Alchemy",
  regal: "Regal Orb",
  exalted: "Exalted Orb",
  divine: "Divine Orb",
} as const;
