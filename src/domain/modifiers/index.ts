import reference from "./reference.json";

export const modifierEvidence = {
  game: "PoE2",
  language: "en",
  patch: "1.0.0",
  revision: "RePoE 1.0.0.2.4",
  reviewed: "2026-12-12",
  source: "https://github.com/repoe-fork/poe2/tree/9f756c1867074254dee86eeb2b1c000653d588ba/data",
  note: "Natural rolls on standard bases. Tiers follow PoB2 ordering. Life ranges use 1.0 data and differ from PoB2 0.25.0. A Divine Orb rerolls within a tier.",
} as const;

export type ModifierReference = {
  id: string;
  affix: string;
  level: number;
  tier: string;
  range: string;
  method: string;
};

export function modifierReference(base: string | null, itemLevel: number | null): ModifierReference[] {
  if (!base || itemLevel === null || !Number.isSafeInteger(itemLevel) || itemLevel < 1 || itemLevel > 100) return [];
  const name = base.trim().toLowerCase();
  for (const { levels, rows } of Object.values(reference)) {
    const found = Object.entries(levels).find(([key]) => key.toLowerCase() === name);
    if (found && itemLevel >= found[1]) {
      return rows.filter(row => row.level <= itemLevel).map(row => ({ ...row }));
    }
  }
  return [];
}
