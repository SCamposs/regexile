import { z } from "zod";
import type { PobAttributes, PobBuild, PobContext, PobLoadout, PobTree } from "./types";
import { elements, type Xml } from "./xml";
import ids from "./planner-ids.json";

type Sets = Pick<PobBuild, "trees" | "itemSets" | "skillSets" | "configSets">;
type SetRef = { id: string; title: string };
const setFields = ["treeId", "itemSetId", "skillSetId", "configSetId"] as const;
const id = z.string().min(1).max(128).nullable();
export const contextSchema = z.strictObject({
  treeId: id, itemSetId: id, skillSetId: id, configSetId: id, mainSkillId: id, loadoutId: id,
  weaponSet: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable(),
});

function references(data: Sets) {
  return { treeId: data.trees, itemSetId: data.itemSets, skillSetId: data.skillSets, configSetId: data.configSets };
}

function links(title: string) {
  if (title.length > 1024) throw new Error("Set titles must be at most 1024 characters.");
  const tokens = title.match(/\{([a-zA-Z0-9,]+)\}/)?.[1].split(",").filter(Boolean) ?? [];
  if (tokens.length > 100 || tokens.some(token => token.length > 128)) throw new Error("Too many or oversized PoB2 loadout links.");
  return tokens;
}

function hasSet(sets: SetRef[], ref: string | null | undefined) {
  return !!ref && sets.some(item => item.id === ref);
}

function matches(loadout: PobLoadout, context: PobContext) {
  return setFields.every(key => loadout[key] === context[key]);
}

export function linkedLoadouts(data: Sets, container: Xml | undefined, warnings: string[]): PobLoadout[] {
  const refs = references(data);
  const result: PobLoadout[] = [];
  const seen = new Set<string>();
  const add = (link: string, title: string, context: Pick<PobContext, typeof setFields[number]>) => {
    if (result.length >= 256 || link.length > 128 || !link || seen.has(link)) {
      throw new Error("Missing, excessive or duplicate loadout IDs. Correct the links in PoB2.");
    }
    seen.add(link);
    result.push({
      id: link, title, loadoutId: link, ...context,
      weaponSet: data.itemSets.find(set => set.id === context.itemSetId)?.weaponSet ?? null,
      mainSkillId: null,
    });
  };
  // Some external exporters provide explicit IDs. Never overwrite them with inferred links.
  if (container) {
    for (const { attrs } of elements(container, "Loadout")) {
      const context = {
        treeId: attrs.treeId || attrs.specId || null,
        itemSetId: attrs.itemSetId || null,
        skillSetId: attrs.skillSetId || null,
        configSetId: attrs.configSetId || null,
      };
      if (setFields.some(key => context[key] !== null && !hasSet(refs[key], context[key]))) {
        warnings.push("An explicit loadout has unresolved IDs. Check the original file.");
        continue;
      }
      add(attrs.id || "", attrs.title || attrs.name || attrs.id, context);
    }
    return result;
  }

  // PoB2 SyncLoadouts stores explicit links as {A,B} tokens in set titles.
  // A set shared by every loadout is represented once. Titles alone are never keys.
  const linkedId = (sets: SetRef[]) => {
    const index = new Map<string, string | null>();
    for (const set of sets) for (const token of links(set.title)) {
      index.set(token, index.has(token) ? null : set.id);
    }
    return (token: string) => sets.length === 1 ? sets[0].id : index.get(token) ?? null;
  };
  const spec = linkedId(data.trees);
  const item = linkedId(data.itemSets);
  const skill = linkedId(data.skillSets);
  const config = linkedId(data.configSets);
  let warned = false;
  for (const tree of data.trees) {
    for (const token of new Set(links(tree.title))) {
      const context = {
        treeId: tree.id,
        itemSetId: item(token),
        skillSetId: skill(token),
        configSetId: config(token),
      };
      if (spec(token) !== tree.id || !context.itemSetId || !context.skillSetId || (data.configSets.length && !context.configSetId)) {
        if (!warned) warnings.push("Incomplete or ambiguous loadout links were skipped. Select each set manually.");
        warned = true;
        continue;
      }
      add(token, tree.title.replace(/\{[a-zA-Z0-9,]+\}/, "").trim() || "Default", context);
    }
  }
  return result;
}

export function contextFromImport(
  data: Sets, loadouts: PobLoadout[], requested: Partial<PobContext>, warnings: string[],
): PobContext {
  const refs = references(data);
  const active: PobContext = {
    treeId: null, itemSetId: null, skillSetId: null, configSetId: null,
    mainSkillId: null, loadoutId: null, weaponSet: null,
  };
  const linked = loadouts.find(l => l.id === requested.loadoutId);
  for (const key of setFields) {
    const ref = requested[key] || linked?.[key];
    const list = refs[key];
    if (hasSet(list, ref)) active[key] = ref!;
    else if (!ref && list.length === 1) active[key] = list[0].id;
  }
  const compatible = loadouts.filter(l => matches(l, active));
  if (requested.loadoutId) {
    if (linked && matches(linked, active)) active.loadoutId = linked.id;
    else warnings.push("Active loadout is missing or conflicts with the saved set IDs. Review the selected context.");
  } else if (compatible.length === 1) active.loadoutId = compatible[0].id;
  active.weaponSet = data.itemSets.find(s => s.id === active.itemSetId)?.weaponSet ?? null;
  const groups = data.skillSets.find(s => s.id === active.skillSetId)?.groups;
  if (groups?.some(g => g.id === requested.mainSkillId)) active.mainSkillId = requested.mainSkillId!;
  return active;
}

export function contextWarnings(data: Sets, active: PobContext, hadCache: boolean, changed: boolean) {
  const titles = { treeId: "passive tree", itemSetId: "item set", skillSetId: "skill set", configSetId: "configuration set" };
  const refs = references(data);
  const warnings: string[] = [];
  for (const key of setFields) {
    const list = refs[key];
    if (!active[key] && (key !== "configSetId" || list.length)) {
      warnings.push(list.length ? `Choose a valid ${titles[key]} before using this context.` : `Missing ${titles[key]} in this export.`);
    }
  }
  const tree=data.trees.find(t=>t.id===active.treeId);
  if(tree) {
    const allocated=new Set(tree.nodes);
    if(Object.values(tree.weapons).some(list=>list.some(id=>!allocated.has(id))))
      warnings.push("Some weapon assignments are outside the allocated node list. Inspect granted or missing nodes in PoB2.");
  }
  if (!active.mainSkillId) warnings.push("Choose a main skill group before simulating damage.");
  if (!active.weaponSet && data.itemSets.some(set => set.slots.some(s => s.weaponSet))) {
    warnings.push("Choose a weapon set before comparing weapons.");
  }
  if (hadCache) warnings.push(changed
    ? "Imported statistics were discarded because the selected context changed."
    : "Imported statistics are a saved cache. Recalculate in PoB2 before relying on them.");
  return warnings;
}

const classes: Record<string, string> = ids.classes;
const ascendancies: Record<string, { className: string; name: string }> = ids.ascendancies;

// PoB2 loads the active spec's internal IDs. Build labels can describe an older selection.
export function treeCharacter(tree: PobTree | undefined, fallback?: PobAttributes) {
  const attrs = tree?.version === "1_0" ? tree.attributes : {};
  const className = attrs.classInternalId === undefined ? fallback?.className || null :
    Object.hasOwn(classes, attrs.classInternalId) ? classes[attrs.classInternalId] : null;
  const asc = Object.hasOwn(ascendancies, attrs.ascendancyInternalId) ? ascendancies[attrs.ascendancyInternalId] : null;
  const ascendancy = attrs.ascendancyInternalId === undefined && fallback?.className === className
    ? fallback.ascendClassName && fallback.ascendClassName !== "None" ? fallback.ascendClassName : null
    : asc && asc.className === className ? asc.name : null;
  return { className, ascendancy };
}

export function selectContext(build: PobBuild, selection: Partial<PobContext>): PobBuild {
  const parsed = contextSchema.partial().safeParse(selection);
  if (!parsed.success) throw new Error("Invalid PoB2 context. Select IDs from this build.");
  const active = { ...build.active };
  const loadout = build.loadouts.find(entry => entry.id === selection.loadoutId);
  if (selection.loadoutId && !loadout) throw new Error("Unknown loadout. Select a loadout from this build.");
  if (loadout) {
    for (const key of setFields) {
      if (selection[key] !== undefined && selection[key] !== loadout[key]) {
        throw new Error("Conflicting loadout links. Clear the loadout to select individual sets.");
      }
      active[key] = loadout[key];
    }
  }
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value !== undefined) Object.assign(active, { [key]: value });
  }
  const refs = references(build);
  for (const key of setFields) {
    if (active[key] && !hasSet(refs[key], active[key])) throw new Error("Unknown set. Choose one from the current build.");
  }
  if (active.itemSetId !== build.active.itemSetId && selection.weaponSet === undefined) {
    active.weaponSet = build.itemSets.find(s => s.id === active.itemSetId)?.weaponSet ?? null;
  }
  if (active.skillSetId !== build.active.skillSetId && selection.mainSkillId === undefined) {
    active.mainSkillId = active.skillSetId === build.importedContext.skillSetId ? build.importedContext.mainSkillId : null;
  }
  const skillSet = build.skillSets.find(s => s.id === active.skillSetId);
  if (active.mainSkillId && !skillSet?.groups.some(g => g.id === active.mainSkillId)) {
    throw new Error("The main skill group is not in the chosen skill set.");
  }
  if (!build.loadouts.some(l => l.id === active.loadoutId && matches(l, active))) active.loadoutId = null;
  const changed = Object.keys(active).some(key =>
    active[key as keyof PobContext] !== build.importedContext[key as keyof PobContext]);
  const tree = build.trees.find(tree => tree.id === active.treeId);
  const character = treeCharacter(tree, active.treeId === build.importedContext.treeId ? build.attributes : undefined);
  return {
    ...build, active, ...character,
    warnings: [...build.importWarnings, ...contextWarnings(build, active, !!build.importedStats.length, changed)],
    importedStats: changed ? [] : build.importedStats,
  };
}
