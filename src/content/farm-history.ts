import type { FarmGuide } from "@/src/content/farms";
import historical from "@/src/content/farms-055.json";

export const farmArchivePath = "/farms/archive";
export const historicalFarmRevision = {
  key: "0.5.5",
  label: "Editorial snapshot · 76707f9",
  date: "2026-11-28",
} as const;

export const historicalFarmGuides = historical.guides as FarmGuide[];
export const archivedFarmSearchGuides = historicalFarmGuides.map(guide => ({
  ...guide, path: `${farmArchivePath}/${historicalFarmRevision.key}/${guide.slug}`,
}));
