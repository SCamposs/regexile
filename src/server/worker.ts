import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { PobBuild, PobSkillGroup, PobSwap, PobTree } from "@/src/domain/pob";
import { engineProjection } from "@/src/domain/pob/export-pob";
import { allocations, effectiveAllocation } from "@/src/domain/pob/passive-data";

const webRelease = { version: "0.25.0", revision: "9a094f80853e72e5ca4a71530363dd5ea478dcb0" } as const;
const desktopRelease = { version: "0.28.0", revision: "e149e23ace8f0af29a50b385d0703c28b3b74701" } as const;
function runtimePaths() {
  const supplied = process.env.REGEXILE_ENGINE_ROOT;
  const root = resolve(supplied || ".local/engine");
  return {
    host: resolve(root, process.platform === "linux" ? "regexile-engine" : "host.exe"),
    script: supplied ? resolve(root, "calculate.lua") : resolve("scripts/engine/calculate.lua"),
    cwd: resolve(root, "src"),
    marker: supplied ? resolve(root, "runtime.json") : null,
    release: supplied ? desktopRelease : webRelease,
  };
}

const recommendation = z.strictObject({
  nodeId: z.int().positive(), path: z.array(z.int().positive()).min(2).max(6),
  points: z.int().min(1).max(5), changes: z.record(z.string(), z.number()), attributes: z.array(z.int().positive()).max(5),
  metric: z.enum(["TotalDPS", "AverageHit", "TotalEHP", "Life"]),
  percent: z.number(), percentPerPoint: z.number(), dpsPercent: z.number().optional(), dpsPercentPerPoint: z.number().optional(),
});
export type PassiveRecommendation = z.infer<typeof recommendation>;
type PassiveRequest = {
  budget: number;
  objective: "damage" | "defence";
  travelAttribute: "Strength" | "Dexterity" | "Intelligence";
};
const output = z.strictObject({
  effects: z.array(z.strictObject({
    index:z.int().positive(), id:z.string(), name:z.string(),
    supports:z.array(z.strictObject({socket:z.int().positive(),name:z.string()})),
  })),
  skill: z.string(), itemSetId: z.string(), skillSetId: z.string(), treeId: z.string(), configSetId: z.string(),
  mainSkillId: z.string(), weaponSet: z.int(), selectedWeaponSet: z.int(), metrics: z.record(z.string(), z.number()),
  originalGroup: z.int().positive().optional(),
  sourceIndex: z.int(), mainActiveSkill: z.int(), effectId: z.string(), gemId: z.string(), variantId: z.string(),
  level: z.int(), classInternalId: z.string(), ascendancyInternalId: z.string(),
  passives: z.array(z.strictObject({ id: z.int(), weapon: z.int(), variant: z.int().optional() })),
  unresolvedPassives: z.array(z.int().positive()),
  gems: z.array(z.strictObject({
    gemId: z.string(), variantId: z.string(), effectId: z.string(),
    level: z.int(), quality: z.int(), enabled: z.boolean(), support: z.boolean(), applied: z.boolean(),
    grantedItemId: z.string().optional(), grantedSlot: z.string().optional(),
  })),
  gear: z.array(z.strictObject({ slot: z.string(), itemId: z.string(), partial: z.boolean(), nodeId: z.int().optional() })),
  recommendations: z.strictObject({
    examined: z.int().min(0).max(96), eligible: z.int().min(0),
    paths: z.array(recommendation).max(8),
  }).optional(),
});
type Result = z.infer<typeof output>;
type Projection = ReturnType<typeof engineProjection>;
const cache = new Map<string, Result>();
let busy = false;

export function engineInfo(): { name: string; version: string; revision: string; available: boolean } {
  const { host, script, cwd, marker, release } = runtimePaths();
  const runtime = [host, script, resolve(cwd, "HeadlessWrapper.lua")];
  if (process.platform === "win32") {
    runtime.push(resolve(cwd, "../runtime/lua51.dll"), resolve(cwd, "../runtime/lua-utf8.dll"));
  }
  const supported = process.platform === "win32" ||
    (process.platform === "linux" && process.arch === "x64" && release === desktopRelease);
  function matchesRelease() {
    if (!marker) return true;
    try {
      const actual = JSON.parse(readFileSync(marker, "utf8"));
      return actual?.version === release.version && actual?.revision === release.revision;
    } catch { return false; }
  }
  return { name: "Path of Building 2", ...release, available: supported &&
    !process.env.VERCEL && process.env.REGEXILE_ENGINE !== "off" && runtime.every(file => existsSync(file)) && matchesRelease() };
}

function evaluate(xml: string, tree: PobTree, signal?: AbortSignal, passives?: PassiveRequest, replacements?: string[]) {
  if (signal?.aborted) throw new Error("Calculation cancelled.");
  const {host, script, cwd, release} = runtimePaths();
  const check = `REGEXILE_TREE_CHECK:${tree.nodes.join(",")}\n`;
  const gear = replacements ? `REGEXILE_GEAR:${replacements.join(",")}\n` : "";
  const input = check + gear + (passives ? `REGEXILE_PASSIVES:${passives.budget}:${passives.objective}:${passives.travelAttribute}\n${xml}` : xml);
  const key = createHash("sha256").update(release.revision).update(host).update(input).digest("hex");
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const limit = Number(process.env.REGEXILE_ENGINE_TIMEOUT_MS);
  // Each desktop comparison can require two cold starts of the embedded runtime.
  const timeout = Number.isInteger(limit) && limit > 0 && limit <= 60_000 ? limit :
    passives || release === desktopRelease ? 45_000 : 15_000;
  return new Promise<Result>((accept, reject) => {
    const worker = execFile(host, [script], {
      cwd, timeout, maxBuffer: 128 * 1024, encoding: "utf8", windowsHide: true, signal,
      env: { SystemRoot: process.env.SystemRoot, NODE_ENV: "production" },
    }, (error, stdout) => {
      if (signal?.aborted) return reject(new Error("Calculation cancelled."));
      if (error) return reject(new Error(error.killed ? "PoB2 calculation timed out." :
        "PoB2 could not load this build. Verify the XML, item bases and engine setup."));
      try {
        const result = output.parse(JSON.parse(stdout));
        if (cache.size >= 32) cache.delete(cache.keys().next().value!);
        cache.set(key, result);
        accept(result);
      } catch { reject(new Error("No valid PoB2 calculation returned.")); }
    });
    worker.stdin?.on("error", () => {}).end(input);
  });
}

function validateTree(result: Result, tree: PobTree, unmodelled?: Set<string>, allowUnresolvedPassives = false) {
  const { classInternalId, ascendancyInternalId } = tree.attributes;
  if ((classInternalId !== undefined && result.classInternalId !== classInternalId) ||
      (ascendancyInternalId !== undefined && result.ascendancyInternalId !== ascendancyInternalId)) {
    throw new Error("PoB2 selected a different class or ascendancy. Check the active tree.");
  }
  const expected = allocations(tree);
  const unresolved = new Set(result.unresolvedPassives);
  if (allowUnresolvedPassives) for (const id of unresolved) {
    // The engine confirmed these IDs do not exist in its loaded spec, even if the
    // imported snapshot includes a variant on one of them. Keep the estimate partial.
    if (expected.get(id) === 0 && !tree.jewels.some(socket => socket.nodeId === id)) expected.delete(id);
  }
  const actualNodes = new Map(result.passives.map(node => [node.id, node]));
  const missing = [...expected.keys()].filter(id => !actualNodes.has(id));
  const extra = result.passives.filter(node => !expected.has(node.id)).map(node => node.id);
  const reassigned = result.passives.filter(node => expected.has(node.id) && expected.get(node.id) !== node.weapon).map(node => node.id);
  // A recognized reward ID is insufficient if PoB2 discarded its chosen effect.
  const variants = tree.overrides.filter(entry => entry.type === "VariantOverride" && expected.has(Number(entry.nodeId))
    && actualNodes.get(Number(entry.nodeId))?.variant !== Number(entry.effectId)).map(entry => Number(entry.nodeId));
  if (expected.size !== result.passives.length || missing.length || extra.length || reassigned.length || variants.length) {
    const describe = (label: string, ids: number[]) => ids.length ?
      `${label} (${ids.length}): ${ids.sort((a,b) => a-b).slice(0, 8).map(id => "#" + id).join(", ")}${ids.length > 8 ? "…" : ""}` : "";
    const details = [
      describe("unknown to engine", missing.filter(id => unresolved.has(id))),
      describe("dropped", missing.filter(id => !unresolved.has(id))),
      describe("added", extra), describe("weapon set changed", reassigned), describe("variant changed", variants),
    ].filter(Boolean).join(". ");
    throw new Error(`PoB2 ${engineInfo().version} changed passive nodes. ${details}. Re-import the active tree before comparing.`);
  }
  const jewels = new Map(result.gear.filter(slot => slot.nodeId !== undefined).map(slot => [slot.nodeId, slot]));
  for (const { nodeId, itemId } of tree.jewels) {
    const actual = jewels.get(nodeId);
    // Granted sockets can be equipped without a corresponding spent passive.
    if (!effectiveAllocation(expected.get(nodeId),result.weaponSet) && !actual) continue;
    if (!actual || actual.itemId !== itemId) {
      throw new Error("PoB2 could not confirm every jewel in the selected tree. Check socket IDs and modifiers.");
    }
    if (actual.partial) {
      if (!unmodelled) throw new Error("PoB2 could not model every modifier on the selected jewels.");
      unmodelled.add(actual.slot);
    }
  }
}

function validateGems(result: Result, group: PobSkillGroup, projection: Projection) {
  for (const [index, gem] of group.gems.entries()) {
    if (!gem.enabled) continue;
    const actual = result.gems[index];
    // Imported item skills can carry level 1 as a placeholder. Verify the
    // granting item in the projected slot before accepting its computed level.
    const itemLevel = index === 0 && gem.level === 1 && actual?.grantedItemId && actual.grantedSlot &&
      actual.grantedSlot === group.attributes.slot && projection.slots.get(actual.grantedSlot) === actual.grantedItemId;
    if (!actual?.enabled || !actual.effectId ||
        (gem.gemId && actual.gemId !== gem.gemId) ||
        (gem.attributes.variantId && actual.variantId !== gem.attributes.variantId) ||
        (gem.attributes.skillId && actual.effectId !== gem.attributes.skillId) ||
        (gem.level !== null && actual.level !== gem.level && !itemLevel) ||
        (gem.quality !== null && actual.quality !== gem.quality)) {
      throw new Error("PoB2 could not confirm every enabled gem in the main group. Check IDs, levels and quality.");
    }
    if (actual.support && !result.effects.some(effect=>effect.supports.some(s=>s.socket===index+1))) {
      throw new Error(`PoB2 did not apply every enabled support to this group. Check socket ${index+1} for incompatible or duplicate supports.`);
    }
  }
}

function validate(result: Result, projection: Projection, build: PobBuild, tree: PobTree, group: PobSkillGroup, required: Set<string>,
  unmodelled?: Set<string>, strictSlots: ReadonlySet<string> = new Set(), allowUnresolvedPassives = false) {
  const fields = ["itemSetId", "skillSetId", "treeId", "configSetId", "weaponSet", "mainSkillId"] as const;
  if (result.selectedWeaponSet !== build.active.weaponSet || fields.some(key => result[key] !== build.active[key])) {
    throw new Error("PoB2 selected a different context. Resolve the loadout and skill weapon set first.");
  }
  if (result.level !== build.level) {
    throw new Error("PoB2 recalculated a different character level. Re-export the build with a fixed level.");
  }
  validateTree(result, tree, unmodelled, allowUnresolvedPassives);
  // The engine can substitute an unarmed attack without changing mainSocketGroup.
  // The worker only returns a positive sourceIndex for a gem belonging to that group.
  const gem = group.gems[result.sourceIndex - 1];
  const effect = gem?.attributes.skillId;
  if (!gem?.enabled || !result.effectId || result.mainActiveSkill !== (group.mainActiveSkill ?? 1)
      || (!gem.gemId && !effect) || (gem.gemId && gem.gemId !== result.gemId)
      || (gem.attributes.variantId && gem.attributes.variantId !== result.variantId)
      || (effect && result.mainActiveSkill === 1 && effect !== result.effectId)) {
    throw new Error("PoB2 could not confirm the intended main skill. Check the selected group, gem and weapon.");
  }
  validateGems(result, group, projection);
  const gear = new Map(result.gear.map(item => [item.slot, item]));
  for (const name of required) {
    const actual = gear.get(name);
    if (!actual || actual.itemId !== projection.slots.get(name)) {
      throw new Error("PoB2 did not equip every requested item. Check item bases, slots and active weapons.");
    }
    if (actual.partial) {
      if (!unmodelled || strictSlots.has(name))
        throw new Error("PoB2 did not recognize every modifier on the equipped items. Use the structural comparison.");
      unmodelled.add(name);
    }
  }
  if (!Object.keys(result.metrics).length) throw new Error("No supported metrics were returned by PoB2.");
}

// Keep the worker's implementation checks out of MCP responses and UI state.
function report(result: Result) {
  const { skill, itemSetId, skillSetId, treeId, configSetId, mainSkillId, weaponSet, metrics } = result;
  return { skill, itemSetId, skillSetId, treeId, configSetId, mainSkillId, weaponSet, metrics: { ...metrics } };
}

type EstimateOptions = { allowUnmodelledExisting?: boolean; allowUnresolvedPassives?: boolean; expectedEffect?:string; includeContext?:boolean };

function describeUnmodelled(slots: readonly string[]) {
  return slots.length ? " Partial estimate. PoB2 did not model all modifiers on: " + slots.join(", ") + "." : "";
}

async function calculate(build: PobBuild, changes: PobSwap[], signal?: AbortSignal,
  { allowUnmodelledExisting, allowUnresolvedPassives, passives, expectedEffect }: EstimateOptions & { passives?: PassiveRequest } = {}) {
  const engine = engineInfo();
  const unavailable = (reason: string) => ({ status: "unavailable" as const, engine, reason });
  if (signal?.aborted) return unavailable("Calculation cancelled.");
  if (!engine.available) return unavailable("PoB2 is offline. Run the engine setup locally. Structural comparison is still available.");
  if (busy) return unavailable("Another PoB2 calculation is running. Try again shortly.");
  const { active } = build;
  const tree = build.trees.find(t => t.id === active.treeId);
  const set = build.itemSets.find(s => s.id === active.itemSetId);
  const group = build.skillSets.find(s => s.id === active.skillSetId)?.groups.find(g => g.id === active.mainSkillId);
  if (tree?.version !== "1_0" || !set || !group?.enabled || !active.weaponSet || !active.configSetId)
    return unavailable("Select a 1.0 tree, item set, enabled main skill group, weapon set and combat configuration first.");
  if (build.level === null) return unavailable("Select a valid character level from 1 to 100 in PoB2.");
  if (!group.weaponSets.includes(active.weaponSet))
    return unavailable("The selected main skill does not use this weapon set.");
  const equipped = set.slots.filter(s => s.itemId && (!s.weaponSet || s.weaponSet === active.weaponSet));
  if (changes.some(c => !equipped.some(slot => slot.name === c.slot)))
    return unavailable("Select an equipped slot in the active weapon set for each replacement.");
  const swapped = new Set(changes.map(s => s.slot));
  const required = new Set(swapped);
  // Inactive charms and flasks are deliberately absent from player.itemList.
  for (const slot of equipped) {
    if (/^(?:Helmet|Boots|Gloves|Body Armour|Belt|Amulet|Ring [123]|Weapon [12](?: Swap| Set 3)?)$/.test(slot.name)) {
      required.add(slot.name);
    }
  }
  busy = true;
  try {
    const unmodelled = allowUnmodelledExisting ? new Set<string>() : undefined;
    const original = engineProjection(build);
    const updated = engineProjection(build, changes);
    const trackGroups = changes.length > 0 && !passives && engine.revision === desktopRelease.revision;
    const baseline = await evaluate(original.xml, tree, signal, passives, trackGroups ? [] : undefined);
    validate(baseline, original, build, tree, group, required, unmodelled, swapped, allowUnresolvedPassives);
    if (expectedEffect && expectedEffect!==baseline.effectId) return unavailable("Selected effect changed. Refresh the skill list.");
    const replacements = trackGroups ? changes.map(change => updated.slots.get(change.slot)!) : undefined;
    let candidate = passives ? baseline : await evaluate(updated.xml, tree, signal, undefined, replacements);
    if (trackGroups) {
      if (String(baseline.originalGroup) !== active.mainSkillId || candidate.originalGroup !== baseline.originalGroup)
        return unavailable("PoB2 removed or replaced the selected skill group. Choose a skill available with both loadouts.");
      if (baseline.gems.length !== candidate.gems.length || baseline.gems.some((gem, i) => {
        const other = candidate.gems[i];
        return gem.enabled !== other.enabled || gem.support !== other.support || gem.grantedSlot !== other.grantedSlot ||
          (gem.enabled && (gem.gemId !== other.gemId || gem.variantId !== other.variantId ||
            gem.effectId !== other.effectId || gem.applied !== other.applied));
      })) return unavailable("PoB2 changed the selected group's gems or active supports. Check the skills granted by both items.");
      // Report the stable imported ID. Never rewrite the cached engine result.
      candidate = { ...candidate, mainSkillId: baseline.mainSkillId };
    }
    if (!passives) validate(candidate, updated, build, tree, group, required, unmodelled, swapped, allowUnresolvedPassives);
    if (baseline.unresolvedPassives.join(",") !== candidate.unresolvedPassives.join(","))
      return unavailable("PoB2 could not compare the same passive context.");
    if (baseline.effectId !== candidate.effectId || baseline.sourceIndex !== candidate.sourceIndex ||
        baseline.skill !== candidate.skill || baseline.gemId !== candidate.gemId || baseline.variantId !== candidate.variantId)
      return unavailable("PoB2 changed the calculated skill. Check granted skills before comparing.");
    const omitted = ["AverageHit", "TotalDPS"].filter(metric =>
      baseline.metrics[metric] === undefined || candidate.metrics[metric] === undefined);
    const unmodelledSlots = [...(unmodelled ?? [])];
    const before = report(baseline), after = report(candidate);
    const reverie = before.metrics.ReverieLifePerSecond !== undefined || after.metrics.ReverieLifePerSecond !== undefined;
    for (const side of [before, after]) {
      if (reverie) side.metrics.ReverieLifePerSecond ??= 0;
      else delete side.metrics.LifeRegenRecovery;
    }
    return { status: "calculated" as const, engine, baseline: before, candidate: after, unmodelledSlots,
      unresolvedPassives: baseline.unresolvedPassives,
      recommendations: baseline.recommendations,
      effects:baseline.effects,selectedEffect:baseline.mainActiveSkill,
      activeJewels:baseline.gear.flatMap(slot=>slot.nodeId===undefined?[]:[slot.nodeId]),
      limitations: (omitted.length ? `Unavailable metrics · ${omitted.join(", ")}. ` : "") +
        "PoB2 main skill only. TotalDPS is the configured skill output. Burst, secondary projectiles, triggers, freeze uptime and proc overlap need separate review." +
        (reverie ? " ReverieLifePerSecond is estimated continuous flask recovery, already included in LifeRegenRecovery (net recovery before incoming damage)." : "") +
        describeUnmodelled(unmodelledSlots) + (baseline.unresolvedPassives.length ?
          ` Partial estimate. The installed PoB2 could not model ${baseline.unresolvedPassives.length} imported passive IDs.` : "") };
  } catch (error) {
    return unavailable(error instanceof Error ? error.message : "PoB2 could not complete this calculation.");
  } finally { busy = false; }
}

export async function simulate(build: PobBuild, changes: PobSwap[], signal?: AbortSignal, options?: EstimateOptions) {
  const result = await calculate(build, changes, signal, options);
  if (result.status === "unavailable") return result;
  const { status, engine, baseline, candidate, limitations, unmodelledSlots, unresolvedPassives } = result;
  return { status, engine, baseline, candidate, limitations,
    ...(options?.includeContext ? {effects:result.effects,selectedEffect:result.selectedEffect,activeJewels:result.activeJewels} : {}),
    ...(unmodelledSlots.length ? { unmodelledSlots } : {}),
    ...(unresolvedPassives.length ? { unresolvedPassives } : {}) };
}

export async function recommendPassives(build: PobBuild, options: EstimateOptions & Partial<PassiveRequest> = {}, signal?: AbortSignal) {
  const budget = options.budget ?? 3;
  const objective = options.objective ?? "damage";
  const travelAttribute = options.travelAttribute ?? "Strength";
  if (travelAttribute !== "Strength" && travelAttribute !== "Dexterity" && travelAttribute !== "Intelligence") {
    return { status: "unavailable" as const, engine: engineInfo(), reason: "Choose Strength, Dexterity or Intelligence for travel nodes." };
  }
  if (!Number.isInteger(budget) || budget < 1 || budget > 5 || (objective !== "damage" && objective !== "defence")) {
    return { status: "unavailable" as const, engine: engineInfo(), reason: "Choose an objective and a point budget from 1 to 5." };
  }
  const result = await calculate(build, [], signal, { ...options, passives: { budget, objective, travelAttribute } });
  if (result.status === "unavailable") return result;
  if (!result.recommendations) return { status: "unavailable" as const, engine: result.engine, reason: "The installed engine does not support passive analysis." };
  return {
    status: "calculated" as const, engine: result.engine, travelAttribute, ...structuredClone(result.recommendations),
    unmodelledSlots: result.unmodelledSlots, unresolvedPassives: result.unresolvedPassives,
    limitations: `Paths are ranked by improvement per shared passive point for the configured build. Attribute travel nodes are simulated as ${travelAttribute}. Ascendancy, weapon-set allocations, jewel effects and other choice nodes require separate review.` +
      describeUnmodelled(result.unmodelledSlots) + (result.unresolvedPassives.length ?
        ` Partial estimate. ${result.unresolvedPassives.length} imported passive IDs are missing in the installed PoB2.` : ""),
  };
}
