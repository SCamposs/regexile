import { createClient } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { z } from "zod";
import { sessionSchema } from "@/src/domain/farms/session";
import { constraint, inputs, plan, ServiceError } from "./contracts";

const meta = { id: z.uuid(), updatedAt: z.iso.datetime() };
const snapshot = inputs.saveSnapshot.omit({ revision: true }).extend({
  ...meta, provider:z.string().regex(/^https:\/\/pobb\.in\/[A-Za-z0-9_-]{8,48}$/).optional(),
});
const item = inputs.saveItem.omit({ revision: true }).extend(meta);
const impact = z.strictObject({
  version:z.union([z.literal(1),z.literal(2)]), incomplete:z.boolean(), limitations:z.string().max(800),
  total:z.strictObject({unit:z.string().max(100),amount:z.number()}).nullable(), withinBudget:z.boolean().nullable(),
  deltas:z.array(z.strictObject({stat:z.string().max(100),removed:z.number(),added:z.number(),delta:z.number()})).max(32),
  checks:z.array(constraint.extend({projected:z.number().nullable(),status:z.enum(["met","unmet","unknown"])})).max(32),
});
const proposal = plan.extend({...meta,impact:impact.optional()});
const versionOne = z.strictObject({
  schemaVersion: z.literal(1),
  activeId: z.uuid().nullable(),
  snapshots: z.array(snapshot).max(100), items: z.array(item).max(500), plans: z.array(proposal).max(250),
});
export const workspaceSchema = versionOne.extend({
  schemaVersion: z.literal(2), sessions: z.array(sessionSchema).max(200),
});
export type Workspace = z.infer<typeof workspaceSchema>;
export type Snapshot = Workspace["snapshots"][number];
export type Candidate = Workspace["items"][number];
export type Plan = Workspace["plans"][number];
export type State = Workspace & { revision: number };
export const MAX_BYTES = 3_000_000;

export function migrate(raw: unknown): Workspace {
  const old = raw && typeof raw==="object" && "schemaVersion" in raw && raw.schemaVersion===1
    ? versionOne.parse(raw) : null;
  const state = workspaceSchema.parse(old ? { ...old, schemaVersion: 2, sessions: [] } : raw);
  const ids = new Set<string>();
  for (const { id } of [...state.snapshots, ...state.items, ...state.plans, ...state.sessions]) {
    if (ids.has(id)) throw new ServiceError("Duplicate record ID.");
    ids.add(id);
  }
  const exists = (id: string) => state.snapshots.some(s => s.id === id);
  if (state.activeId && !exists(state.activeId)) throw new ServiceError("Missing active snapshot.");
  for (const p of state.plans) {
    if (!exists(p.snapshotId) || !p.swaps.every(s => state.items.some(item => item.id === s.itemId)))
      throw new ServiceError("Plan references a missing snapshot or candidate.");
    if (new Set(p.swaps.map(s => s.slot)).size !== p.swaps.length || new Set(p.swaps.map(s => s.itemId)).size !== p.swaps.length)
      throw new ServiceError("Use each slot and candidate only once.");
  }
  if (Buffer.byteLength(JSON.stringify(state)) > MAX_BYTES)
    throw new ServiceError("Workspace exceeds 3 MB. Export a backup before reducing it.", "QUOTA", 413);
  return state;
}

export function connection() {
  const url = process.env.REGEXILE_DB_URL || "file:.local/regexile.db";
  if (url.startsWith("file:") && !process.env.VERCEL) {
    mkdirSync(".local", { recursive: true, mode: 0o700 });
    return createClient({ url, timeout: 5000 });
  }
  if (/^(libsql|https):\/\//.test(url) && process.env.REGEXILE_DB_AUTH_TOKEN)
    return createClient({url, authToken: process.env.REGEXILE_DB_AUTH_TOKEN});
  throw new ServiceError("Configure a durable database and credentials on the server.", "CONFIG", 503);
}

const create = "CREATE TABLE IF NOT EXISTS workspaces (owner TEXT PRIMARY KEY, revision INTEGER NOT NULL, payload TEXT NOT NULL)";
const empty = (): Workspace => ({schemaVersion: 2, activeId: null, snapshots: [], items: [], plans: [], sessions: []});
const conflict = () => new ServiceError("Workspace changed. Refresh and review your edits before saving.", "CONFLICT", 409);

export async function read(userId: string): Promise<State> {
  const db = connection();
  try {
    await db.execute(create);
    const row = (await db.execute({sql: "SELECT revision,payload FROM workspaces WHERE owner=?", args: [userId]})).rows[0];
    if (!row) return { ...empty(), revision: 0 };
    return { ...migrate(JSON.parse(String(row.payload))), revision: Number(row.revision) };
  } finally { db.close(); }
}

// Compare-and-swap is a single atomic SQL operation on both supported backends.
export async function write(userId: string, state: State, expected: number) {
  const {revision, ...rest} = state;
  if (expected !== revision) throw conflict();
  const payload = JSON.stringify(migrate(rest));
  const db = connection();
  try {
    const result = await db.execute(revision === 0
      ? {sql: "INSERT INTO workspaces (owner,revision,payload) VALUES (?,1,?) ON CONFLICT(owner) DO NOTHING", args: [userId, payload]}
      : {sql: "UPDATE workspaces SET revision=revision+1,payload=? WHERE owner=? AND revision=?", args: [payload,userId,revision]});
    if (result.rowsAffected !== 1) throw conflict();
    return revision + 1;
  } finally { db.close(); }
}
