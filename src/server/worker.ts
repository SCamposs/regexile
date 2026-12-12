import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { PobBuild, PobSkillGroup, PobSwap, PobTree } from "@/src/domain/pob";
import { engineProjection } from "@/src/domain/pob/export-pob";
import { allocations } from "@/src/domain/pob/passive-data";

const revision = "9a094f80853e72e5ca4a71530363dd5ea478dcb0";
const host = resolve(".local/engine/host.exe");
const script = resolve("scripts/engine/calculate.lua");
const cwd = resolve(".local/engine/src");
const runtime = [host, script, resolve(cwd, "HeadlessWrapper.lua"),
  resolve(cwd, "../runtime/lua51.dll"), resolve(cwd, "../runtime/lua-utf8.dll")];
const output = z.strictObject({
  skill: z.string(), itemSetId: z.string(), skillSetId: z.string(), treeId: z.string(), configSetId: z.string(),
  mainSkillId: z.string(), weaponSet: z.int(), selectedWeaponSet: z.int(), metrics: z.record(z.string(), z.number()),
  sourceIndex: z.int(), mainActiveSkill: z.int(), effectId: z.string(), gemId: z.string(), variantId: z.string(),
  level: z.int(), classInternalId: z.string(), ascendancyInternalId: z.string(),
  passives: z.array(z.strictObject({ id: z.int(), weapon: z.int() })),
  gems: z.array(z.strictObject({
    gemId: z.string(), variantId: z.string(), effectId: z.string(),
    level: z.int(), quality: z.int(), enabled: z.boolean(), support: z.boolean(), applied: z.boolean(),
  })),
  gear: z.array(z.strictObject({ slot: z.string(), itemId: z.string(), partial: z.boolean(), nodeId: z.int().optional() })),
});
type Result = z.infer<typeof output>;
type Projection = ReturnType<typeof engineProjection>;
const cache = new Map<string, Result>();
let busy = false;

export function engineInfo() {
  return { name: "Path of Building 2", version: "0.25.0", revision, available: process.platform === "win32" &&
    !process.env.VERCEL && process.env.REGEXILE_ENGINE !== "off" && runtime.every(file => existsSync(file)) };
}

function evaluate(xml: string, signal?: AbortSignal) {
  if (signal?.aborted) throw new Error("Calculation cancelled.");
  const key = createHash("sha256").update(revision).update(xml).digest("hex");
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const limit = Number(process.env.REGEXILE_ENGINE_TIMEOUT_MS);
  // Keep the default web deadline. A local desktop calculation on a busy
  // machine may explicitly allow more time to load the cold PoB2 runtime.
  const timeout = Number.isInteger(limit) && limit > 0 && limit <= 60_000 ? limit : 15_000;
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
    worker.stdin?.on("error", () => {}).end(xml);
  });
}

function validateTree(result: Result, tree: PobTree) {
  const { classInternalId, ascendancyInternalId } = tree.attributes;
  if ((classInternalId !== undefined && result.classInternalId !== classInternalId) ||
      (ascendancyInternalId !== undefined && result.ascendancyInternalId !== ascendancyInternalId)) {
    throw new Error("PoB2 selected a different class or ascendancy. Check the active tree.");
  }
  const expected = allocations(tree);
  if (expected.size !== result.passives.length || result.passives.some(node => expected.get(node.id) !== node.weapon)) {
    throw new Error("PoB2 changed passive nodes or their weapon assignments. Check the active tree in PoB2.");
  }
  const jewels = new Map(result.gear.filter(slot => slot.nodeId !== undefined).map(slot => [slot.nodeId, slot]));
  for (const { nodeId, itemId } of tree.jewels) {
    const weapon = expected.get(nodeId);
    if (weapon !== undefined && weapon !== 0 && weapon !== result.weaponSet) continue;
    const actual = jewels.get(nodeId);
    if (!actual || actual.itemId !== itemId || actual.partial) {
      throw new Error("PoB2 could not confirm every jewel in the selected tree. Check socket IDs and modifiers.");
    }
  }
}

function validateGems(result: Result, group: PobSkillGroup) {
  for (const [index, gem] of group.gems.entries()) {
    if (!gem.enabled) continue;
    const actual = result.gems[index];
    if (!actual?.enabled || !actual.effectId ||
        (gem.gemId && actual.gemId !== gem.gemId) ||
        (gem.attributes.variantId && actual.variantId !== gem.attributes.variantId) ||
        (gem.attributes.skillId && actual.effectId !== gem.attributes.skillId) ||
        (gem.level !== null && actual.level !== gem.level) ||
        (gem.quality !== null && actual.quality !== gem.quality)) {
      throw new Error("PoB2 could not confirm every enabled gem in the main group. Check IDs, levels and quality.");
    }
    if (actual.support && !actual.applied) {
      throw new Error("PoB2 did not apply every enabled support to the main skill. Check compatibility and duplicate supports.");
    }
  }
}

function validate(result: Result, projection: Projection, build: PobBuild, tree: PobTree, group: PobSkillGroup, required: Set<string>) {
  const fields = ["itemSetId", "skillSetId", "treeId", "configSetId", "weaponSet", "mainSkillId"] as const;
  if (result.selectedWeaponSet !== build.active.weaponSet || fields.some(key => result[key] !== build.active[key])) {
    throw new Error("PoB2 selected a different context. Resolve the loadout and skill weapon set first.");
  }
  if (result.level !== build.level) {
    throw new Error("PoB2 recalculated a different character level. Re-export the build with a fixed level.");
  }
  validateTree(result, tree);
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
  validateGems(result, group);
  const gear = new Map(result.gear.map(item => [item.slot, item]));
  for (const name of required) {
    const actual = gear.get(name);
    if (!actual || actual.itemId !== projection.slots.get(name)) {
      throw new Error("PoB2 did not equip every requested item. Check item bases, slots and active weapons.");
    }
    if (actual.partial) throw new Error("PoB2 did not recognize every modifier on the equipped items. Use the structural comparison.");
  }
  if (!Object.keys(result.metrics).length) throw new Error("No supported metrics were returned by PoB2.");
}

// Keep the worker's implementation checks out of MCP responses and UI state.
function report(result: Result) {
  const { skill, itemSetId, skillSetId, treeId, configSetId, mainSkillId, weaponSet, metrics } = result;
  return { skill, itemSetId, skillSetId, treeId, configSetId, mainSkillId, weaponSet, metrics: { ...metrics } };
}

export async function simulate(build: PobBuild, changes: PobSwap[], signal?: AbortSignal) {
  const engine = engineInfo();
  const unavailable = (reason: string) => ({ status: "unavailable" as const, engine, reason });
  if (signal?.aborted) return unavailable("Calculation cancelled.");
  if (!engine.available) return unavailable("PoB2 is offline. Run the Windows engine setup locally. Structural comparison is still available.");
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
  const required = new Set(changes.map(s => s.slot));
  // Inactive charms and flasks are deliberately absent from player.itemList.
  for (const slot of equipped) {
    if (/^(?:Helmet|Boots|Gloves|Body Armour|Belt|Amulet|Ring [123]|Weapon [12](?: Swap| Set 3)?)$/.test(slot.name)) {
      required.add(slot.name);
    }
  }
  busy = true;
  try {
    const original = engineProjection(build);
    const updated = engineProjection(build, changes);
    const baseline = await evaluate(original.xml, signal);
    validate(baseline, original, build, tree, group, required);
    const candidate = await evaluate(updated.xml, signal);
    validate(candidate, updated, build, tree, group, required);
    if (baseline.effectId !== candidate.effectId || baseline.sourceIndex !== candidate.sourceIndex ||
        baseline.skill !== candidate.skill || baseline.gemId !== candidate.gemId || baseline.variantId !== candidate.variantId)
      return unavailable("PoB2 changed the calculated skill. Check granted skills before comparing.");
    const omitted = ["AverageHit", "TotalDPS"].filter(metric =>
      baseline.metrics[metric] === undefined || candidate.metrics[metric] === undefined);
    return { status: "calculated" as const, engine, baseline: report(baseline), candidate: report(candidate),
      limitations: (omitted.length ? `Unavailable metrics · ${omitted.join(", ")}. ` : "") +
        "PoB2 main skill only. TotalDPS is the configured skill output. Burst, secondary projectiles, triggers, freeze uptime and proc overlap need separate review." };
  } catch (error) {
    return unavailable(error instanceof Error ? error.message : "PoB2 could not complete this calculation.");
  } finally { busy = false; }
}
