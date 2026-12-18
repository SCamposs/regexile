import type { FarmGuide, FarmSource } from "./farms";
import { gameAssets } from "@/src/content/game-assets";
import { ritualEconomyFilter, ritualRevision } from "@/src/domain/farms/ritual";

const sources: FarmSource[] = [
  ["GGG release notes (mirrored on PoE2DB)", "https://poe2db.tw/us/Version_1.0.0"],
  ["1.0.0c patch notes and hotfixes", "https://poe2k.com/db/patch-notes/hotfixes"],
  ["RePoE 1.0.0.5.3 game data", "https://github.com/repoe-fork/poe2/tree/2e0642bd1010e1c8ecfa8a24980883f9e8399da6/data"],
  ["Core Atlas passives", "https://poe2db.tw/us/Atlas_passive_skill"],
  ["Tablet slots and bases", "https://poe2db.tw/us/Tablets"],
  ["Ritual Tablet affixes", "https://poe2db.tw/us/Ritual_Tablet"],
  ["Freedom of Faith", "https://poe2db.tw/us/Freedom_of_Faith"],
  ["Ritual Atlas and encounters", "https://poe2db.tw/us/Ritual"],
  ["Head of the King", "https://poe2db.tw/us/Head_of_the_King"],
  ["Rite of the Nameless and Foretold modifiers", "https://poe2db.tw/us/Rite_of_the_Nameless"],
  ["Jado's Spycraft", "https://poe2db.tw/us/Masters_of_the_Atlas"],
  ["Cities and Citadel fragments", "https://poe2db.tw/us/Citadel"],
].map(([name, url]) => ({ name, url, verifiedAt: "2026-12-18" }));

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
  strategyVersion: "2.0",
  recipeVersion: ritualRevision,
  description: "Build a Rite of the Nameless chain around more Favour boards and cheaper deferrals. Run three Tablets on standard maps or double up on Omen chance in eligible Cities.",
  difficulty: "Advanced",
  investment: "Standard or high-investment City route",
  farmTypes: ["mechanic", "city"],
  artwork: gameAssets.ritualAltar,
  heroArtwork: gameAssets.headOfTheKing,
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
    { type: "ritual-setup", title: "Choose the Tablet setup", description: "Compare Standard Maps and City Maps. Estimate the deferral breakpoint before investing in rolls." },
    { type: "checklists", title: "Prepare the Waystones", columns: [
      { title: "Start with the essentials", tone: "required", items: [
        { id: "ways", label: "Tier 15 with six modifiers", detail: "Six affixes unlock three standard slots on eligible maps. Use an Orb of Alchemy on a normal Waystone, then Exalted Orbs to fill open affixes. Select rolls your build can run.", asset: gameAssets.waystoneTier15 },
        { id: "safe", label: "Keep the route clearable", detail: "A missed altar can cost an Effigy Piece. Avoid modifiers that compromise your build, especially later in a long Rite." },
      ] },
      { title: "Spend for more density", tone: "recommended", items: [
        { id: "density", label: "Aim for 20–25%+ Pack Size and Monster Rarity", detail: "Treat both as shopping targets. Use the copyable search below to shortlist Waystones, then read each value." },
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
    { type: "atlas-priorities", title: "Ritual Atlas priorities", description: "Start at Tempting Offers and follow Increased Tribute to Patient Devotion. Unlock the Bodach-gated options as they become available.", groups: [
      { label: "Core economy and the Rite", nodes: [
        { name: "Patient Devotion", detail: "50% reduced deferral cost and deferred Favours reappear 50% sooner. Connects through Increased Tribute from Tempting Offers." },
        { name: "Tempting Offers", detail: "Adds one Favour reroll. Nearby Tribute passives are part of the route." },
        { name: "Magnanimous Offerings", detail: "20% chance of a free reroll. Requires defeating the Ritual Pinnacle Boss." },
        { name: "Mysterious Rites", detail: "8% chance for the Queen’s Ritual, with extra choices, 10 extra Omens on the first board and an additional Idol. Requires defeating the Ritual Pinnacle Boss." },
        { name: "Ongoing Chants", detail: "Adds a sixth map to the Rite." },
        { name: "Umbral Gathering", detail: "Rite map choices have a 20% chance of an additional modifier." },
      ] },
      { label: "Tribute and density", nodes: [
        { name: "Reborn in Shadow", detail: "Revived monsters have 40% increased chance to be Magic and 40% increased chance to be Rare." },
        { name: "From the Mists", detail: "An additional Wildwood pack in Rituals." },
        { name: "Bring Forth the Unseen", detail: "15% chance for an altar to sit on a Summoning Circle and summon an additional boss." },
        { name: "Between Two Worlds", detail: "Ritual Altars spawn a Wildwood Wisp." },
        { name: "Ancient Enmities", detail: "Spirit-Influenced or Possessed sacrifices grant 25% increased Tribute, and Azmeri Spirits prefer Ritual circles." },
        { name: "Increased Tribute", detail: "Each small passive adds 5% Tribute from sacrifices. Pick up the connected nodes while routing to notables." },
      ] },
      { label: "Chase rewards and deferral recovery", nodes: [
        { name: "Hour of the Nameless", detail: "The Rite can rarely offer specific high-value uniques. Examples worth looking for include Headhunter and Mageblood." },
        { name: "Spreading Darkness", detail: "Unique Favours have a 50% chance to come from the category set by the Ritual type. Item availability remains random." },
        { name: "Traveller’s Woe · Tainted", detail: "Weights Tainted Rituals, which favour Belts, Charms and Flasks with Spreading Darkness. It connects to Spreading Darkness through Increased Tribute." },
        { name: "Royal Lenience", detail: "Recover a deferral using Tribute already offered to the King. This route costs 500% more Offered Tribute." },
      ] },
    ] },
    { type: "master", title: "Jado and Cryptic Keys", name: "Jado", portrait: gameAssets.jado, required: [
      { id: "trove", name: "T1 · Trove Seekers", summary: "100% increased amount of Rare Chests and 100% increased chance for Strongboxes to be Unique.", asset: gameAssets.jadoTroveSeekers },
      { id: "gifts", name: "T2 · Mysterious Gifts", summary: "Rare Strongbox Monsters have 5% chance for a Cryptic Key. Unique Monsters have 1%. Eligibility of ritual revivals is unconfirmed.", asset: gameAssets.jadoMysteriousGifts },
      { id: "translations", name: "T3 · Partial Translations", summary: "Randomly grants 0–40% increased explicit Tablet effect. Model the 0% roll first when buying gear.", asset: gameAssets.jadoPartialTranslation },
      { id: "keen", name: "T4 · Keen Appraisal", summary: "50% increased Exceptional Items found.", asset: gameAssets.jadoKeenAppraisal },
    ] },
    { type: "regex", title: "Copy Ritual filters", description: "Combined searches require both affixes on the same item. Use the individual filters to buy, then check the roll on each Tablet.", groups: [
      { label: "Waystone targets · 25%+ Pack Size and Monster Rarity", entryIds: ["maps-ritual-pack-size-monster-rarity-25", "maps-ritual-density-shortlist"] },
      { label: "Tablet roles", entryIds: ["ritual-rerolls-deferral", "ritual-omen-deferral", ritualEconomyFilter, "ritual-reroll-economy"] },
      { label: "Individual Ritual modifiers", entryIds: ["ritual-omen-chance", "ritual-reroll-favours", "ritual-reduced-defer-cost", "ritual-reduced-reroll-cost", "ritual-increased-tribute"] },
      { label: "Tablet density and loot", entryIds: ["ritual-tablet-pack-size", "ritual-tablet-monster-rarity", "ritual-tablet-rare-monsters", "ritual-tablet-magic-monsters"] },
    ] },
  ],
  sources,
};
