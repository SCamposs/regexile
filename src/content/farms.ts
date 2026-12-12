import { gameAssets, mechanicIcons, type GameAsset } from "@/src/content/game-assets";

export type { GameAsset } from "@/src/content/game-assets";

export type FarmStep = {
  id: string;
  label: string;
};

export type FarmSource = {
  name: string;
  url: string;
  verifiedAt: string;
};

export type FarmType = "city" | "transit" | "map-spam" | "mechanic" | "boss";

export type FarmRegexGroup = {
  label: string;
  entryIds: string[];
};

export type FarmChecklistItem = {
  id: string;
  label: string;
  detail?: string;
  asset?: GameAsset;
};

export type FarmMasterNode = {
  id: string;
  name: string;
  summary: string;
  asset: GameAsset;
};

export type FarmSection =
  | {
      type: "master";
      title: string;
      description?: string;
      name: string;
      portrait: GameAsset;
      required: FarmMasterNode[];
      optional?: FarmMasterNode[];
    }
  | {
      type: "summary";
      title: string;
      description?: string;
      items: { label: string; value: string; tone?: "default" | "value" | "warning" }[];
    }
  | {
      type: "checklists";
      title: string;
      description?: string;
      columns: { title: string; tone: "required" | "recommended"; items: FarmChecklistItem[] }[];
    }
  | {
      type: "callout";
      title: string;
      paragraphs: string[];
      sequence?: string[];
    }
  | {
      type: "tablets";
      title: string;
      description: string;
      status?: string;
      asset?: GameAsset;
      requirements: {
        id: string;
        count: string;
        label: string;
        range: string;
        recommendation: string;
        purpose: string;
      }[];
      note?: string;
      extras?: { title: string; items: string[] };
    }
  | {
      type: "ranked";
      title: string;
      description: string;
      asset?: GameAsset;
      items: { rank: number; label: string; reason: string; asset?: GameAsset }[];
      extras?: { title: string; items: string[]; note?: string };
    }
  | {
      type: "cards";
      title: string;
      description?: string;
      items: { label: string; detail: string; tone?: "value" | "warning" | "neutral" }[];
    }
  | {
      type: "tree";
      title: string;
      description: string;
      treeId: string;
      warning: string;
      asset?: GameAsset;
      nodes: { id: string; name: string; priority: "required" | "recommended"; note: string }[];
    }
  | {
      type: "regex";
      title: string;
      description: string;
      groups: FarmRegexGroup[];
    }
  | {
      type: "rewards";
      title: string;
      description: string;
      items: string[];
      note?: string;
      asset?: GameAsset;
    }
  | {
      type: "tags";
      title: string;
      description?: string;
      items: string[];
    }
  | {
      type: "links";
      title: string;
      description?: string;
      links: { label: string; url: string; note?: string; external?: boolean }[];
    }
  | {
      type: "notes";
      title: string;
      items: string[];
    };

export type FarmGuide = {
  id: string;
  slug: string;
  path: string;
  navigationLabel: string;
  title: string;
  mechanic: string;
  gameVersion: string;
  description: string;
  difficulty?: string;
  investment?: string;
  farmTypes: FarmType[];
  artwork: GameAsset;
  heroArtwork?: GameAsset;
  flow: FarmStep[];
  sections: FarmSection[];
  sources: FarmSource[];
};

// These dates and revisions record this editorial pass. Changing the catalog
// target must never move a recipe or a source forward.
export const farmReview = {
  game: "PoE2",
  language: "en",
  patch: "1.0.0",
  hotfix: 3,
  dataset: "RePoE 1.0.0.2.4",
  date: "2026-12-12",
  inGame: "pending",
  profitability: "untested",
} as const;

const evidence = (name: string, url: string): FarmSource => ({ name, url, verifiedAt: farmReview.date });
const exportRoot = "https://github.com/repoe-fork/poe2/blob/9f756c1867074254dee86eeb2b1c000653d588ba/data";
const atlas = evidence("RePoE 1.0.0.2.4 · Atlas nodes and connections", exportRoot + "/passive_skill_trees/Atlas.json");
const masters = evidence("PoE2DB · master choices by tier", "https://poe2db.tw/us/Masters_of_the_Atlas");
const commonSources = [
  evidence("GGG · 1.0.0 Atlas rework and item changes", "https://pathofexile2.com/community/post/683"),
  evidence("GGG · hotfixes through 1.0.0 Hotfix 3", "https://pathofexile2.com/community/patch-notes"),
  evidence("RePoE 1.0.0.2.4 · English Tablet rolls", exportRoot + "/mods.json"),
  evidence("RePoE 1.0.0.2.4 · base items and Waystone tiers", exportRoot + "/base_items.json"),
  atlas,
  evidence("0.3.1 · Map Device slots", "https://poe2db.tw/us/Version_0.3.1"),
  evidence("0.5.0 · Tablet rules and encounter changes", "https://poe2db.tw/us/Version_0.5.0"),
  evidence("0.5.5d · inactive slots and deferral display", "https://poe2db.tw/us/Version_0.5.5d"),
];

const ritualSources = [
  evidence("PoE2DB · Head of the King", "https://poe2db.tw/us/Head_of_the_King"),
  evidence("PoE2DB · Freedom of Faith", "https://poe2db.tw/us/Freedom_of_Faith"),
  evidence("PoE2DB · Ritual and Tribute", "https://poe2db.tw/us/Ritual"),
  evidence("PoE2DB · Ritual Tablet", "https://poe2db.tw/us/Ritual_Tablet#ModifiersCalc"),
  masters, ...commonSources,
];

const catalystSources = [
  evidence("RePoE 1.0.0.2.4 · Currency Womb connections", exportRoot + "/passive_skill_trees/BrequelTree.json"),
  evidence("PoE2DB · The Genesis Tree", "https://poe2db.tw/us/The_Genesis_Tree"),
  evidence("PoE2DB · Breach Tablet", "https://poe2db.tw/us/Breach_Tablet#ModifiersCalc"),
  ...commonSources,
];

const abyssSources = [
  evidence("PoE2DB · Abyss Tablet", "https://poe2db.tw/us/Abyss_Tablet#ModifiersCalc"),
  masters, ...commonSources,
];

const fracturedOrbSources = [
  evidence("PoE2DB · Corrupted Nexus and Cleansed areas", "https://poe2db.tw/us/Corrupted_Nexus"),
  evidence("0.5.5 · Forbidden Rites and Wildwood access", "https://poe2db.tw/us/Version_0.5.5"),
  evidence("PoE2DB · Sacred Bloom", "https://poe2db.tw/us/Sacred_Bloom"),
  evidence("PoE2DB · Fracturing Orb", "https://poe2db.tw/us/Fracturing_Orb"),
  masters, ...commonSources,
];

const deviceCheck: FarmChecklistItem = {
  id: "slots",
  label: "Three active Tablet slots",
  detail: "Check an identified Waystone with six explicit mods in the Map Device. Skip grey slots and maps that block extra content. The old City unlock is absent from the 1.0 Atlas data.",
};

const reviewNote = "English data reviewed on 12 Dec 2026 against RePoE 1.0.0.2.4 and GGG notes through Hotfix 3. The route and its returns still need in-game testing.";

export const farmGuides: FarmGuide[] = [
  {
    id: "farm-ritual-head-of-the-king",
    slug: "ritual",
    path: "/farms/ritual",
    navigationLabel: "Ritual",
    title: "Ritual — Head of the King Omen Farm",
    mechanic: "Ritual",
    gameVersion: farmReview.patch,
    description: "Prepare a three-slot Rite in Caer Tarth. Target Omens, then decide at the altar how much Tribute to reserve for deferral.",
    difficulty: "High",
    farmTypes: ["mechanic"],
    artwork: gameAssets.headOfTheKing,
    heroArtwork: gameAssets.ritualAltar,
    flow: [
      { id: "waystone", label: "Choose T15–16" },
      { id: "tablets", label: "Check three slots" },
      { id: "deferral", label: "Review Patient Devotion" },
      { id: "key", label: "Bring Head of the King to Caer Tarth" },
      { id: "start", label: "Start the Rite" },
      { id: "route", label: "Order Proliferations" },
      { id: "boss", label: "Check boss altar" },
      { id: "remaining", label: "Clear remaining altars" },
      { id: "defer", label: "Check deferrals and buy priorities" },
      { id: "reroll", label: "Reroll within budget" },
      { id: "next", label: "Confirm the next map" },
    ],
    sections: [
      {
        type: "checklists",
        title: "Preparation",
        description: "This route uses three slots. The four-slot City setup from 0.5.5 depended on an Atlas passive absent from the reworked tree.",
        columns: [
          { title: "Required for this route", tone: "required", items: [
            { id: "head", label: "Head of the King", detail: "Bring this key to Caer Tarth to start the five-map Rite of the Nameless. It does not occupy a Tablet slot.", asset: gameAssets.headOfTheKing },
            { id: "freedom", label: "Freedom of Faith", detail: "Reserve one slot. This unique doubles available rerolls and raises the Tribute cost of Favours by 10–15%.", asset: gameAssets.freedomOfFaith },
            deviceCheck,
            { id: "tier", label: "Tier 15 or 16 Waystone", detail: "Choose maps you can survive through the final altar.", asset: gameAssets.waystoneTier15 },
          ] },
          { title: "Recommended", tone: "recommended", items: [
            { id: "devotion", label: "Patient Devotion", detail: "The Ritual Atlas node cuts the deferral cost by 50% and brings deferred rewards back 50% sooner." },
            { id: "pack", label: "25%+ Pack Size", detail: "A density target for this route." },
            { id: "rarity", label: "25%+ Monster Rarity", detail: "Prefer more Magic and Rare monsters if your character can handle them." },
          ] },
        ],
      },
      {
        type: "callout",
        title: "Reserve Tribute for each decision",
        paragraphs: [
          "Read the purchase price and the separate deferral fee on the Favour. A discounted deferral does not make the purchase free. A 0.5.5d fix changed the displayed fee.",
          "The old route aimed for 100% reduced deferral cost. The checker does not add up Atlas bonuses, Tablet effects or Freedom of Faith, since the final cap, stacking and rounding are unverified. Budget for a fee until the altar actually shows zero.",
        ],
      },
      {
        type: "tablets",
        title: "Tablet coverage",
        description: "Keep the three core rolls across the two rare Ritual Tablets. The pairs below are a shopping example. Reduced reroll cost is optional.",
        status: "Two rares + one unique",
        asset: gameAssets.ritualTablet,
        requirements: [
          { id: "rerolls-deferral", count: "1×", label: "Rerolls + Deferral", range: "+1–3 rerolls · 20–30% reduced fee", recommendation: "Rare Ritual Tablet", purpose: "Get more windows to view Favours and lower the cost to hold an item." },
          { id: "omens-deferral", count: "1×", label: "Omen chance", range: "35–70% increased chance", recommendation: "Second rare Ritual Tablet", purpose: "Prefer reduced reroll cost alongside this roll if Tribute usually runs out." },
          { id: "freedom", count: "1×", label: "Freedom of Faith", range: "Unique Ritual Tablet", recommendation: "Reroll multiplier", purpose: "Check the displayed reroll count after applying other bonuses. No exact total is assumed." },
        ],
        note: "In 1.0.0 the Chaotic Rarity, Quantity, Monsters and Effectiveness Omens can no longer be obtained. Exclude them from shopping and revenue estimates.",
      },
      {
        type: "ranked",
        title: "Route priority",
        description: "The Rite introduced in 0.5.0 links five maps. Inspect each Foretold Proliferation and its duration before committing. This order is a preference.",
        items: [
          { rank: 1, label: "More Favours", reason: "Take a wider selection early if it also applies to later maps." },
          { rank: 2, label: "More Tribute", reason: "Prioritize this when rerolls or pending purchases strain the budget." },
          { rank: 3, label: "Additional Wildwood packs", reason: "Choose extra density only if you can handle the final encounters." },
        ],
        extras: { title: "Other choices", items: ["Reduced reroll cost", "Extra rerolls", "Free first reroll", "Specific Foretold Bounties"], note: "Compare a named reward against the cost of reaching it." },
      },
      {
        type: "callout",
        title: "Boss altar routing",
        paragraphs: ["The old boss-first route is optional. If the boss stands inside an active circle, clear it early when safe. The Rite notes place returning unique bosses in the final ritual of each map. Starting at the boss does not promise an extra boss at every altar."],
        sequence: ["Check the boss room", "Summoning Circle if available", "Remaining altars"],
      },
      {
        type: "cards",
        title: "Spend, defer or reroll",
        items: [
          { label: "Protect a pending reward", detail: "Check the border and fee before rerolling. Re-defer a valuable item if the interface warns it may disappear.", tone: "warning" },
          { label: "Choose when to buy", detail: "Buy a priority reward while affordable. Keep enough Tribute for any other deferrals, then spend the remainder on rerolls.", tone: "value" },
          { label: "Plan the last map", detail: "Do not count an unpaid Favour as loot. The old route skipped a separate cashout map. If items remain outstanding, budget another eligible Ritual and check for their return." },
        ],
      },
      {
        type: "master",
        title: "Atlas Master",
        description: "Optional Cryptic Key route. Pick Mysterious Gifts at tier 2 for this side objective only. Tier 1 Trove Seekers and tier 3 Partial Translations support different parts of the setup.",
        name: "Jado",
        portrait: gameAssets.jado,
        required: [
          { id: "mysterious-gifts", name: "Mysterious Gifts", summary: "Rare Strongbox Monsters have a 5% chance and Unique Monsters have a 1% chance to drop a Cryptic Key.", asset: gameAssets.jadoMysteriousGifts },
        ],
        optional: [
          { id: "partial-translations", name: "Partial Translations", summary: "Adds a random 0–40% to explicit Tablet effect. Check the result each map.", asset: gameAssets.jadoPartialTranslation },
          { id: "trove-seekers", name: "Trove Seekers", summary: "Increases Rare Chest quantity and the chance of a Unique Strongbox by 100% each.", asset: gameAssets.jadoTroveSeekers },
        ],
      },
      {
        type: "regex",
        title: "Regex for this farm",
        description: "Use pairs to sort a single Tablet and the planner to check coverage across the whole set.",
        groups: [
          { label: "Waystone · optional density targets", entryIds: ["maps-ritual-pack-size-monster-rarity-25"] },
          { label: "Core rolls", entryIds: ["ritual-omen-chance", "ritual-reroll-favours", "ritual-reduced-defer-cost"] },
          { label: "Convenience pairs", entryIds: ["ritual-rerolls-deferral", "ritual-omen-deferral", "ritual-reroll-economy"] },
          { label: "Optional rolls", entryIds: ["ritual-reduced-reroll-cost", "ritual-increased-tribute", "ritual-rare-monsters"] },
        ],
      },
      {
        type: "notes",
        title: "Before the next map",
        items: [
          "Tempting Offers adds a reroll. Follow the Increased Tribute connection to Patient Devotion on the Ritual tree. Royal Lenience uses offered Tribute at a different cost.",
          "Do not assume a party member can reroll the host’s selection. Check your own reward window.",
          reviewNote,
        ],
      },
    ],
    sources: ritualSources,
  },
  {
    id: "farm-catalyst-hiveblood-wombgift",
    slug: "catalyst",
    path: "/farms/catalyst",
    navigationLabel: "Catalyst",
    title: "Catalyst Farm — Hiveblood + Wombgift",
    mechanic: "Breach / Genesis Tree",
    gameVersion: farmReview.patch,
    description: "Turn Breach encounters on the road to your next City into Catalyst crafting opportunities. Start with owned Tablets and check what you actually spend.",
    difficulty: "Low",
    investment: "Low",
    farmTypes: ["transit", "map-spam"],
    artwork: gameAssets.lavishWombgift,
    flow: [
      { id: "destination", label: "Choose Next City" },
      { id: "tree", label: "Equip Catalyst Tree" },
      { id: "tablets", label: "Insert 3 Tablets" },
      { id: "waystone", label: "T15/T16 Waystone" },
      { id: "slots", label: "Confirm three active slots" },
      { id: "run", label: "Complete Breaches en route" },
      { id: "womb", label: "Use Lavish Wombgifts in the Currency Womb" },
      { id: "collect", label: "Collect Catalysts" },
      { id: "continue", label: "Continue Atlas Path" },
      { id: "reach", label: "Reach City" },
      { id: "stop", label: "Stop Transit Farm" },
      { id: "switch", label: "Switch Strategy" },
    ],
    sections: [
      {
        type: "summary",
        title: "Quick setup",
        description: "The three-Tablet route is a preference for fast travel. Recheck the device on each map.",
        items: [
          { label: "Type", value: "Transit / Map Spam", tone: "value" },
          { label: "Destination", value: "Next City" },
          { label: "Waystone", value: "T15 / T16", tone: "warning" },
          { label: "Tablets", value: "3× Hiveblood + Wombgift", tone: "value" },
          { label: "Roll target", value: "Any current roll", tone: "value" },
          { label: "Buying strategy", value: "Use owned / cheap Tablets", tone: "warning" },
          { label: "Tree", value: "Currency Womb · Catalyst setup", tone: "warning" },
          { label: "Reward", value: "Catalysts", tone: "value" },
        ],
      },
      {
        type: "checklists",
        title: "Pre-run checklist",
        description: "Keep the setup cheap and the route pointed toward your next City.",
        columns: [
          {
            title: "Core setup",
            tone: "required",
            items: [
              { id: "path", label: "Pathing toward a City" },
              { id: "tree", label: "Correct Catalyst Currency Womb tree active", asset: gameAssets.adaptiveCatalyst },
              { id: "tier", label: "T15 or T16 Waystone", asset: gameAssets.waystoneTier15 },
              deviceCheck,
            ],
          },
          {
            title: "Tablet check",
            tone: "recommended",
            items: [
              { id: "inserted", label: "3 Tablets inserted", asset: gameAssets.breachTablet },
              { id: "hiveblood", label: "Each Tablet contains Hiveblood Quantity" },
              { id: "wombgift", label: "Each Tablet contains Wombgift Quantity", asset: gameAssets.lavishWombgift },
              { id: "cheap", label: "Tablets were owned already or acquired cheaply" },
            ],
          },
        ],
      },
      {
        type: "tablets",
        title: "Tablet requirements",
        description: "For this recipe, find both quantity modifiers on each Breach Tablet. Any current roll in the 30–60% range qualifies.",
        status: "3 Tablets · both modifiers on every Tablet",
        asset: gameAssets.breachTablet,
        requirements: [
          { id: "hiveblood", count: "3×", label: "Hiveblood quantity", range: "30–60% increased quantity", recommendation: "Any positive roll", purpose: "Each Tablet must include increased Quantity of Hiveblood found in Map." },
          { id: "wombgifts", count: "3×", label: "Wombgift quantity", range: "30–60% increased quantity", recommendation: "Any positive roll", purpose: "Each Tablet must include increased Quantity of Wombgifts found in Map." },
        ],
        note: "A chance for higher-level Wombgifts is a separate modifier. Check quantity before paying. There is no premium threshold or prediction of stacked output.",
      },
      {
        type: "ranked",
        title: "Tablet buying priority",
        description: "Preserve the low-investment edge by sourcing qualifying Tablets in this order.",
        items: [
          { rank: 1, label: "Use qualifying Tablets already in your stash", reason: "Owned Tablets save cash. Record the sale you forgo separately." },
          { rank: 2, label: "Save qualifying Tablets found while mapping", reason: "Natural drops can fund future travel without a separate purchase." },
          { rank: 3, label: "Keep useful Reforging or Crafting outcomes", reason: "Save outcomes that naturally produce both required modifiers." },
          { rank: 4, label: "Buy only cheap qualifying Tablets", reason: "Any roll of both modifiers works. Paying extra for high Hiveblood or Wombgift rolls can erase the margin." },
        ],
      },
      {
        type: "regex",
        title: "Primary Tablet search",
        description: "Use this while sorting or reforging Tablets. Any Tablet matching both modifiers can be saved for this farm.",
        groups: [
          { label: "Required on the same Tablet · any roll", entryIds: ["breach-hiveblood-wombgifts"] },
        ],
      },
      {
        type: "tree",
        title: "Required Genesis Tree setup",
        description: "Allocate Complete Refinement in the Currency Womb before using Lavish Wombgifts, then follow the Jewel Catalyst and additional Catalyst branches.",
        treeId: "BrequelTreeCurrency",
        warning: "Follow the connected Currency Womb branch in order. Check any exclusions on adjacent passives before spending a Lavish Wombgift.",
        asset: gameAssets.lavishWombgift,
        nodes: [
          { id: "BrequelTreeCurrency11", name: "Additional Item Chance", priority: "required", note: "Take node 11 on the way to Catalyst Chance. It grants 20% Surpassing chance to birth an additional item." },
          { id: "BrequelTreeCurrency32-33-40-43", name: "Catalyst Chance ×4", priority: "required", note: "Follow 32 → 33 → 40 → 43 from node 11. Each has a 15% chance for birthed Currency to be a Catalyst." },
          { id: "BrequelTreeCurrency45", name: "Complete Refinement", priority: "required", note: "Allocate 45 from 43 to restrict the Currency Womb to Catalysts." },
          { id: "BrequelTreeCurrency48", name: "Jewel Catalyst Chance", priority: "recommended", note: "Branch from 43 through 48 to reach Enhanced Creation. This step grants 4% Jewel Catalyst chance." },
          { id: "BrequelTreeCurrency49_", name: "Enhanced Creation", priority: "recommended", note: "Grants 10% chance for birthed Catalysts to be Jewel Catalysts." },
          { id: "BrequelTreeCurrency34-36-38-44-47", name: "Additional Duplicate Catalyst Chance", priority: "recommended", note: "Each allocated branch node grants 30% Surpassing chance to birth an additional Catalyst of the same type." },
          { id: "BrequelTreeCurrency41-42", name: "Additional Different Catalyst Chance", priority: "recommended", note: "Each node grants 30% Surpassing chance to birth an additional Catalyst of a different type." },
        ],
      },
      {
        type: "checklists",
        title: "Waystone requirements",
        description: "Check tier, active slots and whether you can finish the map quickly.",
        columns: [
          { title: "Mandatory", tone: "required", items: [{ id: "tier", label: "Tier 15 or Tier 16" }] },
          { title: "No specific modifiers required", tone: "recommended", items: [{ id: "simple", label: "No minimum Pack Size or Monster Rarity", detail: "Choose a map your build can complete reliably." }] },
        ],
      },
      {
        type: "cards",
        title: "Map selection and run speed",
        description: "Take the Breach when it fits your route and leave time for the Currency Womb.",
        items: [
          { label: "Map toward the City", detail: "Path toward your next City and run the maps you were going to run anyway.", tone: "value" },
          { label: "Prefer comfortable routes", detail: "When route choices are equivalent, favor maps your build clears quickly and reliably." },
          { label: "Keep moving", detail: "Gather Hiveblood and Wombgifts from Breach encounters. Use Lavish Wombgifts in the configured Currency Womb to produce Catalysts. Stop for upgrades only when safe." },
          { label: "Avoid setup overhead", detail: "Skip a detour if it costs more time or currency than the extra encounters are worth." },
        ],
      },
      {
        type: "rewards",
        title: "Catalysts to watch",
        description: "Examples worth price-checking. This is not a fixed ranking and contains no stored prices.",
        asset: gameAssets.adaptiveCatalyst,
        items: [
          "Refined Sibilant Catalyst", "Refined Reaver Catalyst", "Refined Necrotic Catalyst", "Sibilant Catalyst",
          "Reaver Catalyst", "Skittering Catalyst", "Refined Xoph's Catalyst", "Refined Tul's Catalyst",
          "Refined Carapace Catalyst", "Refined Skittering Catalyst", "Refined Esh's Catalyst", "Refined Uul-Netol's Catalyst",
          "Refined Flesh Catalyst", "Refined Adaptive Catalyst", "Refined Chayula's Catalyst", "Refined Neural Catalyst",
        ],
        note: "Check your league and currency pair before selling. Unsold stock does not count as realised revenue.",
      },
      {
        type: "links",
        title: "After reaching the City",
        description: "Stop the transit setup and consider a dedicated City strategy. Ritual is one option, not a requirement.",
        links: [{ label: "Ritual — Head of the King", url: "/farms/ritual", note: "Optional related City farm", external: false }],
      },
      {
        type: "tags",
        title: "Not required",
        description: "Do not overcomplicate this setup with requirements from other farms.",
        items: ["City access", "Four Tablet slots", "Premium Hiveblood rolls", "Premium Wombgift rolls", "Expensive Tablets", "Pack Size threshold", "Monster Rarity threshold"],
      },
      {
        type: "notes",
        title: "Operational notes",
        items: [
          "The City is the destination, not the farming requirement. Stop this setup when you arrive and switch to a stronger City-specific strategy.",
          "Low cost, map speed, Atlas progression and existing resources matter more than maximum rolls.",
          "The older transit guide linked a Forbidden Rites market. Check your current league before making any purchase.",
          reviewNote,
        ],
      },
    ],
    sources: catalystSources,
  },
  {
    id: "farm-abyss-rares",
    slug: "abyss-rares",
    path: "/farms/abyss-rares",
    navigationLabel: "Abyss Rares",
    title: "Abyss Rares",
    mechanic: "Abyss",
    gameVersion: farmReview.patch,
    description: "Target Rare monsters in Abysses. Cover three different Abyss rolls while keeping one extra map modifier on each Tablet.",
    farmTypes: ["mechanic", "map-spam"],
    artwork: gameAssets.abyssTablet,
    heroArtwork: gameAssets.abyssPit,
    flow: [
      { id: "city", label: "Check three active slots" },
      { id: "tablets", label: "Spread the Abyss rolls" },
      { id: "waystones", label: "Inspect a T15–16 Waystone" },
      { id: "jado", label: "Review Jado and map danger" },
      { id: "pits", label: "Close Pits" },
      { id: "rares", label: "Clear Rare packs" },
      { id: "finish", label: "Review costs before repeating" },
    ],
    sections: [
      {
        type: "checklists",
        title: "Setup",
        description: "The 1.0 Atlas export no longer lists Industrial Improvements. Plan for three active slots in a compatible map, including a City.",
        columns: [
          { title: "Required for this route", tone: "required", items: [
            deviceCheck,
            { id: "tablets", label: "Three Abyss Tablets", detail: "Use the whole set to cover the three distinct Abyss suffixes.", asset: gameAssets.abyssTablet },
            { id: "tier", label: "T15 or T16 Waystone", detail: "Check six explicit mods manually and avoid any combination your character cannot survive.", asset: gameAssets.waystoneTier15 },
          ] },
          { title: "Optional difficulty", tone: "recommended", items: [
            { id: "rarity", label: "40%+ Item Rarity and Monster Rarity", detail: "These are route targets. Favor safer rolls if you are losing maps." },
            { id: "corruption", label: "Corruption with Jado", detail: "Recheck every modifier after corrupting. Drop this option if the risk is too high." },
            { id: "mirror", label: "Grand Mirror", detail: "The earlier City route targeted 200% Delirium. Verify mirror access and the displayed intensity before committing. This route assumes neither.", asset: mechanicIcons.delirium },
          ] },
        ],
      },
      {
        type: "tablets",
        title: "Cover the set",
        description: "The current of Undertaking suffix adds one modifier. Reserve a second suffix on each Tablet for a different Abyss roll.",
        status: "Three Tablets · +1 each",
        asset: gameAssets.abyssTablet,
        requirements: [
          { id: "closed-pit", count: "1×", label: "Effectiveness per closed Pit", range: "8–12% per Pit · 100% cap", recommendation: "First Abyss roll", purpose: "Close Pits to build the effect. The cap belongs to this line." },
          { id: "four-abysses", count: "1×", label: "Four additional Abysses", range: "20–40% chance", recommendation: "Second Abyss roll", purpose: "A successful roll adds four Abysses. Allow for maps where it does not trigger." },
          { id: "abyssal-modifiers", count: "1×", label: "Abyssal Modifiers", range: "20–30% increased chance", recommendation: "Third Abyss roll", purpose: "Targets Abyssal monsters in the map. Check Depths rules separately." },
          { id: "random", count: "3×", label: "One additional random modifier", range: "One per Tablet", recommendation: "All three Tablets", purpose: "Adds map difficulty. No specific random outcome is guaranteed." },
        ],
        note: "The 0.5.5 setup used four Tablets with +2 each. RePoE 1.0.0.2.4 lists +2 on a hideout area modifier and only +1 on the Tablet suffix. A Divine Orb cannot raise a fixed +1 to +2.",
        extras: { title: "Useful prefixes", items: ["Additional Rare monster density", "Pack Size", "Monster Rarity", "Item Rarity", "Monster Effectiveness if survivable"] },
      },
      {
        type: "regex",
        title: "Tablet filters",
        description: "A match identifies a candidate. Check all three separate roles before opening the map.",
        groups: [
          { label: "Any of the three Abyss lines", entryIds: ["abyss-rares-key-mods"] },
          { label: "Current suffix on each Tablet", entryIds: ["general-one-random-modifier"] },
          { label: "One strong candidate", entryIds: ["abyss-rares-strong-tablet-current"] },
          { label: "Additional rolls", entryIds: ["general-rare-monsters", "abyss-rares-good-optional"] },
        ],
      },
      {
        type: "regex",
        title: "Waystone filter",
        description: "Confirm six modifiers and revives separately.",
        groups: [
          { label: "T15–16 · optional 40%+ Item Rarity and Monster Rarity", entryIds: ["maps-abyss-rares-item-monster-rarity-40"] },
        ],
      },
      {
        type: "master",
        title: "Jado’s Spycraft",
        description: "This optional setup pairs tier 1 and tier 3 with a flexible tier 2 choice. Use the first choice only when comfortable running corrupted maps.",
        name: "Jado",
        portrait: gameAssets.jado,
        required: [
          { id: "unexpected-missions", name: "Unexpected Missions", summary: "Tier 1 adds a random map modifier when using a corrupted Waystone and randomises the area on Basic Maps.", asset: gameAssets.jadoUnexpectedMission },
          { id: "partial-translations", name: "Partial Translations", summary: "Tier 3 gives a random 0–40% increase to explicit Tablet effects. Plan for zero.", asset: gameAssets.jadoPartialTranslation },
        ],
        optional: [
          { id: "unforeseen-threats", name: "Unforeseen Threats", summary: "Tier 2 gives a 5% chance to reveal a nearby Anomaly upon map completion. This affects exploration.", asset: gameAssets.jadoUnforeseenThreats },
        ],
      },
      {
        type: "ranked",
        title: "Run the map",
        description: "Avoid turning a manageable first encounter into an impossible final one.",
        items: [
          { rank: 1, label: "Check revives and dangerous modifiers", reason: "GGG removed new sources of Chaotic Effectiveness and Chaotic Quantity Omens in 1.0.0. Skip that old crafting step and use the rolls you can sustain." },
          { rank: 2, label: "Close Pits before pushing further", reason: "The per-Pit effect grows within the map. Leave space to retreat when more Rare monsters emerge." },
          { rank: 3, label: "Finish the map before adding risk", reason: "Compare completion time, deaths and loot with a baseline run before adding Delirium. Keep separate records for Depths." },
        ],
      },
      { type: "notes", title: "Scope of the checks", items: [
        "Close to the Surface applies specific bonuses in Abyssal Depths. Keep those bonuses separate from ordinary map rolls.",
        "Do not assume Jado doubles a modifier or that an increase in spawn chance guarantees a reward.",
        reviewNote,
      ] },
    ],
    sources: abyssSources,
  },
  {
    id: "farm-fractured-orb",
    slug: "fractured-orb",
    path: "/farms/fractured-orb",
    navigationLabel: "Fractured Orb",
    title: "Fractured Orb",
    mechanic: "Fractured Orb",
    gameVersion: farmReview.patch,
    description: "Target Fracturing Orbs in Cleansed maps with Healing the Land. Treat Viridian Wildwood as an optional experiment if your league allows access.",
    investment: "Variable",
    farmTypes: ["map-spam", "mechanic"],
    artwork: gameAssets.fracturingOrb,
    heroArtwork: gameAssets.viridianWildwood,
    flow: [
      { id: "cleanse", label: "Find a Cleansed area" },
      { id: "atlas", label: "Allocate Healing the Land" },
      { id: "waystone", label: "Check six explicit mods" },
      { id: "tablets", label: "Check three +1 Tablets" },
      { id: "wildwood", label: "Check Wildwood access" },
      { id: "wisps", label: "Collect Wisps if available" },
      { id: "clear", label: "Clear the Cleansed packs" },
      { id: "reinvest", label: "Review loot and costs" },
    ],
    sections: [
      {
        type: "checklists",
        title: "Cleansed maps",
        description: "The 1.0.0 Core Atlas changed. Check the node and area status before spending a Waystone.",
        columns: [
          { title: "Required for this route", tone: "required", items: [
            { id: "cleanse", label: "Cleansed map", detail: "Check the marker on the Atlas. In a corrupted region, follow the route to its Corrupted Nexus and defeat the Corrupted Boss. Recheck which surrounding maps show Cleansed.", asset: gameAssets.cleansedArea },
            { id: "healing", label: "Healing the Land", detail: "This Core Atlas node enables Fracturing Orb drops from Cleansed monsters and adds eight Sanctified packs. Gift of the Cleansed connects to it.", asset: gameAssets.fracturingOrb },
            { id: "tier", label: "T15 or T16 Waystone", detail: "Check six explicit modifiers. Prefer eight only when your build can handle the rolls.", asset: gameAssets.waystoneTier15 },
            deviceCheck,
          ] },
          { title: "Optional", tone: "recommended", items: [
            { id: "wildwood", label: "Sacred Bloom", detail: "Check your league first. The item description still exists, but new drops are unconfirmed in Conquerors of Wraeclast.", asset: gameAssets.sacredBloom },
            { id: "support", label: "Support rolls", detail: "Prefer Pack Size, Monster Rarity or Effectiveness when the map is safe." },
          ] },
        ],
      },
      {
        type: "master",
        title: "Doryani’s Science",
        description: "An optional route for maps with many explicit modifiers. Check the tier choices in the client. Swapping a choice changes which effects apply.",
        name: "Doryani",
        portrait: gameAssets.doryani,
        required: [
          { id: "evolutionary-pressure", name: "Evolutionary Pressure", summary: "Tier 1. Each explicit map modifier grants 2% increased monster Effectiveness, 1% increased item rarity from monsters and a 3% increase to Rare monster modifier chance.", asset: gameAssets.doryaniEvolutionaryPressure },
          { id: "improved-calibration", name: "Improved Calibration", summary: "Tier 2 gives Waystone prefixes or suffixes 25% more effect when opening the map.", asset: gameAssets.doryaniImprovedCalibration },
        ],
        optional: [
          { id: "careful-procurement", name: "Careful Procurement", summary: "Tier 2 alternative. Magic packs have a 35% chance to gain an extra modifier.", asset: gameAssets.doryaniCarefulProcurement },
          { id: "stitch-the-flesh", name: "Stitch the Flesh", summary: "Tier 1 alternative. Adds one revival, capped at six. Check the available count before entering.", asset: gameAssets.doryaniStitchTheFlesh },
          { id: "disengaged-safeties", name: "Disengaged Safeties", summary: "Tier 2 alternative. Applies Irradiation to map areas.", asset: gameAssets.doryaniDisengagedSafeties },
        ],
      },
      {
        type: "callout",
        title: "Check access before buying a Bloom",
        paragraphs: [
          "The 0.5.5 notes limited Sacred Bloom drops to Forbidden Rites. The 1.0.0 item text describes adding Wildwood to the target and its connected maps. That text alone cannot establish that a Bloom is obtainable or usable in your league.",
          "If the Atlas accepts a Bloom, prefer a Cleansed map with several connected Cleansed neighbours. Confirm the marked maps before opening them. If access is missing, skip this layer and keep the Cleansed route.",
        ],
      },
      {
        type: "ranked",
        title: "Wildwood when available",
        description: "Follow accessible trails before clearing the main map. This order was a 0.5.5 route preference. No colour has a verified Fracturing Orb multiplier.",
        asset: gameAssets.sacredBloom,
        items: [
          { rank: 1, label: "Yellow Wisps", reason: "Start here when routes are equally accessible.", asset: gameAssets.yellowWisp },
          { rank: 2, label: "Purple Wisps", reason: "Follow a nearby trail before backtracking.", asset: gameAssets.purpleWisp },
          { rank: 3, label: "Blue Wisps", reason: "Collect these along the route when possible.", asset: gameAssets.blueWisp },
        ],
      },
      {
        type: "tablets",
        title: "Tablets",
        description: "Use three compatible Tablets with one extra map modifier each. Choose content your build can clear efficiently.",
        status: "Three Tablets · +1 each",
        asset: gameAssets.ritualTablet,
        requirements: [
          { id: "random", count: "3×", label: "One additional random modifier", range: "Current Tablet suffix", recommendation: "One per Tablet", purpose: "The old +2 Tablet roll is absent from the reviewed 1.0 data. Do not spend a Divine Orb trying to reach it." },
        ],
        note: "The 0.5.5 notes described more Wisps with multiple Ritual Tablets. They did not specify a multiplier for Wisps or drops. Only test the old three-Ritual setup if you can enter Wildwood.",
      },
      {
        type: "regex",
        title: "Tablet filters",
        description: "Sort a single Tablet, then check the entire set. The filter cannot identify a Cleansed area.",
        groups: [
          { label: "Current suffix", entryIds: ["general-one-random-modifier"] },
          { label: "Useful support rolls", entryIds: ["fractured-orb-good-support-mods"] },
          { label: "Optional Ritual candidate", entryIds: ["fractured-orb-strong-ritual-tablet-current"] },
        ],
      },
      {
        type: "ranked",
        title: "Execution",
        description: "Keep ordinary Cleansed maps separate from optional Wildwood runs in your records.",
        items: [
          { rank: 1, label: "Check the Atlas and device", reason: "Confirm Cleansed, Healing the Land, active slots and the map hazards. Doryani alone does not unlock the drop." },
          { rank: 2, label: "Enter Wildwood first if present", reason: "Collect Wisps, then use the return portal. In the older encounter this empowered monsters in the main map." },
          { rank: 3, label: "Clear the Cleansed packs", reason: "Cover the area efficiently. Stop adding difficulty if the build starts losing maps or spending too long per clear." },
          { rank: 4, label: "Record costs and outcomes", reason: "Separate currency received, unsold items, Tablet charges and any Bloom cost. Evaluate rare drops separately." },
        ],
      },
      {
        type: "notes",
        title: "Common mistakes",
        items: [
          "Confirm the map has changed to Cleansed after the Nexus. The surrounding area may include other map states.",
          "The currency is called Fracturing Orb. In 1.0.0 its crafting target must be a Rare item with at least four fracturable modifiers.",
          "Do not price this route from an older league. Recheck every input before restocking.",
          reviewNote,
        ],
      },
    ],
    sources: fracturedOrbSources,
  },
];

export const getFarmGuide = (slug: string) => farmGuides.find((guide) => guide.slug === slug);
