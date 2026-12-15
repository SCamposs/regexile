import type { FarmGuide } from "@/src/content/farms";
import type { RegexEntry, RegexSection } from "@/src/content/regex";
import historical from "@/src/content/farms-055.json";
import technical from "@/src/content/farms-100.json";
import { farmArchivePath, historicalFarmGuides, historicalFarmRevision } from "@/src/content/farm-history";

export { farmArchivePath } from "@/src/content/farm-history";
export const technicalFarmRevision = "poe2-1.0.0-en-2026-12-12.2";

const technicalRevision = {
  key: "1.0.0",
  label: technicalFarmRevision,
  date: "2026-12-12",
  dataset: technical.filterEvidence.tablet.revision,
  hotfix: 5,
  inGame: "pending",
  profitability: "untested",
} as const;

export type FarmArchiveRevision = typeof historicalFarmRevision | typeof technicalRevision;

export type ArchivedFarm = {
  guide: FarmGuide;
  path: string;
  revision: FarmArchiveRevision;
  inGame: string;
  profitability?: string;
};

function archive(guides: FarmGuide[], revision: FarmArchiveRevision): ArchivedFarm[] {
  return guides.map(guide => ({
    guide,
    path: `${farmArchivePath}/${revision.key}/${guide.slug}`,
    revision,
    inGame: revision.key === "0.5.5" && guide.slug === "fractured-orb"
      ? "Run reported in guide · validation patch and date not recorded"
      : "In-game validation not recorded",
    profitability: revision.key === "1.0.0" ? "Profitability untested" : undefined,
  }));
}

export const historicalFarms = archive(historicalFarmGuides, historicalFarmRevision);
export const technicalFarms = archive(technical.guides as FarmGuide[], technicalRevision);
export const archivedFarms = [...historicalFarms, ...technicalFarms];

// Adapt the old verification vocabulary for today's renderer. The snapshot
// retains the original status, which never recorded a test in the game client.
const historicalFilters: RegexEntry[] = historical.filters.map(entry => ({
  ...entry,
  variant: entry.variant as RegexEntry["variant"],
  verification: "needs-verification",
  validatedAgainst: null,
  clientTested: false,
}));
export const technicalFarmRegexSections = technical.regexSections as RegexSection[];
export const technicalFarmFilterEvidence = technical.filterEvidence;
export const technicalFarmWaystoneRequirements = technical.waystoneRequirements;
const filters = {
  "0.5.5": new Map(historicalFilters.map(entry => [entry.id, entry])),
  "1.0.0": new Map(technicalFarmRegexSections.flatMap(section => section.entries).map(entry => [entry.id, entry])),
};

export function findArchivedFarm(revision: string, slug: string) {
  return archivedFarms.find(farm => farm.revision.key === revision && farm.guide.slug === slug);
}

export function getArchiveFilter(revision: FarmArchiveRevision["key"], id: string) {
  return filters[revision].get(id);
}

export function getTechnicalFarmFilter(id: string) {
  return getArchiveFilter("1.0.0", id);
}
