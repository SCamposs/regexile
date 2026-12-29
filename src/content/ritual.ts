import type { FarmGuide, FarmSection, FarmSource } from "./farms";
import { ritualAtlas, tributeAtlas } from "@/src/content/ritual-atlas";
import { gameAssets } from "@/src/content/game-assets";
import { ritualRouteRevision, type RitualVariant } from "@/src/domain/farms/ritual";

export const ritualV2Sources: FarmSource[] = [
  ["GGG release notes (mirrored on PoE2DB)", "https://poe2db.tw/us/Version_1.0.0"],
  ["1.0.0c patch notes and hotfixes", "https://poe2k.com/db/patch-notes/hotfixes"],
  ["RePoE 1.0.0.5.3 game data", "https://github.com/repoe-fork/poe2/tree/2e0642bd1010e1c8ecfa8a24980883f9e8399da6/data"],
  ["Core Atlas passives", "https://poe2db.tw/us/Atlas_passive_skill"],
  ["Tablet slots and bases", "https://poe2db.tw/us/Tablets"],
  ["Ritual Tablet affixes", "https://poe2db.tw/us/Ritual_Tablet"],
  ["Tablet reforging recipe", "https://www.poe2wiki.net/wiki/Reforging_Bench"],
  ["Freedom of Faith", "https://poe2db.tw/us/Freedom_of_Faith"],
  ["Ritual Atlas and encounters", "https://poe2db.tw/us/Ritual"],
  ["Head of the King", "https://poe2db.tw/us/Head_of_the_King"],
  ["Rite of the Nameless and Foretold modifiers", "https://poe2db.tw/us/Rite_of_the_Nameless"],
  ["Jado's Spycraft", "https://poe2db.tw/us/Masters_of_the_Atlas"],
  ["Cities and Citadel fragments", "https://poe2db.tw/us/Citadel"],
].map(([name, url]) => ({ name, url, verifiedAt: "2026-12-18" }));

const ritualTreeGoal = "Start with Patient Devotion. The highlights show what to take first. Aim to complete the entire Ritual tree. In both strategies, pair Tainted with Spreading Darkness to target Unique belts such as Headhunter and Mageblood.";
const beltPriority = {
  name: "Traveller’s Woe → Tainted + Spreading Darkness",
  detail: "Choose Tainted at Traveller’s Woe for 100% increased chance to find Tainted Rituals. After defeating The Bodach, take Spreading Darkness. In Tainted Rituals, each Unique Favour has a 50% chance to be a belt, charm or flask. The odds of either specific belt are unknown.",
};

export const ritualProliferations = [
  { label: "20% increased number of Favours", benefit: "More choices on each board." },
  { label: "25% increased Tribute", benefit: "More budget to defer, buy and reroll." },
  { label: "20% reduced Reroll Cost", benefit: "Lets a tight Tribute budget see more boards." },
  { label: "First reroll costs no Tribute", benefit: "See another board without drawing down your reserve." },
  { label: "Additional Wildwood Monster Pack", benefit: "More monsters to fit into the altar route." },
] as const;

export const ritualCities = [
  { city: "Ezomyte City", citadel: "Iron Citadel", fragment: "Ancient Crisis Fragment" },
  { city: "Faridun City", citadel: "Copper Citadel", fragment: "Faded Crisis Fragment" },
  { city: "Vaal City", citadel: "Stone Citadel", fragment: "Weathered Crisis Fragment" },
] as const;

export const ritualGuide: FarmGuide = {
  id: "ritual",
  slug: "ritual",
  path: "/farms/current/ritual",
  navigationLabel: "Ritual",
  title: "Ritual — Head of the King Omen Farm",
  mechanic: "Ritual",
  gameVersion: "1.0",
  strategyVersion: "2.2",
  recipeVersion: ritualRouteRevision,
  description: "Farm Omens through the Rite of the Nameless. Start with Tribute Economy for cheaper rerolls and deferrals, or specialise in additional boards or Citadels.",
  difficulty: "Advanced",
  investment: "Low-entry, extra rerolls or Citadel setups",
  farmTypes: ["mechanic", "city"],
  artwork: gameAssets.headOfTheKing,
  heroArtwork: gameAssets.ritualAltar,
  flow: [
    { id: "key", label: "Acquire Head of the King" },
    { id: "waystone", label: "Prepare Waystones and read route options" },
    { id: "tablets", label: "Choose a Tablet setup and confirm the device slots" },
    { id: "start", label: "Use Head of the King in Caer Tarth" },
    { id: "route", label: "Choose connected maps and order Foretold Proliferations" },
    { id: "altars", label: "Clear all Ritual Altars" },
    { id: "tribute", label: "Review Tribute and outstanding deferrals" },
    { id: "spend", label: "Buy, defer or reroll within the Tribute budget" },
    { id: "effigy", label: "Collect the map's Effigy Piece" },
    { id: "finish", label: "Finish the Rite and manage remaining deferrals" },
  ],
  sections: [
    { type: "ritual-setup", title: "Choose the Tablet setup", description: "Check the required Tablet pairs and estimate your deferral cost before buying or crafting." },
    { type: "checklists", title: "Prepare the Waystones", columns: [
      { title: "Start with the essentials", tone: "required", items: [
        { id: "ways", label: "Tier 15 with six modifiers", detail: "Six affixes unlock three standard slots on eligible maps. Use an Orb of Alchemy on a normal Waystone, then Exalted Orbs to fill open affixes. Select rolls your build can run.", asset: gameAssets.waystoneTier15 },
        { id: "safe", label: "Keep the route clearable", detail: "A missed altar can cost an Effigy Piece. Avoid modifiers that compromise your build, especially later in a long Rite." },
      ] },
      { title: "Spend for more density", tone: "recommended", items: [
        { id: "density", label: "Aim for 20–25%+ Pack Size and Monster Rarity", detail: "Treat both as shopping targets. Shortlist Waystones, then read each value.", searches: [
          { entryId: "maps-ritual-pack-size-monster-rarity-25", label: "Both rolls at 25%+" },
          { entryId: "maps-ritual-density-shortlist", label: "Either modifier" },
        ] },
        { id: "upside", label: "Corruption, Tier 16 and eight mods", detail: "Consider these once the base route is comfortable. Review every resulting modifier. The Chaotic Rarity, Quantity, Monsters and Effectiveness crafting Omens left the obtainable pool in 1.0." },
      ] },
    ] },
    { type: "ritual-cities", title: "Cities and Citadels", description: "Choose Cartography after the Burning Monolith for an extra Tablet in eligible level 75+ City Areas. Explicit Tablet modifiers have 25% reduced effect there." },
    { type: "ritual-route", title: "Run the Rite of the Nameless", description: "Use Head of the King at Caer Tarth and route through connected maps. Choose useful Proliferations early so more of the chain benefits." },
    { type: "cards", title: "Spend Tribute before leaving", items: [
      { label: "Buy a valuable Favour you can afford", detail: "Take high-value crafting Omens, chase uniques or other good value when the price fits. Check current relative value and leave enough Tribute for urgent deferrals." },
      { label: "Defer an expensive or time-sensitive Favour", detail: "Read the deferral fee and the purchase price separately. Renew a threatened deferral when the board warns the Favour will disappear. Use Royal Lenience as a recovery option when eligible." },
      { label: "Reroll after protecting the current board", detail: "Finish the altars, inspect the current Favours and resolve urgent purchases or deferrals. Keep Tribute for the next board and stop once the next reroll would leave you unable to act." },
      { label: "Finish the chain and check deferred Favours", detail: "Collect the Effigy Piece after clearing each map's altars. Before leaving the final map, buy or renew visible priority Favours. Follow the in-game deferral indicators in later eligible Ritual encounters." },
    ] },
    { type: "atlas-priorities", title: "Core Atlas priorities", description: "Use the current tree. Unlock Tablet crafting and effect first, then choose density, City access or Jado's Strongbox support.", groups: [
      { label: "Tablet scaling", nodes: [
        { name: "Environment of the Exceptional", detail: "Burning Monolith, area level 75+. Unlocks Rare Tablet crafting and grants +1 maximum modifier." },
        { name: "Matriarch’s Power", detail: "Matriarch Halls, area level 75+. Explicit Tablet effect gains 5% per Tablet affecting the map." },
        { name: "Patriarch’s Power", detail: "Patriarch Halls, area level 75+. Scales explicit Waystone modifiers per Tablet, alongside monster loot bonuses." },
        { name: "Divine Power", detail: "Defeat the Precursor Fortress Pinnacle Boss. Adds a Rare Tablet upgrade unlock, +1 maximum modifier and a chance to preserve Tablet uses. In the export it connects to Matriarch’s Power and Patriarch’s Power." },
      ] },
      { label: "Ritual density", nodes: [
        { name: "The Journey Ahead · Pack Size", detail: "Pick Pack Size within this node to add monsters for the altar route." },
        { name: "Nemesis Rising · Additional Rare Monster", detail: "Choose the extra rare monster option for added density." },
        { name: "Evolving Throngs · Magic Pack Size", detail: "Choose larger Magic packs." },
        { name: "Overlord’s Domain · Summoning Circles", detail: "Western Enigma Chamber, area level 70+. Adds a Circle in areas with a Powerful Map Boss and supplies Reactivation Runes." },
      ] },
      { label: "Strongbox support for Jado", nodes: [
        { name: "Overlord’s Influence · Strongboxes", detail: "Eastern Enigma Chamber, area level 70+. Adds a Strongbox in areas with a Powerful Map Boss." },
        { name: "The Chosen Path · Strongboxes", detail: "Western or Eastern Enigma Chamber. Choose Strongboxes as the content weighting. This node connects to both Overlord branches." },
        { name: "Adversary’s Hoard", detail: "Burning Monolith, area level 75+. More modifiers on rare boxes and a chance for rare guards. It connects to Civil Turmoil and Matriarch’s Power." },
      ] },
      { label: "City specialization and optional loot", nodes: [
        { name: "History of the Precursors · Cartography", detail: "Burning Monolith, area level 75+. The Tablet option shares its selector with Pinnacle of Power and Fragments of Precursor Power routes." },
        { name: "Civil Turmoil", detail: "Burning Monolith, area level 75+. City pack size and additional rare packs, with a chance for an Abandoned City. It connects to History of the Precursors." },
      ] },
    ] },
    { type: "atlas-priorities", title: "Ritual Atlas priorities", description: ritualTreeGoal, tree: ritualAtlas, groups: [
      { label: "Which passives matter most?", nodes: [
        { name: "Tempting Offers → Patient Devotion", detail: "Take this branch first. It gives you another board and lets you protect expensive Favours before committing Tribute to rerolls." },
        beltPriority,
        { name: "Ongoing Chants", detail: "Prioritise it after starting the Rite if your build can clear the longer chain. The last map carries the most prior bonuses." },
        { name: "Magnanimous Offerings and Mysterious Rites", detail: "After The Bodach, take these for more boards per Tribute budget and a chance at the Queen’s Omen board." },
        { name: "Royal Lenience", detail: "Take this later as a fallback for a deferral you would otherwise lose." },
      ] },
    ] },
    { type: "master", title: "Jado and Cryptic Keys", name: "Jado", portrait: gameAssets.jado, required: [
      { id: "trove", name: "T1 · Trove Seekers", summary: "100% increased amount of Rare Chests and 100% increased chance for Strongboxes to be Unique.", asset: gameAssets.jadoTroveSeekers },
      { id: "gifts", name: "T2 · Mysterious Gifts", summary: "Rare Strongbox Monsters have 5% chance for a Cryptic Key. Unique Monsters have 1%. Eligibility of ritual revivals is unconfirmed.", asset: gameAssets.jadoMysteriousGifts },
      { id: "translations", name: "T3 · Partial Translations", summary: "Randomly grants 0–40% increased explicit Tablet effect. Model the 0% roll first when buying gear.", asset: gameAssets.jadoPartialTranslation },
      { id: "keen", name: "T4 · Keen Appraisal", summary: "50% increased Exceptional Items found.", asset: gameAssets.jadoKeenAppraisal },
    ] },
    { type: "regex", title: "Copy Waystone filters", description: "Shortlist Waystones for the Ritual route and verify each roll before running them.", groups: [
      { label: "Waystone targets · 25%+ Pack Size and Monster Rarity", entryIds: ["maps-ritual-pack-size-monster-rarity-25", "maps-ritual-density-shortlist"] },
      { label: "Tablet density and loot", entryIds: ["ritual-tablet-pack-size", "ritual-tablet-monster-rarity", "ritual-tablet-rare-monsters", "ritual-tablet-magic-monsters"] },
    ] },
  ],
  sources: [
    ...ritualV2Sources,
    { name: "Headhunter · Heavy Belt", url: "https://poe2db.tw/us/Headhunter", verifiedAt: "2026-12-28" },
    { name: "Mageblood · Utility Belt", url: "https://poe2db.tw/us/Mageblood", verifiedAt: "2026-12-28" },
    { name: "Invigorated Sacrifices", url: "https://poe2k.com/db/passives/atlas-invigorated-sacrifices", verifiedAt: "2026-12-24" },
  ],
};


export const ritualStrategyTabs = [
  { id: "tribute", label: "Tribute Economy", focus: "Lower entry cost · cheaper boards", description: "Make the most of the rerolls you already have. Lower reroll and deferral costs leave more Tribute to buy valuable Favours, even at a 0% Jado roll." },
  { id: "standard", label: "Reroll Engine", focus: "Higher investment · most boards", description: "Buy extra rerolls to see more boards and get more chances at rare rewards. Protect important deferrals and budget more Tribute for the additional rerolls." },
  { id: "city", label: "Citadel", focus: "Four Tablets · eligible Cities", description: "Use Cartography for a fourth Tablet in eligible City areas. Stack Omen chance or use the fourth slot to ease reroll costs once deferral is covered." },
] as const;

function tributeSection(section: FarmSection): FarmSection {
  switch (section.type) {
    case "cards": return { ...section, items: [
      { label: "Protect a threatened Favour first", detail: "A red warning means the Favour can disappear. Buy it if you can afford it or renew the deferral before rerolling." },
      { label: "Buy valuable rewards when affordable", detail: "Use the headroom from cheap deferrals to buy priority Omens or other valuable Favours now. Defer expensive rewards and use the remaining rerolls when the important Favours are secure." },
      { label: "Collect your Effigy Piece", detail: "Finish every altar, collect the piece and check outstanding deferrals before moving on." },
    ] };
    case "atlas-priorities":
      if (section.tree) return { ...section, tree: tributeAtlas, groups: [
        { label: "Why these passives?", nodes: [
          { name: "Tempting Offers and Patient Devotion", detail: "Take the extra board and the 50% deferral cost reduction first. They support the two Rare Tablet suffix pairs on every map." },
          beltPriority,
          { name: "Invigorated Sacrifices · Contrition", detail: "Take 10% increased Favours on the board if your build is comfortable with 50% increased damage from altar skills. Use Repetition for lighter Tribute recovery or Attrition for a larger Tribute benefit if you can kill tougher revivals quickly." },
          { name: "Ongoing Chants and Magnanimous Offerings", detail: "Extend the Rite to six maps once unlocked and add a chance for free rerolls. Use Mysterious Rites for chances at a Queen’s Ritual." },
        ] },
      ] };
      return { ...section, description: "Unlock Rare Tablet crafting and scale explicit Tablet effect, then invest in density your build can clear quickly.", groups: [
        ...section.groups.slice(0, 1),
        { label: "Pack size and rare monsters", nodes: [
          { name: "The Journey Ahead · Pack Size", detail: "Choose the 10% Pack Size option in level 70+ areas after unlocking the Eastern or Western Gateway." },
          { name: "Nemesis Rising · Additional Rare Monster", detail: "Choose the chance for an additional Rare Monster in Rare packs in eligible level 70+ areas." },
          { name: "Evolving Throngs · Magic Pack Size", detail: "Choose 30% increased Magic Pack Size for larger Magic packs in eligible areas." },
          { name: "Grass Adept and Swamp Mastery", detail: "Use biome points on routes that pass through them. Grass Adept adds 6% Pack Size in Grass areas. Choose the 8% Pack Size option in level 75+ Swamps after the Burning Monolith." },
          { name: "Overlord’s Domain · Summoning Circles", detail: "Optional after the Western Enigma Chamber. Prioritise this on routes with Powerful Map Bosses where the extra encounter fits your clear speed." },
        ] },
      ] };
    case "master": return { ...section, title: "Jado for Tribute Economy", required: section.required.filter(node => node.id === "translations"), optional: [
      { id: "threats", name: "T2 · Unforeseen Threats", summary: "A chance to reveal a nearby Anomaly Map when you complete a map. Take it if you want extra content on your Atlas.", asset: gameAssets.jadoUnforeseenThreats },
      ...section.required.filter(node => node.id === "keen"),
    ] };
    default: return section;
  }
}

const missions = {
  id: "missions", name: "T1 · Unexpected Missions", asset: gameAssets.jadoUnexpectedMission,
  summary: "Corrupted Waystones add one random map modifier and open a random area on Basic Maps. Take this for extra density or map loot only if you can handle the risk. Skip it for a predictable route.",
};

function currentSection(base: FarmSection, variant: RitualVariant): FarmSection {
  if (variant === "city") return base;
  const tribute = variant === "tribute";
  const section = tribute ? tributeSection(base) : base;
  switch (section.type) {
    case "ritual-route": return { ...section, description: "Start at Caer Tarth. Link short maps and take useful Proliferations early." };
    case "checklists": return { ...section, columns: [
      { title: "Standard maps", tone: "required", items: [
        { id: "ways", label: "Six explicit modifiers · Required", asset: gameAssets.waystoneTier15,
          detail: "Count all six manually and confirm three active Tablets in the Map Device. Use Alchemy on a normal Waystone and Exalted Orbs for open affixes." },
        { id: "density", label: "Tier 15 · 30%+ Pack Size · Recommended",
          detail: "Pick short altar routes. Skip dangerous modifier combinations even on dense maps.",
          searches: [{ entryId: "maps-ritual-pack-size-30", label: "Pack Size 30%+" },
            ...(tribute ? [] : section.columns.flatMap(column => column.items.flatMap(item => item.searches ?? [])))] },
      ] },
      { title: "Corruption · Optional", tone: "recommended", items: [
        { id: "safe", label: "Run uncorrupted while gearing up",
          detail: "If you are dying, keep the rolls you can clear. Corruption gives no direct bonus to Favours, Omen odds or Ritual reward value." },
        { id: "upside", label: "With Jado’s Unexpected Missions",
          detail: "One random map modifier can add density or make the map much harder for little gain. Recheck the final rolls and slots." },
      ] },
    ] };
    case "master": return { ...section,
      description: "Prioritize Partial Translations. Plan for 0% and check the altar fee. Unexpected Missions is optional for corrupted Waystones.",
      required: section.required.map(node => node.id === "translations" ? { ...node,
        summary: "Rolls 0–40% increased effect of explicit Tablet modifiers. This boosts useful rolls and penalties, including Freedom of Faith’s increased Tribute cost." } : node),
      optional: [tribute ? missions : { ...missions, summary: "Alternative to Trove Seekers. " + missions.summary }, ...(section.optional ?? [])],
    };
    case "regex": return { ...section, groups: [
      { label: "Waystone target · 30%+ Pack Size", entryIds: ["maps-ritual-pack-size-30"] },
      ...(tribute ? [] : [{ ...section.groups[0], label: "Alternative density filters" }]),
      ...section.groups.slice(1),
    ] };
    default: return section;
  }
}

export function ritualSectionsFor(variant: RitualVariant) {
  return ritualGuide.sections.flatMap((section, index) =>
    section.type === "ritual-cities" && variant !== "city" ? [] :
      [{ index, section: currentSection(section, variant) }]);
}
