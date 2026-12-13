import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createSession } from "@/src/domain/farms/session";
import { getFarmRecipe } from "@/src/domain/farms";
import { execute } from "@/src/server/service";
import { connection, read, type Workspace } from "@/src/server/storage";

// Never point integration writes at the default or a configured personal workspace.
assert.equal(process.env.NODE_ENV, "test");
assert.match(process.env.REGEXILE_DB_URL ?? "", /^file:\.local\/storage-[a-f0-9-]{36}\.db$/);

const raw = "Item Class: Helmets\nRarity: Rare\nSynthetic Hood\nShabby Hood\n--------\nItem Level: 44\n--------\n+44 to maximum Life";
const item = { raw, price: { amount: 15, unit: "Exalted Orb" } };
const run = (action: string, input: unknown) => execute("alice", action, input);
const backup = (user: string) => execute(user, "backup", {}) as Promise<{ revision: number; backup: Workspace }>;
const restore = (user: string, payload: unknown, revision: number, confirm: boolean) =>
  execute(user, "restore", { backup: payload, revision, confirm }) as Promise<{
    revision?: number; added: number; conflicts: string[];
  }>;

async function seed() {
  const source = await readFile("tests/pob/multiple-sets.xml", "utf8");
  await run("saveSnapshot", { revision: 0, source, kind: "character", name: "Synthetic", notes: "Retain me" });
  await run("saveItem", { ...item, revision: 1 });
  const state = await read("alice");
  assert.equal(state.activeId, state.snapshots[0].id);
  await run("savePlan", {
    revision: 2, title: "Replace helmet", reason: "Synthetic", status: "proposed",
    snapshotId: state.activeId, swaps: [{ slot: "Helmet", itemId: state.items[0].id }],
  });
  const { backup: saved } = await backup("alice");
  const old = {
    schemaVersion: 1, activeId: saved.activeId, snapshots: saved.snapshots,
    items: saved.items, plans: saved.plans,
  };
  const db = connection();
  try {
    await db.execute({
      sql: "INSERT INTO workspaces(owner,revision,payload) VALUES(?,?,?)",
      args: ["legacy", 9, JSON.stringify(old)],
    });
  } finally { db.close(); }

  const recipe = getFarmRecipe("ritual")!;
  await run("saveSession", {
    ...createSession(recipe), revision: 3, maps: 3,
    prepared: [recipe.preparation[0].id],
    log: {
      maps: 3, league: "Synthetic", unit: "Chaos Orb", minutes: 10,
      costs: [{ name: "Owned", paid: 0, opportunity: 4 }],
      loot: [{ name: "Drop", quantity: 2, sold: 1, revenue: 5, jackpot: false }],
    },
  });
}

async function restart() {
  const original = await backup("alice");
  assert.equal(original.revision, 4);
  const data = original.backup;
  assert.equal(data.snapshots[0].notes, "Retain me");
  assert.equal(data.snapshots[0].selection?.weaponSet, 3);
  assert.equal(data.items[0].raw, raw);
  assert.equal(data.plans[0].swaps[0].itemId, data.items[0].id);
  const proposal={snapshotId:data.snapshots[0].id,planId:data.plans[0].id};
  const planned=await run("sheet",proposal) as {content:string};
  assert.match(planned.content,/Candidatos em avaliação/);
  assert.match(planned.content,/\+44 to maximum Life/);
  assert.doesNotMatch(planned.content,/Retain me|Exalted Orb|Replace helmet|<PathOfBuilding2/);
  const baseline=await run("sheet",{snapshotId:proposal.snapshotId}) as {content:string};
  assert.doesNotMatch(baseline.content,/Candidatos em avaliação|Synthetic Hood/);
  await assert.rejects(execute("other","sheet",proposal),/unavailable/);
  assert.equal((await read("alice")).revision,4);
  assert.equal(data.sessions[0].log?.loot[0].revenue, 5);
  assert.equal(data.sessions[0].prepared[0], data.sessions[0].recipe.preparation[0].id);
  assert.ok(!JSON.stringify(original).includes("REGEXILE_"));
  const view=await run("workspace",{}) as {snapshots:object[];sessions:object[]};
  assert.deepEqual(view.sessions,[]);
  const guide=await run("workspace",{farm:data.sessions[0].slug}) as Workspace;
  assert.deepEqual(guide.snapshots,[]);
  assert.deepEqual(guide.plans,[]);
  assert.deepEqual(guide.sessions,data.sessions);
  const summary=await run("export",{format:"summary",snapshotId:data.activeId}) as {content:string};
  assert.deepEqual(Object.keys(JSON.parse(summary.content).plans[0]).sort(),["id","needsReview","status","title"]);
  assert.equal("source" in view.snapshots[0],false);
  const selected=await run("build",{snapshotId:data.activeId}) as {itemSets:{id:string}[];trees:{id:string}[]};
  assert.deepEqual(selected.itemSets.map(s=>s.id),["8"]);
  assert.deepEqual(selected.trees.map(s=>s.id),["2"]);
  assert.equal("original" in selected,false);
  const selection={snapshotId:data.activeId};
  assert.deepEqual(await run("snapshotSource",selection),data.snapshots[0]);
  await assert.rejects(execute("bob","snapshotSource",selection), /unavailable/);
  await assert.rejects(run("saveItem",{raw:raw+"\n"+raw,revision:4}),/one item/);
  await assert.rejects(run("saveItem",{raw,name:"Example\naccess_token=",revision:4}),/credentials/);
  const changedImpact=structuredClone(data);
  changedImpact.plans[0].impact!.deltas[0].delta+=1;
  await assert.rejects(restore("recovery",changedImpact,0,false),/impact differs/);
  const oldImpact=structuredClone(data);
  oldImpact.plans[0].impact!.version=1;
  oldImpact.plans[0].impact!.limitations="Old calculation";
  await restore("historical",oldImpact,0,true);
  assert.deepEqual((await backup("historical")).backup,oldImpact);
  const historical=await execute("historical","context",{field:"plans"}) as {data:{needsReview:boolean;impact:unknown}[]};
  assert.equal(historical.data[0].needsReview,true);
  assert.equal(historical.data[0].impact,null);

  // Read a real old row on disk. Its first mutation should preserve every record.
  const legacy = await read("legacy");
  assert.deepEqual(legacy, { ...data, sessions: [], revision: 9 });
  await execute("legacy", "saveItem", { ...item, revision: 9 });
  const migrated = await read("legacy");
  assert.equal(migrated.revision, 10);
  assert.deepEqual(migrated.plans, data.plans);
  assert.deepEqual(migrated.snapshots, data.snapshots);
  const db = connection();
  try {
    const result = await db.execute({ sql: "SELECT payload FROM workspaces WHERE owner=?", args: ["legacy"] });
    const payload = JSON.parse(String(result.rows[0].payload));
    assert.equal(payload.schemaVersion, 2);
    assert.deepEqual(payload.sessions, []);
  } finally { db.close(); }

  await assert.rejects(execute("bob", "context", { snapshotId: data.activeId }), /unavailable/);
  const preview = await restore("bob", data, 0, false);
  assert.equal(preview.added, 4);
  assert.deepEqual(preview.conflicts, []);
  assert.equal((await read("bob")).revision, 0);
  await restore("bob", data, 0, true);
  assert.deepEqual((await backup("bob")).backup, data);
  assert.equal((await restore("bob", data, 1, false)).added, 0);
  const changed = structuredClone(data);
  changed.snapshots[0].notes = "Unexpected edit";
  assert.deepEqual((await restore("bob", changed, 1, false)).conflicts, [data.activeId]);
  await assert.rejects(restore("bob", changed, 1, true), /overwrite/);
  assert.deepEqual(await backup("bob"), { revision: 1, backup: data });

  const corrupted = structuredClone(data);
  corrupted.items[0].id = data.snapshots[0].id;
  await assert.rejects(restore("bob", corrupted, 1, false), /Duplicate/);
  // This is a valid standalone backup. Its item collides with a snapshot only
  // after combining it with the destination. The preview must catch that.
  const collision = {
    schemaVersion: 2, activeId: null, snapshots: [], plans: [], sessions: [], items: corrupted.items,
  };
  const conflict = await restore("bob", collision, 1, false).then(
    preview => preview.conflicts.includes(data.snapshots[0].id),
    error => /[Dd]uplicate|[Cc]onflict/.test(error.message),
  );
  assert.ok(conflict, "Restore preview missed a cross-collection ID collision.");
  await assert.rejects(restore("bob", collision, 1, true));
  const dangling = structuredClone(data);
  dangling.plans[0].swaps[0].itemId = randomUUID();
  await assert.rejects(restore("bob", dangling, 1, true), /missing/);
  const malformed = structuredClone(data);
  malformed.snapshots[0].source = "<!DOCTYPE synthetic>";
  await assert.rejects(restore("bob", malformed, 1, false));
  await assert.rejects(restore("bob", { ...data, schemaVersion: 3 }, 1, true));
  await assert.rejects(run("saveItem", { revision: 4, raw: "Authorization: Bearer synthetic" }), /credentials/);

  // Two edits from the same revision. Exactly one wins and the loser never silently retries.
  const attempts = await Promise.allSettled(["First", "Second"].map(name =>
    run("saveItem", { ...item, name, revision: 4 })));
  assert.equal(attempts.filter(a => a.status === "fulfilled").length, 1);
  const rejected = attempts.find(a => a.status === "rejected");
  assert.ok(rejected?.status === "rejected" && rejected.reason.code === "CONFLICT");
  const winner = await read("alice");
  assert.equal(winner.revision, 5);
  assert.equal(winner.items.length, 2);
  assert.match(winner.items[0].name!, /^(First|Second)$/);
  assert.deepEqual(await backup("bob"), { revision: 1, backup: data });
  await assert.rejects(restore("alice", data, 4, true), /changed/);

  // Trigger a real database write failure without changing file permissions.
  const connectionForFailure = connection();
  try {
    await connectionForFailure.execute(
      "CREATE TRIGGER fail_test BEFORE UPDATE ON workspaces BEGIN SELECT RAISE(ABORT, 'synthetic write failure'); END"
    );
    await assert.rejects(run("saveItem", { ...item, revision: 5 }), /synthetic write failure/);
    assert.deepEqual(await read("alice"), winner);
  } finally {
    await connectionForFailure.execute("DROP TRIGGER IF EXISTS fail_test");
    connectionForFailure.close();
  }
}

async function verify() {
  const alice = await read("alice");
  const bob = await read("bob");
  assert.equal(alice.revision, 5);
  assert.equal(bob.revision, 1);
  assert.equal(alice.items.length, 2);
  assert.equal(bob.items.length, 1);
  assert.deepEqual(alice.snapshots, bob.snapshots);
  assert.deepEqual(alice.sessions, bob.sessions);
  await run("saveItem", { ...item, revision: 5 });
  assert.equal((await read("alice")).revision, 6);
  assert.equal((await read("legacy")).revision, 10);
}

const phase = process.argv[2];
const operation = { seed, restart, verify }[phase];
assert.ok(operation);
operation().then(() => console.log(phase + " passed")).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
