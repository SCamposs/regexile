import { z } from "zod";
import { farmInputSchema } from "@/src/domain/farms/recipes";

export class ServiceError extends Error {
  constructor(message: string, readonly code = "INVALID_INPUT", readonly status = 400) {
    super(message);
  }
}

const id = z.uuid();
const name = z.string().trim().min(1).max(100);
const notes = z.string().max(2000);
const revision = z.int().nonnegative().describe("Current workspace revision returned by list. Refresh after changes.");
const source = z.string().min(1).max(2_000_000).describe("PoB2 XML, share code or public https://pobb.in/<id> link");
const selector = z.string().min(1).max(128).nullable().optional();
export const selection = z.strictObject({
  itemSetId: selector, skillSetId: selector, treeId: selector, configSetId: selector,
  mainSkillId: selector, loadoutId: selector, weaponSet: z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().optional(),
});
const roll = z.int().min(0).max(999);
export const preset = z.strictObject({
  entryIds: z.array(name).max(20),
  mode: z.enum(["and", "or"]).optional(),
  minimums: z.strictObject({
    packSize: roll.optional(), itemRarity: roll.optional(), monsterRarity: roll.optional(),
    tier: z.int().min(1).max(16).optional(), revives: z.int().min(0).max(6).optional(),
  }).optional(),
});
const pastedItem = z.string().max(8192);
export const farmInput = farmInputSchema;
const cost = z.number().nonnegative().max(1e12);
export const price = z.strictObject({ amount: cost, unit: name });
export const swap = z.strictObject({ slot: name, itemId: id, owned:z.boolean().optional() });
export const constraint = z.strictObject({
  stat: name, minimum: z.number().min(-1e9).max(1e9), current: z.number().min(-1e9).max(1e9).optional(),
  required: z.boolean(),
});
export const scenario = z.strictObject({
  snapshotId: id, swaps: z.array(swap).min(1).max(20),
  constraints: z.array(constraint).max(32).optional(), budget: price.optional(),
});
export const plan = scenario.extend({
  title: name, reason: notes, dependencies: z.array(name).max(40).optional(),
  status: z.enum(["proposed", "accepted", "done"]).describe("A planning label only. No change to the character."),
});
const page = { offset: z.int().nonnegative().optional(), limit: z.int().min(1).max(50).optional() };
const build = { source, selection: selection.optional(),
  providerDigest:z.string().regex(/^[a-f0-9]{64}$/).optional().describe("For pobb.in, reuse the digest from preview_build to pin that exact code.") };

export const inputs = {
  capabilities: z.strictObject({}),
  search: z.strictObject({ query: name, ...page }),
  regex: preset.extend({ text: z.string().max(16384).optional() }),
  recipe: z.strictObject({ slug: name }),
  checkFarm: z.strictObject({ slug: name, input: farmInput }),
  list: z.strictObject({ kind: z.enum(["snapshots","items","plans","sessions"]).optional(), ...page }),
  context: z.strictObject({ snapshotId: id.optional(), field: z.enum(["summary","equipment","skills","tree","passives","configuration","plans","candidates","sessions"]).optional(), ...page }),
  previewBuild: z.strictObject(build),
  saveSnapshot: z.strictObject({ ...build, revision, name, notes: notes.optional(), kind: z.enum(["character","reference"]) }),
  saveItem: z.strictObject({ revision, raw: pastedItem.min(1), price: price.optional(), name: name.optional() }),
  diff: z.strictObject({ beforeId: id, afterId: id }),
  compare: scenario,
  simulate: scenario,
  savePlan: plan.extend({ revision, planId: id.optional() }),
  economy: z.strictObject({ league: name, from: name, to: name, hour: z.int().positive().optional() }),
  export: z.strictObject({ format: z.enum(["summary", "build", "pob", "plan"]), snapshotId: id.optional(), planId: id.optional() }),
};
