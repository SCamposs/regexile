// English non-unique Tablet affixes. Keys are literal reviewed fragments, never user expressions.
// Keep separate from the target patch. scripts/audit-tablets.ts replays the pinned data.
export const affixIds: Record<string, string> = {
  "additional random modifier$": "MapAdditionalModifier",
  "has 1 additional random modifier$": "MapAdditionalModifier",
  "number of rare monsters$": "RarePackIncrease1",
  "increased magic monsters$": "MagicPackIncrease1",
  "pack size in map$": "PackSizeIncrease1",
  "increased monster rarity$": "MonsterRarityIncrease1",
  "rarity of items found in map$": "DroppedItemRarityIncrease1",
  "increased effectiveness$": "MonsterEffectiveness1",
  "additional azmeri spirit": "AdditionalAzmeriWisp1 MapBossAdditionalSpirit",
  "allow rerolling favours": "RitualAdditionalReroll",
  "^ritual favours.*be omens$": "RitualOmenChance",
  "^deferring favours.*reduced tribute$": "RitualDeferCostIncrease",
  "^rerolling favours.*reduced tribute$": "RitualRerollCostIncrease",
  "sacrificed.*increased tribute$": "RitualTributeIncrease",
  "revived monsters.*to be rare$": "RitualMagicMonsters",
  "buried strongbox": "ExpeditionBuriedStrongboxes",
  "unearthed runic": "ExpeditionUnearthedRares",
  "additional verisium remnant$": "ExpeditionChanceForVerisiumRemnant",
  "additional runic modifier": "Expedition2RunicModPassoverChance",
  "contain a summoning circle": "StoneCircleChance",
  "delirium encounters.*unique bosses": "DeliriumBossChance",
  "fracturing mirrors": "DeliriumDoodadsIncrease",
  "stack size of simulacrum": "DeliriumMonsterSplinterIncrease",
  "^60%.*quantity of hiveblood": "BreachHivebloodQuantity",
  "^(5\\d|60)%.*quantity of wombgifts": "BreachWombgiftQuantity",
  "quantity of hiveblood": "BreachHivebloodQuantity",
  "quantity of wombgifts": "BreachWombgiftQuantity",
  "^wombgifts.*level higher": "BreachWombgiftLevelChance",
  "unstable breaches.*when stabilised": "BreachAdditionalRares",
  "effectiveness for each closed pit": "AbyssEffectivenessPerChasm",
  "four additional abysses": "Abyss4AdditionalChance",
  "have abyssal modifiers": "AbyssExtraModifiers",
  "abysses.*increased monsters$": "AbyssMonsterIncrease",
  "additional crystal from vaal beacons": "IncursionTokenChance",
};

export function targets(term: string): string[] {
  const body = term.slice(1, -1);
  const fragments = Object.hasOwn(affixIds,body) ? [body] : body.split("|");
  if (!fragments.every(fragment => Object.hasOwn(affixIds, fragment))) return [];
  return fragments.flatMap(fragment => affixIds[fragment].split(" "));
}
