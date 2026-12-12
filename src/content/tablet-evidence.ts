// English non-unique Tablet affixes. Keys are literal reviewed fragments, never user expressions.
// Keep separate from the target patch. scripts/audit-tablets.ts replays the pinned data.
export const affixIds: Record<string, string> = {
  "ndo": "MapAdditionalModifier",
  "has 1 additional random modifier$": "MapAdditionalModifier",
  "has 1 add.*random": "MapAdditionalModifier",
  "f rare m": "RarePackIncrease1",
  "ze i": "PackSizeIncrease1",
  "rity$": "MonsterRarityIncrease1",
  "ms f": "DroppedItemRarityIncrease1",
  "eness$": "MonsterEffectiveness1",
  "additional azmeri spirit": "AdditionalAzmeriWisp1 MapBossAdditionalSpirit",
  "allo": "RitualAdditionalReroll",
  "l fa": "RitualOmenChance",
  "rri": "RitualDeferCostIncrease",
  "^rer": "RitualRerollCostIncrease",
  "iced": "RitualTributeIncrease",
  "are$": "RitualMagicMonsters",
  "buried": "ExpeditionBuriedStrongboxes",
  "unearthed runic": "ExpeditionUnearthedRares",
  "verisium remnant$": "ExpeditionChanceForVerisiumRemnant",
  "additional runic mod": "Expedition2RunicModPassoverChance",
  "a s": "StoneCircleChance",
  "nco": "DeliriumBossChance",
  "fra": "DeliriumDoodadsIncrease",
  "tac": "DeliriumMonsterSplinterIncrease",
  "^60%.*eb": "BreachHivebloodQuantity",
  "^(5\\d|60)%.*ts f": "BreachWombgiftQuantity",
  "eb": "BreachHivebloodQuantity",
  "ts f": "BreachWombgiftQuantity",
  "^wombgifts": "BreachWombgiftLevelChance",
  "wh": "BreachAdditionalRares",
  "t,": "AbyssEffectivenessPerChasm",
  "four": "Abyss4AdditionalChance",
  "ap t": "AbyssExtraModifiers",
  "n \\d+%": "AbyssMonsterIncrease",
  "o g": "IncursionTokenChance",
};

export function targets(term: string): string[] {
  const body = term.slice(1, -1);
  const fragments = affixIds[body] ? [body] : body.split("|");
  if (!fragments.every(fragment => Object.hasOwn(affixIds, fragment))) return [];
  return fragments.flatMap(fragment => affixIds[fragment].split(" "));
}
