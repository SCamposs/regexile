import { numeric } from "@/src/domain/regex/waystone";
import { TABLET_DATA } from "@/src/config/game";
import { targets } from "@/src/content/tablet-evidence";

export type VerificationStatus =
  | "dataset"
  | "historical"
  | "needs-verification"
  | "experimental";

export type EntryVariant =
  | "default"
  | "high-value"
  | "warning"
  | "experimental";

export type RegexPattern = {
  value: string;
  label?: string;
  sourceText?: string;
};

export type VerificationSource = {
  name: string;
  url: string;
  verifiedAt: string;
};

export type RegexEntry = {
  id: string;
  title: string;
  description?: string;
  patterns: RegexPattern[];
  requireAllPatterns?: boolean;
  combinedPattern?: string;
  combinedCopyLabel?: string;
  tags?: string[];
  notes?: string[];
  variant?: EntryVariant;
  verification: VerificationStatus;
  validatedAgainst: string | null;
  historicalPatch?: string;
  clientTested: false;
  category: string;
  sources?: VerificationSource[];
};

export type RegexSection = {
  slug: string;
  path: string;
  title: string;
  navigationLabel: string;
  description: string;
  group: "maps" | "tablets";
  entries: RegexEntry[];
};

type Definition = Omit<RegexEntry, "verification" | "validatedAgainst" | "clientTested">;

function catalogue(entry: Definition): RegexEntry {
  const historical = entry.patterns.some(p => p.value.includes("2 additional random") || p.value === '"2 .*ndo"');
  const reviewed = !historical && entry.patterns.length > 0 && entry.patterns.every(p => targets(p.value).length)
    && (!entry.combinedPattern || entry.combinedPattern === entry.patterns.map(p => p.value).join(" "));
  return {
    ...entry,
    historicalPatch: entry.historicalPatch ?? "0.5.5",
    verification: historical ? "historical" : reviewed ? "dataset" : "needs-verification",
    validatedAgainst: reviewed ? TABLET_DATA.patch : null,
    clientTested: false,
  };
}

function currentTablet(id: string, title: string, category: string, support?: RegexPattern): RegexEntry {
  const first = { value: '"has 1 additional random modifier$"', label: "+1 modifier", sourceText: "Map has 1 additional random Modifier" };
  const patterns = support ? [first, support] : [first];
  return {
    ...catalogue({
      id, title, category, patterns, requireAllPatterns: Boolean(support),
      combinedPattern: support ? patterns.map(p => p.value).join(" ") : undefined,
      description: support ? "Find the additional random modifier and a support roll on the same Tablet." : "Find the single additional random modifier in the current Tablet pool.",
      tags: ["one additional random modifier", "tablet", "+1"],
    }),
    historicalPatch: undefined,
  };
}

export const regexSections: RegexSection[] = [
  {
    slug: "maps",
    path: "/maps",
    title: "Map Regexes",
    navigationLabel: "Maps",
    description: "Compact English-client filters for useful Waystone properties.",
    group: "maps",
    entries: [
      catalogue({
        id: "maps-item-rarity",
        title: "Item Rarity",
        description: "Finds Waystones with increased rarity of items found in the area.",
        patterns: [{ value: numeric("itemRarity", 1), sourceText: "Item Rarity: +25%" }],
        tags: ["item rarity", "yield", "waystone"],
        category: "Maps",
      }),
      catalogue({
        id: "maps-pack-size",
        title: "Pack Size",
        description: "Finds Waystones with pack-size bonuses.",
        patterns: [{ value: numeric("packSize", 1), sourceText: "Pack Size: +25%" }],
        tags: ["pack size", "density", "waystone"],
        category: "Maps",
      }),
      catalogue({
        id: "maps-ritual-pack-size-30",
        title: "Ritual: 30%+ Pack Size",
        description: "Finds Waystones with at least 30% Pack Size. Works with or without corruption. Check explicit modifiers and Tablet slots manually.",
        patterns: [{ value: numeric("packSize", 30), sourceText: "Pack Size: +30%" }],
        tags: ["ritual", "tribute economy", "density", "waystone"],
        category: "Maps",
      }),
      catalogue({
        id: "maps-ritual-density-shortlist",
        title: "Ritual: Pack Size or Monster Rarity",
        description: "Matches either Waystone property. Check the percentage on the item.",
        patterns: [{ value: '"^(pack size|monster rarity):"', sourceText: "Pack Size: +20%" }],
        tags: ["ritual", "density", "waystone", "or"],
        category: "Maps",
      }),
      catalogue({
        id: "maps-ritual-pack-size-monster-rarity-25",
        title: "Ritual: 25%+ Pack Size + Monster Rarity",
        description: "Both properties must reach 25% on the same Waystone.",
        patterns: [
          { value: numeric("packSize", 25), label: "Pack Size 25%+", sourceText: "Pack Size: +25%" },
          { value: numeric("monsterRarity", 25), label: "Monster Rarity 25%+", sourceText: "Monster Rarity: +25%" },
        ],
        requireAllPatterns: true,
        combinedPattern: [numeric("packSize", 25), numeric("monsterRarity", 25)].join(" "),
        combinedCopyLabel: "Copy Waystone regex",
        tags: ["ritual", "pack size", "monster rarity", "25 percent", "waystone"],
        variant: "high-value",
        category: "Maps",
      }),
      catalogue({
        id: "maps-abyss-rares-item-monster-rarity-40",
        title: "Abyss Rares Recommended Waystone",
        description: "Tier 15–16 with at least 40% each of Item Rarity and Monster Rarity.",
        patterns: [
          { value: numeric("tier", 15), label: "Tier 15+", sourceText: "Waystone (Tier 15)" },
          { value: numeric("itemRarity", 40), label: "Item Rarity 40%+", sourceText: "Item Rarity: +40%" },
          { value: numeric("monsterRarity", 40), label: "Monster Rarity 40%+", sourceText: "Monster Rarity: +40%" },
        ],
        requireAllPatterns: true,
        combinedPattern: [numeric("tier", 15), numeric("itemRarity", 40), numeric("monsterRarity", 40)].join(" "),
        combinedCopyLabel: "Copy Waystone regex",
        tags: ["abyss rares", "tier 15", "six modifiers", "item rarity", "monster rarity", "40 percent", "waystone"],
        notes: ["Check the modifier count and revives separately."],
        variant: "high-value",
        category: "Maps",
      }),
      catalogue({
        id: "maps-effectiveness",
        title: "Monster Effectiveness",
        description: "Finds Waystones with increased monster effectiveness.",
        patterns: [{ value: '"^Monster Effectiveness: \\+?[1-9]\\d*%$"', sourceText: "Monster Effectiveness: +13%" }],
        tags: ["effectiveness", "monsters", "waystone"],
        category: "Maps",
      }),
      catalogue({
        id: "maps-monster-rarity",
        title: "Monster Rarity",
        description: "Finds Waystones with increased monster rarity.",
        patterns: [{ value: numeric("monsterRarity", 1), sourceText: "Monster Rarity: +25%" }],
        tags: ["monster rarity", "waystone"],
        category: "Maps",
      }),
    ],
  },
  {
    slug: "general",
    path: "/tablets/general",
    title: "General Tablet Regexes",
    navigationLabel: "General / Profitable",
    description: "General tablet modifiers with broad value or pairing potential.",
    group: "tablets",
    entries: [
      catalogue({
        id: "general-random-modifier",
        title: "Additional Random Modifier",
        description: "Search for the extra random modifier line. Use the exact +1 filter for current preparation.",
        patterns: [{ value: '"additional random modifier$"', sourceText: "Map has 1 additional random Modifier" }],
        tags: ["random modifier", "effectiveness", "general"],
        notes: ["Can become valuable when paired with Effectiveness."],
        variant: "high-value",
        category: "General Tablet",
      }),
      currentTablet("general-one-random-modifier", "One Additional Random Modifier", "General Tablet"),
      catalogue({
        id: "general-two-random-modifiers",
        title: "Two Additional Random Modifiers",
        description: "Matches only the top roll that adds two random modifiers to the map.",
        patterns: [{ value: '"2 additional random"', sourceText: "Map has 2 additional random Modifiers" }],
        tags: ["random modifiers", "two modifiers", "2 modifiers", "general", "abyss rares"],
        notes: ["Use this instead of the broader Additional Random Modifier filter when every Tablet must have the +2 roll."],
        variant: "high-value",
        category: "General Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "fractured-orb-good-support-mods",
        title: "Fractured Orb: Good Support Mods",
        description: "Matches any recommended support modifier for Ritual Tablets used by the Fractured Orb farm.",
        patterns: [{ value: '"pack size in map$|increased monster rarity$|increased effectiveness$"', sourceText: "5% increased Pack Size in Map" }],
        tags: ["fractured orb", "ritual", "pack size", "monster rarity", "monster effectiveness", "support modifiers"],
        notes: ["This is an OR search for sorting support rolls. Check the random modifier separately."],
        category: "Ritual Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-27" }],
      }),
      currentTablet("fractured-orb-strong-ritual-tablet-current", "Fractured Orb: Ritual Tablet + Support", "Ritual Tablet",
        { value: '"pack size in map$|increased monster rarity$|increased effectiveness$"', label: "Support", sourceText: "5% increased Pack Size in Map" }),
      catalogue({
        id: "fractured-orb-strong-ritual-tablet",
        title: "Fractured Orb: Strong Ritual Tablet",
        description: "Requires the +2 random-modifier roll and at least one recommended support modifier on the same Ritual Tablet.",
        patterns: [
          { value: '"2 .*ndo"', label: "+2 Modifiers", sourceText: "Map has 2 additional random Modifiers" },
          { value: '"ze i|rity$|eness$"', label: "Support modifier", sourceText: "Pack Size OR Monster Rarity OR Monster Effectiveness" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"2 .*ndo" "ze i|rity$|eness$"',
        combinedCopyLabel: "Copy strong Tablet regex",
        tags: ["fractured orb", "ritual", "two random modifiers", "strong tablet", "pack size", "monster rarity", "effectiveness"],
        notes: ["Convenience filter for one strong Tablet only. It does not validate all three Tablets required by the farm."],
        variant: "high-value",
        category: "Ritual Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-27" }],
      }),
      catalogue({
        id: "general-rare-monsters",
        title: "Increased Rare Monsters",
        description: "Finds Tablets that increase the number of Rare Monsters in the map.",
        patterns: [{ value: '"number of rare monsters$"', sourceText: "Map has 25% increased number of Rare Monsters" }],
        tags: ["rare monsters", "density", "general", "abyss"],
        variant: "high-value",
        category: "General Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "general-tablet-pack-size",
        title: "Pack Size in Map",
        description: "Finds the general Tablet modifier that increases Pack Size in the map.",
        patterns: [{ value: '"pack size in map$"', sourceText: "5% increased Pack Size in Map" }],
        tags: ["pack size", "density", "general", "abyss"],
        category: "General Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "general-tablet-monster-rarity",
        title: "Monster Rarity",
        description: "Finds the general Tablet modifier that increases Monster Rarity.",
        patterns: [{ value: '"increased monster rarity$"', sourceText: "Map has 15% increased Monster Rarity" }],
        tags: ["monster rarity", "general", "abyss"],
        category: "General Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "general-tablet-item-rarity",
        title: "Item Rarity",
        description: "Finds the general Tablet modifier that increases the rarity of items found in the map.",
        patterns: [{ value: '"rarity of items found in map$"', sourceText: "8% increased Rarity of Items found in Map" }],
        tags: ["item rarity", "general", "abyss"],
        category: "General Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "general-tablet-effectiveness",
        title: "Monster Effectiveness",
        description: "Finds the general Tablet modifier that increases monster Effectiveness.",
        patterns: [{ value: '"increased effectiveness$"', sourceText: "Monsters have 10% increased Effectiveness" }],
        tags: ["monster effectiveness", "general", "abyss"],
        category: "General Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "general-additional-azmeri",
        title: "Additional Azmeri Spirits",
        description: "Finds an additional Azmeri Spirit, including the 1–2 roll on Map Boss Tablets.",
        patterns: [{ value: '"additional azmeri spirit"', sourceText: "Map contains 1 additional Azmeri Spirit" }],
        tags: ["azmeri", "strongbox", "general"],
        notes: ["Can become valuable when paired with Strongbox-related modifiers."],
        category: "General Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
    ],
  },
  {
    slug: "irradiated",
    path: "/tablets/irradiated",
    title: "Irradiated Tablet Regexes",
    navigationLabel: "Irradiated",
    description: "Two-condition searches for high-impact Irradiated Tablet combinations.",
    group: "tablets",
    entries: [
      catalogue({
        id: "irradiated-effectiveness-rare-quantity",
        title: "Effectiveness + Rare Monster Quantity",
        description: "Requires both general Effectiveness and increased Rare Monster quantity.",
        patterns: [
          { value: '"increased effectiveness$"', label: "Effectiveness", sourceText: "Monsters have 10% increased Effectiveness" },
          { value: '"number of rare monsters$"', label: "Rare Monsters", sourceText: "Map has 25% increased number of Rare Monsters" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"increased effectiveness$" "number of rare monsters$"',
        tags: ["effectiveness", "rare monsters", "irradiated"],
        variant: "high-value",
        category: "Irradiated Tablet",
      }),
      catalogue({
        id: "irradiated-effectiveness-item-rarity",
        title: "Effectiveness + Item Rarity",
        description: "Requires Effectiveness and increased rarity of items found in the map.",
        patterns: [
          { value: '"increased effectiveness$"', label: "Effectiveness", sourceText: "Monsters have 10% increased Effectiveness" },
          { value: '"rarity of items found in map$"', label: "Item Rarity", sourceText: "8% increased Rarity of Items found in Map" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"increased effectiveness$" "rarity of items found in map$"',
        tags: ["effectiveness", "item rarity", "irradiated"],
        variant: "high-value",
        category: "Irradiated Tablet",
      }),
      catalogue({
        id: "irradiated-effectiveness-monster-rarity",
        title: "Effectiveness + Monster Rarity",
        description: "Requires Effectiveness and increased Monster Rarity.",
        patterns: [
          { value: '"increased effectiveness$"', label: "Effectiveness", sourceText: "Monsters have 10% increased Effectiveness" },
          { value: '"increased monster rarity$"', label: "Monster Rarity", sourceText: "Map has 15% increased Monster Rarity" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"increased effectiveness$" "increased monster rarity$"',
        tags: ["effectiveness", "monster rarity", "irradiated"],
        variant: "high-value",
        category: "Irradiated Tablet",
      }),
    ],
  },
  {
    slug: "ritual",
    path: "/tablets/ritual",
    title: "Ritual Tablet Regexes",
    navigationLabel: "Ritual",
    description: "Ready-to-copy searches for valuable Ritual Tablet modifiers.",
    group: "tablets",
    entries: [
      catalogue({
        id: "ritual-reroll-favours",
        title: "Reroll Favours",
        description: "Finds tablets that allow additional Ritual Favour rerolls.",
        patterns: [{ value: '"allow rerolling favours"', sourceText: "Ritual Altars in Map allow rerolling Favours 1 additional times" }],
        tags: ["reroll", "favours", "ritual"],
        notes: ["A cheap tablet with one useful Ritual modifier can be Chaos-crafted to attempt a second useful roll. The result is not guaranteed."],
        variant: "high-value",
        category: "Ritual Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "ritual-omen-chance",
        title: "Omen Chance",
        description: "Finds increased chance for Ritual Favours to be Omens.",
        patterns: [{ value: '"^ritual favours.*be omens$"', sourceText: "Ritual Favours in Map have 35% increased chance to be Omens" }],
        tags: ["omen", "favours", "ritual"],
        variant: "high-value",
        category: "Ritual Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "ritual-reduced-defer-cost",
        title: "Reduced Defer Cost",
        description: "Finds reduced Tribute cost when deferring Ritual Favours.",
        patterns: [{ value: '"^deferring favours.*reduced tribute$"', sourceText: "Deferring Favours at Ritual Altars in Map costs 20% reduced Tribute" }],
        tags: ["defer", "tribute", "ritual"],
        variant: "high-value",
        category: "Ritual Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "ritual-reduced-reroll-cost",
        title: "Reduced Reroll Cost",
        description: "Finds reduced Tribute cost when rerolling Ritual Favours.",
        patterns: [{ value: '"^rerolling favours.*reduced tribute$"', sourceText: "Rerolling Favours at Ritual Altars in Map costs 20% reduced Tribute" }],
        tags: ["reroll", "tribute", "ritual"],
        variant: "high-value",
        category: "Ritual Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "ritual-rerolls-deferral",
        title: "Rerolls + Reduced Deferral Cost",
        description: "Requires additional Favour rerolls and reduced Deferral Cost on the same Ritual Tablet.",
        patterns: [
          { value: '"allow rerolling favours"', label: "Additional rerolls", sourceText: "Ritual Altars in Map allow rerolling Favours 1 additional times" },
          { value: '"^deferring favours.*reduced tribute$"', label: "Reduced Deferral Cost", sourceText: "Deferring Favours at Ritual Altars in Map costs 20% reduced Tribute" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"allow rerolling favours" "^deferring favours.*reduced tribute$"',
        combinedCopyLabel: "Copy Tablet role regex",
        tags: ["ritual", "rerolls", "deferral", "tablet role"],
        variant: "high-value",
        category: "Ritual Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-28" }],
      }),
      catalogue({
        id: "ritual-omen-deferral",
        title: "Omen Chance + Reduced Deferral Cost",
        description: "Requires Omen Chance and reduced Deferral Cost on the same Ritual Tablet.",
        patterns: [
          { value: '"^ritual favours.*be omens$"', label: "Omen Chance", sourceText: "Ritual Favours in Map have 35% increased chance to be Omens" },
          { value: '"^deferring favours.*reduced tribute$"', label: "Reduced Deferral Cost", sourceText: "Deferring Favours at Ritual Altars in Map costs 20% reduced Tribute" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"^ritual favours.*be omens$" "^deferring favours.*reduced tribute$"',
        combinedCopyLabel: "Copy Tablet role regex",
        tags: ["ritual", "omens", "deferral", "tablet role"],
        variant: "high-value",
        category: "Ritual Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-28" }],
      }),
      catalogue({
        id: "ritual-tribute-deferral",
        title: "Reduced Reroll Cost + Reduced Deferral Cost",
        description: "Requires both Tribute Engine suffixes on the same Ritual Tablet.",
        patterns: [
          { value: '"rerolling favours.*reduced tribute"', label: "Reduced Reroll Cost", sourceText: "Rerolling Favours at Ritual Altars in Map costs 20% reduced Tribute" },
          { value: '"deferring favours"', label: "Reduced Deferral Cost", sourceText: "Deferring Favours at Ritual Altars in Map costs 20% reduced Tribute" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"rerolling favours.*reduced tribute" "deferring favours"',
        combinedCopyLabel: "Copy Tablet role regex",
        tags: ["ritual", "tribute economy", "reroll cost", "deferral"],
        category: "Ritual Tablet",
      }),
      catalogue({
        id: "ritual-omen-reroll-cost",
        title: "Omen Chance + Reduced Reroll Cost",
        description: "Requires both suffixes on the same Tablet. A City option after confirming deferral is covered by the other Tablets.",
        patterns: [
          { value: '"^ritual favours.*be omens$"', label: "Omen Chance", sourceText: "Ritual Favours in Map have 35% increased chance to be Omens" },
          { value: '"^rerolling favours.*reduced tribute$"', label: "Reduced Reroll Cost", sourceText: "Rerolling Favours at Ritual Altars in Map costs 20% reduced Tribute" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"^ritual favours.*be omens$" "^rerolling favours.*reduced tribute$"',
        category: "Ritual Tablet",
      }),
      ...[
        ["pack-size", "Pack Size", '"pack size in map$"', "5% increased Pack Size in Map"],
        ["monster-rarity", "Monster Rarity", '"increased monster rarity$"', "Map has 15% increased Monster Rarity"],
        ["rare-monsters", "Rare Monsters", '"number of rare monsters$"', "Map has 25% increased number of Rare Monsters"],
        ["magic-monsters", "Magic Monsters", '"increased magic monsters$"', "Map has 30% increased Magic Monsters"],
      ].map(([id, title, value, sourceText]) => catalogue({
        id: "ritual-tablet-" + id, title: "Tablet " + title, patterns: [{ value, sourceText }], category: "Ritual Tablet",
      })),
      catalogue({
        id: "ritual-reroll-economy",
        title: "Additional Rerolls + Reduced Reroll Cost",
        description: "Requires additional Favour rerolls and reduced reroll cost on the same Ritual Tablet.",
        patterns: [
          { value: '"allow rerolling favours"', label: "Additional rerolls", sourceText: "Ritual Altars in Map allow rerolling Favours 1 additional times" },
          { value: '"^rerolling favours.*reduced tribute$"', label: "Reduced reroll cost", sourceText: "Rerolling Favours at Ritual Altars in Map costs 20% reduced Tribute" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"allow rerolling favours" "^rerolling favours.*reduced tribute$"',
        combinedCopyLabel: "Copy Tablet role regex",
        tags: ["ritual", "rerolls", "reroll cost", "tablet role"],
        variant: "high-value",
        category: "Ritual Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-28" }],
      }),
      catalogue({
        id: "ritual-increased-tribute",
        title: "Increased Tribute",
        description: "Finds increased Tribute from monsters sacrificed at Ritual Altars.",
        patterns: [{ value: '"sacrificed.*increased tribute$"', sourceText: "Monsters Sacrificed at Ritual Altars in Map grant 18% increased Tribute" }],
        tags: ["tribute", "monsters", "ritual"],
        category: "Ritual Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "ritual-rare-monsters",
        title: "Rare Ritual Monsters",
        description: "Finds increased chance for revived Ritual monsters to be Rare.",
        patterns: [{ value: '"revived monsters.*to be rare$"', sourceText: "Revived Monsters from Ritual Altars in Map have 25% increased chance to be Rare" }],
        tags: ["rare monsters", "tribute", "ritual"],
        category: "Ritual Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
    ],
  },
  {
    slug: "expedition",
    path: "/tablets/expedition",
    title: "Expedition Tablet Regexes",
    navigationLabel: "Expedition",
    description: "Find Strongboxes, Remnants and Rare Expedition Monsters.",
    group: "tablets",
    entries: [
      catalogue({
        id: "expedition-chests",
        title: "Buried Strongboxes",
        description: "Finds Expeditions containing buried Strongboxes.",
        patterns: [{ value: '"buried strongbox"', sourceText: "Expeditions contain 1 buried Strongboxes in Map" }],
        tags: ["chests", "strongboxes", "rare monsters", "expedition"],
        notes: ["Can become more valuable together with Rare Monsters."],
        category: "Expedition Tablet",
        sources: [{ name: "PoE2DB Tablet modifiers", url: "https://poe2db.tw/us/Tablet", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "expedition-rare-runic-monsters",
        title: "Rare Runic Monsters",
        description: "Finds Tablets that make the first unearthed Runic Monsters Rare.",
        patterns: [{ value: '"unearthed runic"', sourceText: "The first 1 unearthed Runic Monsters will be Rare Monsters in Map" }],
        tags: ["rare monsters", "expedition"],
        category: "Expedition Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "expedition-superior-remnants",
        title: "Additional Verisium Remnant",
        description: "Finds Expeditions with a chance to contain an additional Verisium Remnant.",
        patterns: [{ value: '"additional verisium remnant$"', sourceText: "Expeditions have +30% Surpassing chance to contain an additional Verisium Remnant" }],
        tags: ["verisium remnants", "expedition"],
        notes: ["Can become highly valuable together with additional Runic modifier rolls."],
        category: "Expedition Tablet",
        sources: [{ name: "PoE2DB Tablet modifiers", url: "https://poe2db.tw/us/Tablet", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "expedition-runic-modifier",
        title: "Additional Runic Modifier",
        description: "Matches the current Verisium Remnant modifier that can add a Runic Modifier.",
        patterns: [{ value: '"additional runic modifier"', sourceText: "Verisium Remnants have +25% chance to add an additional Runic Modifier in Map" }],
        tags: ["runic modifier", "verisium remnants", "expedition"],
        notes: ["Can become extremely valuable with the relevant Remnant modifier."],
        variant: "high-value",
        category: "Expedition Tablet",
      }),
    ],
  },
  {
    slug: "delirium",
    path: "/tablets/delirium",
    title: "Delirium Tablet Regexes",
    navigationLabel: "Delirium",
    description: "Delirium searches for paired modifiers and focused tablet crafting.",
    group: "tablets",
    entries: [
      catalogue({
        id: "delirium-additional-circle",
        title: "Summoning Circle + Unique Bosses",
        description: "Requires both increased Summoning Circle chance and increased chance for Delirium Unique Bosses.",
        patterns: [
          { value: '"contain a summoning circle"', label: "Summoning Circle", sourceText: "Map has 70% increased chance to contain a Summoning Circle" },
          { value: '"delirium encounters.*unique bosses"', label: "Unique Bosses", sourceText: "Delirium Encounters in Map are 15% more likely to spawn Unique Bosses" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"contain a summoning circle" "delirium encounters.*unique bosses"',
        tags: ["summoning circle", "unique bosses", "delirium"],
        variant: "high-value",
        category: "Delirium Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "delirium-effectiveness-rare-monsters",
        title: "Effectiveness + Rare Monsters",
        description: "Requires both increased Effectiveness and increased Rare Monster quantity.",
        patterns: [
          { value: '"increased effectiveness$"', label: "Effectiveness", sourceText: "Monsters have 10% increased Effectiveness" },
          { value: '"number of rare monsters$"', label: "Rare Monsters", sourceText: "Map has 25% increased number of Rare Monsters" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"increased effectiveness$" "number of rare monsters$"',
        tags: ["effectiveness", "rare monsters", "delirium"],
        variant: "high-value",
        category: "Delirium Tablet",
      }),
      catalogue({
        id: "delirium-mirrors-stack-size",
        title: "Fracturing Mirrors + Stack Size",
        description: "Requires increased Fracturing Mirrors and increased Simulacrum Splinter stack size.",
        patterns: [
          { value: '"fracturing mirrors"', label: "Fracturing Mirrors", sourceText: "Delirium Fog in Map spawns 15% increased Fracturing Mirrors" },
          { value: '"stack size of simulacrum"', label: "Stack Size", sourceText: "15% increased Stack size of Simulacrum Splinters found in Map" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"fracturing mirrors" "stack size of simulacrum"',
        tags: ["fracturing mirrors", "simulacrum splinters", "stack size", "delirium"],
        notes: ["Both rolls are suffixes. Check a rare Tablet for this pair."],
        variant: "high-value",
        category: "Delirium Tablet",
      }),
    ],
  },
  {
    slug: "breach",
    path: "/tablets/breach",
    title: "Breach Tablet Regexes",
    navigationLabel: "Breach",
    description: "Find Hiveblood and Wombgift rolls on Breach Tablets.",
    group: "tablets",
    entries: [
      catalogue({
        id: "breach-hiveblood-60",
        title: "Hiveblood 60%+",
        description: "Matches the maximum 60% Hiveblood quantity roll for players who want a strict single-mod search.",
        patterns: [{ value: '"^60%.*quantity of hiveblood"', sourceText: "60% increased Quantity of Hiveblood found in Map" }],
        tags: ["hiveblood", "60", "maximum", "breach"],
        notes: ["The current modifier range is 30–60%, so a 60% minimum selects the maximum integer roll."],
        variant: "high-value",
        category: "Breach Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "breach-wombgifts-50",
        title: "Wombgifts 50%+",
        description: "Matches Wombgift quantity rolls from 50% through the current 60% maximum.",
        patterns: [{ value: '"^(5\\d|60)%.*quantity of wombgifts"', sourceText: "50% increased Quantity of Wombgifts found in Map" }],
        tags: ["wombgifts", "50", "minimum", "breach", "catalyst farm"],
        variant: "high-value",
        category: "Breach Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "breach-hiveblood-wombgifts",
        title: "Hiveblood + Wombgift",
        description: "Matches Tablets containing both quantity modifiers, regardless of their numeric rolls.",
        patterns: [
          { value: '"quantity of hiveblood"', label: "Hiveblood", sourceText: "30% increased Quantity of Hiveblood found in Map" },
          { value: '"quantity of wombgifts"', label: "Wombgifts", sourceText: "30% increased Quantity of Wombgifts found in Map" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"quantity of hiveblood" "quantity of wombgifts"',
        combinedCopyLabel: "Copy Hiveblood + Wombgift",
        tags: ["hiveblood", "wombgifts", "breach", "catalyst farm", "any roll"],
        notes: ["Any positive roll qualifies for the transit farm. Higher is better, but do not overpay for high rolls."],
        variant: "high-value",
        category: "Breach Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "breach-hiveblood",
        title: "Hiveblood Found",
        description: "Single-mod search suitable for Magic tablet crafting.",
        patterns: [{ value: '"quantity of hiveblood"', sourceText: "30% increased Quantity of Hiveblood found in Map" }],
        tags: ["hiveblood", "breach", "magic tablet"],
        category: "Breach Tablet",
      }),
      catalogue({
        id: "breach-wombgifts",
        title: "Wombgifts Found",
        description: "Single-mod search suitable for Magic tablet crafting.",
        patterns: [{ value: '"quantity of wombgifts"', sourceText: "30% increased Quantity of Wombgifts found in Map" }],
        tags: ["wombgifts", "breach", "magic tablet"],
        category: "Breach Tablet",
      }),
      catalogue({
        id: "breach-hiveblood-higher-wombgifts",
        title: "Hiveblood + Higher-Level Wombgifts",
        description: "Requires Hiveblood quantity and the chance for Wombgifts to drop one level higher.",
        patterns: [
          { value: '"quantity of hiveblood"', label: "Hiveblood", sourceText: "30% increased Quantity of Hiveblood found in Map" },
          { value: '"^wombgifts.*level higher"', label: "Wombgift Level", sourceText: "Wombgifts have 10% chance to drop one Level higher in Map" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"quantity of hiveblood" "^wombgifts.*level higher"',
        tags: ["hiveblood", "wombgifts", "item level", "breach"],
        notes: ["High rolls can be costly. Compare the tablet against your own strategy before crafting."],
        variant: "high-value",
        category: "Breach Tablet",
      }),
      catalogue({
        id: "breach-unstable-rares",
        title: "Unstable Breaches: Additional Rare Monsters",
        description: "Finds Tablets that add 1–2 Rare Monsters when an Unstable Breach is stabilised.",
        patterns: [{ value: '"unstable breaches.*when stabilised"', sourceText: "Unstable Breaches in Map spawn 1 additional Rare Monsters when Stabilised" }],
        sources: [{ name: "PoE2 0.5.5 patch notes", url: "https://poe2db.tw/us/Version_0.5.5", verifiedAt: "2026-11-28" }],
        tags: ["unstable breach", "rare monsters", "effectiveness", "hiveblood"],
        notes: ["The same English line occurs on a unique Tablet. Check the base and rarity before planning a pairing."],
        category: "Breach Tablet",
      }),
    ],
  },
  {
    slug: "abyss",
    path: "/tablets/abyss",
    title: "Abyss Tablet Regexes",
    navigationLabel: "Abyss",
    description: "Search for Abyss Tablet modifiers and review historical pairings.",
    group: "tablets",
    entries: [
      catalogue({
        id: "abyss-closed-pit-effectiveness",
        title: "Effectiveness per Closed Pit",
        description: "Finds the scaling Abyssal Monster Effectiveness modifier used in multi-Abyss setups.",
        patterns: [{ value: '"effectiveness for each closed pit"', sourceText: "Abyssal Monsters have 8% increased Effectiveness for each closed Pit, up to 100%" }],
        tags: ["abyss", "closed pit", "effectiveness", "abyss rares"],
        variant: "high-value",
        category: "Abyss Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "abyss-four-additional",
        title: "Four Additional Abysses",
        description: "Finds the chance for a map to contain four additional Abysses.",
        patterns: [{ value: '"four additional abysses"', sourceText: "Map has 20% chance to contain four additional Abysses" }],
        tags: ["abyss", "four additional", "additional abysses", "abyss rares"],
        variant: "high-value",
        category: "Abyss Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "abyss-abyssal-modifiers",
        title: "Abyssal Monster Modifiers",
        description: "Finds increased chance for Abyssal monsters to have Abyssal Modifiers.",
        patterns: [{ value: '"have abyssal modifiers"', sourceText: "20% increased chance for Abyssal monsters in Map to have Abyssal Modifiers" }],
        tags: ["abyss", "abyssal modifiers", "abyssal monsters", "abyss rares"],
        variant: "high-value",
        category: "Abyss Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "abyss-increased-monsters",
        title: "Abysses Spawn Increased Monsters",
        description: "Finds increased monster spawns from Abysses in the map.",
        patterns: [{ value: '"abysses.*increased monsters$"', sourceText: "Abysses in Map spawn 20% increased Monsters" }],
        tags: ["abyss", "monsters", "spawn", "density"],
        category: "Abyss Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "abyss-rares-key-mods",
        title: "Abyss Rares Key Modifiers",
        description: "Matches any of the three Abyss-specific modifiers in the farm recipe.",
        patterns: [{ value: '"effectiveness for each closed pit|four additional abysses|have abyssal modifiers"', sourceText: "Abyssal Monsters have 8% increased Effectiveness for each closed Pit, up to 100%" }],
        tags: ["abyss", "abyss rares", "required", "four additional", "closed pit", "abyssal modifiers"],
        notes: ["This is an OR search for sorting Tablets. It does not verify that the full setup has every required modifier."],
        variant: "high-value",
        category: "Abyss Tablet",
        sources: [{ name: "PoE2DB Tablet modifiers", url: "https://poe2db.tw/Tablet", verifiedAt: "2026-09-26" }],
      }),
      catalogue({
        id: "abyss-rares-good-optional",
        title: "Abyss Rares Good Optional Modifiers",
        description: "Matches Pack Size, either Rarity modifier, Monster Effectiveness or increased monsters spawned by Abysses.",
        patterns: [{ value: '"pack size in map$|increased monster rarity$|rarity of items found in map$|increased effectiveness$|abysses.*increased monsters$"', sourceText: "5% increased Pack Size in Map" }],
        tags: ["abyss", "abyss rares", "optional", "pack size", "rarity", "effectiveness", "monster spawns"],
        notes: ["Monster Effectiveness is useful here, but lower priority because this strategy already stacks substantial Effectiveness."],
        category: "Abyss Tablet",
        sources: [{ name: "PoE2DB Tablet modifiers", url: "https://poe2db.tw/Tablet", verifiedAt: "2026-09-26" }],
      }),
      currentTablet("abyss-rares-strong-tablet-current", "Abyss Rares: Tablet + Support", "Abyss Tablet",
        { value: '"number of rare monsters$|pack size in map$|increased monster rarity$|rarity of items found in map$|increased effectiveness$|abysses.*increased monsters$"', label: "Support", sourceText: "Map has 25% increased number of Rare Monsters" }),
      catalogue({
        id: "abyss-rares-strong-tablet",
        title: "Abyss Rares Strong Tablet",
        description: "Requires the +2 random-modifier roll and at least one useful density, rarity or Effectiveness modifier on the same Tablet.",
        patterns: [
          { value: '"2 .*ndo"', label: "+2 Modifiers", sourceText: "Map has 2 additional random Modifiers" },
          { value: '"f rare m|ze i|rity$|ms f|eness$|n \\d+%"', label: "Useful modifier", sourceText: "Rare Monsters, Pack Size, Monster/Item Rarity, Effectiveness or increased Abyss monster spawns" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"2 .*ndo" "f rare m|ze i|rity$|ms f|eness$|n \\d+%"',
        tags: ["abyss", "abyss rares", "two random modifiers", "strong tablet", "density", "rarity"],
        notes: ["Convenience filter for one strong Tablet only. It does not validate the complete four-Tablet setup."],
        variant: "high-value",
        category: "Abyss Tablet",
        sources: [{ name: "PoE2DB Tablet modifiers", url: "https://poe2db.tw/Tablet", verifiedAt: "2026-09-26" }],
      }),
      catalogue({
        id: "abyss-four-additional-two-random",
        title: "Four Abysses + Two Random Modifiers",
        description: "Premium pairing for Tablets with four additional Abysses and the top +2 random-modifier roll.",
        patterns: [
          { value: '"four"', label: "Four Abysses", sourceText: "Map has a chance to contain four additional Abysses" },
          { value: '"2 additional random"', label: "+2 Modifiers", sourceText: "Map has 2 additional random Modifiers" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"four" "2 additional random"',
        tags: ["abyss", "four additional", "two random modifiers", "abyss rares", "premium"],
        variant: "high-value",
        category: "Abyss Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "abyss-closed-pit-two-random",
        title: "Closed-Pit Effectiveness + Two Random Modifiers",
        description: "Premium pairing for the closed-Pit Effectiveness modifier and the top +2 random-modifier roll.",
        patterns: [
          { value: '"t,"', label: "Closed-Pit Effectiveness", sourceText: "Abyssal Monsters have increased Effectiveness for each closed Pit, up to 100%" },
          { value: '"2 additional random"', label: "+2 Modifiers", sourceText: "Map has 2 additional random Modifiers" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"t," "2 additional random"',
        tags: ["abyss", "closed pit", "effectiveness", "two random modifiers", "abyss rares", "premium"],
        variant: "high-value",
        category: "Abyss Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
      catalogue({
        id: "abyss-abyssal-modifiers-two-random",
        title: "Abyssal Modifiers + Two Random Modifiers",
        description: "Premium pairing for Abyssal Modifiers and the top +2 random-modifier roll.",
        patterns: [
          { value: '"ap t"', label: "Abyssal Modifiers", sourceText: "Increased chance for Abyssal monsters in Map to have Abyssal Modifiers" },
          { value: '"2 additional random"', label: "+2 Modifiers", sourceText: "Map has 2 additional random Modifiers" },
        ],
        requireAllPatterns: true,
        combinedPattern: '"ap t" "2 additional random"',
        tags: ["abyss", "abyssal modifiers", "two random modifiers", "abyss rares", "premium"],
        variant: "high-value",
        category: "Abyss Tablet",
        sources: [{ name: "poe2.re tablet dataset", url: "https://github.com/veiset/poe.re/blob/5b21d111932406929d9d671028b134d50973ef9d/poe2/generated/tablet/Generated.Tablet.ENGLISH.json", verifiedAt: "2026-09-24" }],
      }),
    ],
  },
  {
    slug: "temple",
    path: "/tablets/temple",
    title: "Temple Tablet Regexes",
    navigationLabel: "Temple",
    description: "Focused searches for Temple and Vaal Beacon tablet modifiers.",
    group: "tablets",
    entries: [
      catalogue({
        id: "temple-additional-crystal",
        title: "Additional Crystal",
        description: "Finds the chance to gain an additional Crystal from Vaal Beacons.",
        patterns: [{ value: '"additional crystal from vaal beacons"', sourceText: "5% chance to gain an additional Crystal from Vaal Beacons in Map" }],
        tags: ["crystal", "vaal beacons", "temple"],
        variant: "high-value",
        category: "Temple Tablet",
      }),
    ],
  },
];

export const getRegexSection = (slug: string) =>
  regexSections.find((section) => section.slug === slug);

const byId = new Map(regexSections.flatMap(section => section.entries).map(entry => [entry.id, entry]));
export const getRegexEntry = (id: string) => byId.get(id);

export const getSectionCount = (section: RegexSection) => section.entries.length;

export const tabletSections = regexSections.filter((section) => section.group === "tablets");
