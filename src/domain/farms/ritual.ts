export const ritualRevision = "poe2-1.0.0c-ritual-v2.0";
export const ritualTributeRevision = "poe2-1.0.0c-ritual-v2.1";
export const ritualRouteRevision = "poe2-1.0.0c-ritual-v2.2";
export const supportsTribute = (version: string) => version === ritualTributeRevision || version === ritualRouteRevision;
export const ritualVariants = {
  tribute: { label: "Tribute Economy", slots: 3, targetDeferral: 25, defaultDeferral: 29 },
  standard: { label: "Standard Maps", slots: 3, targetDeferral: 28, defaultDeferral: 30 },
  city: { label: "City Maps", slots: 4, targetDeferral: 25, defaultDeferral: 27 },
} as const;
export type RitualVariant = keyof typeof ritualVariants;

export function isRitualSetupRecipe(version: string) {
  return version === ritualRevision || supportsTribute(version);
}

export function ritualVariantFor(version: string, variant?: RitualVariant): RitualVariant {
  if (supportsTribute(version)) return variant ?? "tribute";
  return variant === "city" ? "city" : "standard";
}

export const ritualRates = {
  patientDevotion: 50,
  matriarchPerTablet: 5,
  jadoMaximum: 40,
  cartography: 25,
  deferralMinimum: 20,
  deferralMaximum: 30,
  freedomMinimum: 10,
  freedomMaximum: 15,
} as const;

const roles = {
  tribute: { label: "Tribute Engine", filter: "ritual-tribute-deferral", mods: ["RitualRerollCostIncrease", "RitualDeferCostIncrease"] },
  reroll: { label: "Reroll Engine", filter: "ritual-rerolls-deferral", mods: ["RitualAdditionalReroll", "RitualDeferCostIncrease"] },
  omen: { label: "Omen Engine", filter: "ritual-omen-deferral", mods: ["RitualOmenChance", "RitualDeferCostIncrease"] },
  extraOmen: { label: "Additional Omen Engine", filter: "ritual-omen-deferral", mods: ["RitualOmenChance", "RitualDeferCostIncrease"] },
  freedom: { label: "Freedom of Faith", filter: null, mods: [] },
} as const;

export function ritualTabletRoles(variant: RitualVariant) {
  return variant === "city" ? [roles.reroll, roles.omen, roles.extraOmen, roles.freedom] :
    [variant === "tribute" ? roles.tribute : roles.reroll, roles.omen, roles.freedom];
}

export type RitualDeferralOptions = {
  slots: 3 | 4;
  deferralRolls: readonly number[];
  patientDevotion: boolean;
  matriarch: boolean;
  partialTranslations: number;
  freedomCost: number;
  cartography: boolean;
};

export function estimateRitualDeferral(options: RitualDeferralOptions) {
  const rates = ritualRates;
  const tabletEffect = 100 + (options.matriarch ? options.slots * rates.matriarchPerTablet : 0)
    + options.partialTranslations - (options.cartography ? rates.cartography : 0);
  const freedomImpact = options.freedomCost * tabletEffect / 100;
  const total = options.deferralRolls.slice(0, options.slots).reduce((sum, value) => sum + value, 0);
  const reduction = (options.patientDevotion ? rates.patientDevotion : 0) + (total - options.freedomCost) * tabletEffect / 100;
  return { tabletEffect, freedomImpact, reduction, margin: reduction - 100 };
}

export const ritualEconomyFilter = "ritual-omen-reroll-cost";

export function readFreedomCost(lines: readonly string[]) {
  const values = lines.flatMap(line => {
    const value = /^Favours at Ritual Altars in Area costs (1[0-5])% increased Tribute$/i.exec(line)?.[1];
    return value === undefined ? [] : [Number(value)];
  });
  return values.length === 1 ? values[0] : undefined;
}
