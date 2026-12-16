export const expeditionSources = [
  { title: "PoE2 1.0.0 patch notes", url: "https://poe2db.tw/us/Version_1.0.0", detail: "Full-release baseline." },
  { title: "Expedition game glossary and Atlas passives", url: "https://poe2db.tw/us/Expedition", detail: "Blast coverage, markers, Logbooks, rewards and Atlas options." },
  { title: "Verisium Remnant game glossary and rune text", url: "https://poe2db.tw/us/Verisium_Remnant", detail: "Runeshapes, wave order, recipients, and Vaal Relics." },
  { title: "GGG patch notes on highlighted runes", url: "https://www.pathofexile.com/forum/view-thread/3975218", detail: "The client highlights the rune that will be shared on completion." },
  { title: "Fubgun’s Grand Expedition strategy for 1.0", url: "https://mobalytics.gg/poe-2/atlas-trees/fubgun-atlas-tree-strats", detail: "Community tier ranking for rune propagation and advice on placing longer recipes late in the chain." },
] as const;

export const runes = {
  cold: { name: "Cold Rune", recipient: "Monsters gain", effect: "Extra Cold Damage", tone: "cold", art: "/reference/expedition/cold-rune.svg" },
  opulent: { name: "Opulent Rune", recipient: "Monsters gain", effect: "Increased Monster Rarity", tone: "opulent", art: "/reference/expedition/opulent-rune.svg" },
  moon: { name: "Moon Rune", recipient: "Remnant gains", effect: "Conjures moon beams", tone: "moon", art: "/reference/expedition/moon-rune.svg" },
} as const;

export const remnantExample = [
  { id: "cold", rune: "cold" },
  { id: "opulent", rune: "opulent" },
  { id: "moon", rune: "moon" },
] as const;

export type RuneId = keyof typeof runes;

export const runeTiers = [
  { grade: "SS", label: "Build the route around it", runes: [
    { name: "Opulent", effect: "Increases monster rarity." },
  ] },
  { grade: "S", label: "Strong early picks", runes: [
    { name: "Power", effect: "Empowers the other runic modifiers." },
    { name: "Death", effect: "Slain monsters can merge into stronger ones." },
    { name: "Bond", effect: "More rare monsters with extra mods. Rares can pass a mod on death." },
  ] },
  { grade: "A", label: "Worth spreading when safe", runes: [
    { name: "Time", effect: "Slain monsters can return at a higher rarity." },
    { name: "Oath", effect: "Can spawn an enemy that calls in allies." },
    { name: "Rebirth", effect: "Monsters can revive after death." },
  ] },
  { grade: "B", label: "Lower propagation priority", runes: [
    { name: "Other purple runes", effect: "Judge the individual modifier and recipe reward." },
  ] },
  { grade: "C", label: "Usually leave for later", runes: [
    { name: "Other blue runes", effect: "Check how the modifier affects your build before spreading it." },
  ] },
] as const;

export const expeditionTerms = {
  runeshape: {
    label: "Runeshape",
    definition: "A sequence of inscriptions on a Verisium Remnant. Its order determines when effects are introduced across the Remnant’s waves.",
    href: "#wave-order",
    link: "See wave order",
  },
  runic: {
    label: "Runic Modifier",
    definition: "An effect granted by a rune. The highlighted slot in the recipe determines which rune can pass to later encounters.",
    href: "#remnant-order",
    link: "See rune priorities",
  },
  logbook: {
    label: "Expedition Logbook",
    definition: "An item used on the Atlas to reveal an Ocean Biome. Grand Expeditions can appear there with more explosives and special Remnants.",
    href: "#rewards",
    link: "See Logbooks and rewards",
  },
} as const;
