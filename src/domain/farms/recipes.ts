import { z } from "zod";
import { technicalFarmRevision, technicalFarms } from "@/src/content/farm-archive";
import { ritualGuide, ritualV2Sources } from "@/src/content/ritual";
import { ritualEconomyFilter, ritualRevision, ritualTributeRevision, ritualRouteRevision } from "./ritual";

// One paste per field. Preserve raw whitespace for the user's saved session.
const itemText = z.string().max(8192).refine(
  (s) => s.length <= 8192 && new TextEncoder().encode(s).length <= 8192,
  "Use at most 8 KiB per item.",
);
const identifier = z.string().regex(/^[a-z0-9-]{1,96}$/);
export const farmInputSchema = z.strictObject({
  tablets: z.array(itemText).max(4),
  waystone: itemText,
  slots: z.int().min(0).max(4).optional(),
  extraRequirements: z.array(identifier).max(24).optional(),
  ritualVariant: z.enum(["tribute", "standard", "city"]).optional(),
});
export type FarmInput = z.infer<typeof farmInputSchema>;

const step = z.strictObject({ id: identifier, label: z.string().min(1).max(240) });
const requirement = step.extend({
  required: z.boolean(),
  scope: z.enum(["tablet", "waystone"]),
  detail: z.string().max(640),
  entryIds: z.array(identifier).max(16),
});
export const farmRecipeSchema = z.strictObject({
  slug: identifier,
  version: z.string().min(1).max(96),
  title: z.string().min(1).max(180),
  sources: z.array(z.strictObject({
    name: z.string().min(1).max(240),
    url: z.url({ protocol: /^https$/ }).max(512),
    verifiedAt: z.iso.date(),
  })).min(1).max(32),
  requirements: z.array(requirement).min(1).max(32),
  preparation: z.array(step).min(1).max(32),
  execution: z.array(step).min(1).max(32),
});
export type FarmRecipe = z.infer<typeof farmRecipeSchema>;
export type FarmRequirement = z.infer<typeof requirement>;

function tablet(id: string, label: string, detail: string, entryIds: string[], required = true): FarmRequirement {
  return { id, label, detail, entryIds, required, scope: "tablet" };
}

const tier: FarmRequirement = {
  id: "tier", label: "Tier 15 or 16", required: true, scope: "waystone", entryIds: [],
  detail: "The route targets T15–16. Confirm active slots separately in the Map Device.",
};
const random = tablet("random", "One extra map modifier on each Tablet",
  "The current suffix adds one random modifier. Legacy +2 rolls cannot stand in for it.",
  ["general-one-random-modifier"]);
const definitions: Record<string, { firstRunStep: string; requirements: FarmRequirement[] }> = {
  ritual: {
    firstRunStep: "start",
    requirements: [
      tier,
      tablet("ritual", "Three Ritual Tablets", "Two rare bases and one Freedom of Faith.", []),
      tablet("freedom", "One Freedom of Faith", "Reserve a separate slot for the unique that doubles rerolls.", []),
      tablet("rerolls", "Extra rerolls", "Look for one to three additional rolls on a rare Tablet.", ["ritual-reroll-favours"]),
      tablet("defer", "Reduced deferral cost", "Check the cost at the altar even when the Tablet shows a reduction.", ["ritual-reduced-defer-cost"]),
      tablet("omens", "Omen chance", "One source of increased chance to see Omens in Favours.", ["ritual-omen-chance"]),
      tablet("economy", "Reduced reroll cost", "Optional when Tribute limits your rerolls.", ["ritual-reduced-reroll-cost"], false),
      { id: "density", label: "Pack Size and Monster Rarity ≥ 25% each", required: false, scope: "waystone",
        entryIds: ["maps-ritual-pack-size-monster-rarity-25"], detail: "Optional density targets on the same Waystone." },
    ],
  },
  catalyst: {
    firstRunStep: "run",
    requirements: [
      tier,
      tablet("breach", "Three Breach Tablets", "Use owned or inexpensive Tablets for this transit setup.", []),
      tablet("hiveblood", "Hiveblood quantity on each Tablet", "Any roll from 30% to 60% qualifies.", ["breach-hiveblood"]),
      tablet("wombgifts", "Wombgift quantity on each Tablet", "Look for 30–60% increased quantity. A higher-level chance alone is insufficient.", ["breach-wombgifts", "breach-hiveblood-wombgifts"]),
    ],
  },
  "abyss-rares": {
    firstRunStep: "pits",
    requirements: [
      tier,
      tablet("abyss", "Three Abyss Tablets", "Keep one Abyss-specific suffix beside the general suffix on each.", []),
      random,
      tablet("pit", "Effectiveness per closed Pit", "Cover once across your Tablets. The line has its own 100% cap.", ["abyss-closed-pit-effectiveness"]),
      tablet("four", "Chance for four additional Abysses", "Check the chance line, not a promised number of Abysses.", ["abyss-four-additional"]),
      tablet("abyssal", "Abyssal Modifiers chance", "Cover once across the set.", ["abyss-abyssal-modifiers"]),
      { id: "rarity", label: "Item and Monster Rarity ≥ 40% each", required: false, scope: "waystone",
        entryIds: ["maps-abyss-rares-item-monster-rarity-40"], detail: "Optional targets for a stronger Waystone." },
      { id: "corrupt", label: "Corrupted Waystone", required: false, scope: "waystone", entryIds: [],
        detail: "Choose this for Jado’s Unexpected Missions and recheck the resulting map." },
    ],
  },
  "fractured-orb": {
    firstRunStep: "wisps",
    requirements: [
      tier,
      random,
      tablet("wildwood", "Three Ritual Tablets", "For testing only if Wildwood access is confirmed in your league. No Wisp multiplier is assumed.", ["fractured-orb-strong-ritual-tablet-current"], false),
    ],
  },
};

export const farmRecipes: FarmRecipe[] = technicalFarms.map(({ guide }) => {
  const { firstRunStep, requirements } = definitions[guide.slug];
  const split = guide.flow.findIndex(({ id }) => id === firstRunStep);
  if (split <= 0) throw new Error(`Missing execution step for ${guide.slug}`);
  return farmRecipeSchema.parse({
    slug: guide.slug,
    version: technicalFarmRevision,
    title: guide.title,
    sources: guide.sources,
    requirements,
    preparation: guide.flow.slice(0, split),
    execution: guide.flow.slice(split),
  });
});
const ritualV2Recipe = farmRecipeSchema.parse({
  slug: ritualGuide.slug,
  version: ritualRevision,
  title: ritualGuide.title,
  sources: ritualV2Sources,
  requirements: [
    tier,
    tablet("reroll-engine", "Reroll Engine", "Rare Ritual Tablet with additional rerolls and reduced deferral cost.", ["ritual-rerolls-deferral"]),
    tablet("omen-engine", "Omen Engine", "Rare Ritual Tablet with Omen chance and reduced deferral cost.", ["ritual-omen-deferral"]),
    tablet("city-engine", "Additional Omen Engine", "City only. Use Omen chance with deferral reduction or, if the other two cover deferral, reduced reroll cost.", ["ritual-omen-deferral", ritualEconomyFilter]),
    tablet("freedom", "Freedom of Faith", "Use the unique Ritual Tablet. Prefer the 10% Tribute penalty.", []),
    { id: "density", label: "Pack Size and Monster Rarity ≥ 25% each", required: false, scope: "waystone",
      entryIds: ["maps-ritual-pack-size-monster-rarity-25"], detail: "Optional density targets on the same Waystone." },
  ],
  preparation: ritualGuide.flow.slice(0, 3),
  execution: ritualGuide.flow.slice(3),
});
const tributeRecipe = farmRecipeSchema.parse({
  ...ritualV2Recipe,
  version: ritualTributeRevision,
  sources: ritualGuide.sources,
  requirements: [
    ...ritualV2Recipe.requirements,
    tablet("tribute-engine", "Tribute Engine", "Rare Ritual Tablet with reduced reroll and deferral costs.", ["ritual-tribute-deferral"]),
    { id: "tribute-pack-size", label: "Pack Size ≥ 30%", required: false, scope: "waystone",
      entryIds: ["maps-ritual-pack-size-30"], detail: "Recommended for Tribute Economy." },
    { id: "corrupt", label: "Corrupted Waystone", required: false, scope: "waystone",
      entryIds: [], detail: "Recommended for Tribute Economy. Confirm six modifiers and usable rolls separately." },
  ],
});
farmRecipes.push(ritualV2Recipe, tributeRecipe, farmRecipeSchema.parse({
  ...tributeRecipe, version: ritualRouteRevision,
  requirements: tributeRecipe.requirements.map(row => {
    if (row.id === "tier") return { ...row, required: false, label: "Tier 15 or higher", detail: "Recommended. Count six explicit modifiers manually for three active Tablets." };
    if (row.id === "corrupt") return { ...row, label: "Corrupted Waystone", detail: "Only for Unexpected Missions. Recheck map difficulty." };
    if (row.id === "tribute-pack-size") return { ...row, detail: "Recommended density target, with or without corruption." };
    return row;
  }),
  preparation: tributeRecipe.preparation.map(step => step.id === "waystone"
    ? { ...step, label: "Check six explicit modifiers for three Tablets or confirm four active slots in eligible Cities" } : step),
  execution: tributeRecipe.execution.map(step => step.id === "altars"
    ? { ...step, label: "Check the map number within this Head, choose the first altar and clear all altars" } : step),
}));
export const getFarmRecipe = (slug: string, version = technicalFarmRevision) =>
  farmRecipes.find((recipe) => recipe.slug === slug && recipe.version === version);
export const getCurrentFarmRecipe = (slug: string) => getFarmRecipe(slug, slug === ritualGuide.slug ? ritualRouteRevision : undefined);

function records(recipe: FarmRecipe) {
  const rows = new Map<string, { label: string; detail?: string }>();
  rows.set("title", { label: recipe.title });
  rows.set("version", { label: "Recipe revision", detail: recipe.version });
  for (const r of recipe.requirements) {
    rows.set("requirement:" + r.id, {
      label: r.label,
      detail: [r.scope, r.required ? "required" : "optional", r.detail, ...r.entryIds].join(" · "),
    });
  }
  for (const section of ["preparation", "execution"] as const) {
    recipe[section].forEach((step, i) => {
      rows.set(section + ":" + step.id, { label: step.label, detail: "step " + (i + 1) });
    });
  }
  for (const s of recipe.sources) rows.set("source:" + s.url, { label: s.name, detail: s.verifiedAt });
  return rows;
}

export function compareRecipes(previous: FarmRecipe, current: FarmRecipe) {
  if (previous.slug !== current.slug) throw new Error("Compare revisions of the same farm.");
  const before = records(farmRecipeSchema.parse(previous));
  const after = records(farmRecipeSchema.parse(current));
  return {
    added: [...after].filter(([id]) => !before.has(id)).map(([, row]) => row.label),
    removed: [...before].filter(([id]) => !after.has(id)).map(([, row]) => row.label),
    changed: [...after].flatMap(([id, row]) => {
      const old = before.get(id);
      if (!old) return [];
      if (old.label !== row.label) return [`${old.label} → ${row.label}`];
      if (old.detail !== row.detail) return [`${row.label} · ${old.detail} → ${row.detail}`];
      return [];
    }),
  };
}
