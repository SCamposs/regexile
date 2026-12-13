export type PobAttributes = Record<string, string>;
export type WeaponSet = 1 | 2 | 3;

export interface PobContext {
  loadoutId: string | null;
  itemSetId: string | null;
  skillSetId: string | null;
  treeId: string | null;
  configSetId: string | null;
  mainSkillId: string | null;
  weaponSet: WeaponSet | null;
}

interface NamedSet {
  id: string;
  title: string;
}

export interface PobLoadout extends NamedSet, PobContext {}

export interface PobItem {
  id: string;
  raw: string;
  attributes: PobAttributes;
  modRanges: PobAttributes[];
}

export interface PobItemSet extends NamedSet {
  weaponSet: WeaponSet | null;
  slots: { name: string; itemId: string | null; weaponSet: WeaponSet | null; attributes: PobAttributes }[];
  runes: PobAttributes[];
}

export interface PobGem {
  name: string;
  gemId: string | null;
  level: number | null;
  quality: number | null;
  enabled: boolean;
  attributes: PobAttributes;
  statSets: PobAttributes[];
}

export interface PobSkillGroup {
  id: string;
  label: string;
  enabled: boolean;
  weaponSets: WeaponSet[];
  mainActiveSkill: number | null;
  gems: PobGem[];
  attributes: PobAttributes;
}

export interface PobSkillSet extends NamedSet {
  groups: PobSkillGroup[];
  removedGroups: PobSkillGroup[];
}

export interface PobTree extends NamedSet {
  version: string | null;
  nodes: number[];
  weapons: Record<WeaponSet, number[]>;
  jewels: { nodeId: number; itemId: string }[];
  overrides: PobAttributes[];
  attributes: PobAttributes;
}

export interface PobConfigSet extends NamedSet {
  inputs: PobAttributes[];
  placeholders: PobAttributes[];
  customModifiers: { title: string; enabled: boolean; text: string }[];
}

export interface PobBuild {
  game: "poe2";
  source: "xml" | "code";
  original: string;
  targetVersion: string | null;
  className: string | null;
  ascendancy: string | null;
  level: number | null;
  attributes: PobAttributes;
  importAttributes: PobAttributes;
  importWarnings: string[];
  warnings: string[];
  active: PobContext;
  importedContext: PobContext;
  items: PobItem[];
  itemSets: PobItemSet[];
  skillSets: PobSkillSet[];
  trees: PobTree[];
  configSets: PobConfigSet[];
  loadouts: PobLoadout[];
  importedStats: PobAttributes[];
}

export interface PobEquipment {
  slot: string;
  itemId: string;
  raw: string;
}

export type PobSwap = Pick<PobEquipment, "slot" | "raw">;

export interface PobDiff {
  equipment: string[];
  skills: string[];
  tree: string[];
  configuration: string[];
}

export interface BuildExport {
  content: string;
  included: string[];
  omitted: string[];
}
