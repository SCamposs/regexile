import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile, rm } from "node:fs/promises";
import test from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { call, connectHttp } from "./client";

test("real PoB2 import, item, plan, export and conflict isolation across STDIO and Streamable HTTP", async t => {
  const db = `.local/test-mcp-${randomUUID()}.db`;
  const users = ["alice", "bob", "alice"].map((userId, index) => ({
    userId, token: randomBytes(32).toString("hex"), canWrite: index !== 2,
  }));
  const env = {
    REGEXILE_USERS: JSON.stringify(users),
    REGEXILE_DB_URL: "file:" + db,
    REGEXILE_ENGINE: "off",
  };
  // Separate processes also ensure native database handles are released on Windows.
  const server = spawn(process.execPath, ["--import", "tsx", "src/mcp/http.ts"], {
    windowsHide: true,
    env: { ...getDefaultEnvironment(), ...env, NODE_ENV: "test", REGEXILE_MCP_PORT: "0" },
  });
  const closed = once(server, "close");
  const clients: Client[] = [];
  t.after(async () => {
    await Promise.all(clients.map(client => client.close()));
    server.kill();
    await closed;
    for (const suffix of ["", "-wal", "-shm", "-journal"]) await rm(db + suffix, { force: true });
  });
  const [line] = await once(server.stderr, "data", { signal: AbortSignal.timeout(30_000) });
  const url = String(line).match(/http:\/\/127\.0\.0\.1:\d+\/mcp/)?.[0];
  assert.ok(url, "Server did not announce its loopback URL.");
  const denied = await fetch(url, { method: "POST", headers: { Authorization: "Bearer invalid" } });
  assert.equal(denied.status, 401);
  assert.match(denied.headers.get("cache-control") ?? "", /private, no-store/);
  await denied.text();

  const stdio = new Client({ name: "regexile-stdio", version: "1.0.0" }, { versionNegotiation: { mode: "legacy" } });
  clients.push(stdio);
  await stdio.connect(new StdioClientTransport({
    command: process.execPath, args: ["--import", "tsx", "src/mcp/stdio.ts"],
    env: { ...env, REGEXILE_MCP_TOKEN: users[0].token },
  }));
  assert.equal(stdio.getProtocolEra(), "legacy");
  assert.equal(stdio.getServerVersion()?.name, "regexile");
  const tools = (await stdio.listTools()).tools;
  assert.ok(tools.every(tool => tool.outputSchema && tool.inputSchema));
  assert.equal(tools.find(tool => tool.name === "save_plan")?.annotations?.readOnlyHint, false);
  assert.equal(tools.find(tool => tool.name === "get_context")?.annotations?.readOnlyHint, true);

  const alice = new Client({ name: "regexile-http", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });
  clients.push(alice);
  await alice.connect(new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: "Bearer " + users[0].token } },
  }));
  assert.equal(alice.getProtocolEra(), "modern");
  assert.deepEqual((await alice.listTools()).tools.map(tool => tool.name), tools.map(tool => tool.name));
  const bob = await connectHttp(url, users[1].token);
  clients.push(bob);
  const reader = await connectHttp(url, users[2].token);
  clients.push(reader);
  assert.ok(!(await reader.listTools()).tools.some(tool => tool.name.startsWith("save_")));
  await assert.rejects(call(reader, "save_item", { raw: "fixture", revision: 0 }));

  assert.equal((await call(stdio, "list_workspace")).revision, 0);
  assert.equal((await call(alice, "get_capabilities")).game, "poe2");
  assert.equal((await call(alice, "compose_regex", {
    entryIds: [], minimums: { packSize: 25 }, text: "Pack Size: +25%",
  })).matches, true);
  await assert.rejects(call(alice, "compose_regex", { entryIds: [], pattern: "x" }));
  assert.ok((await call(stdio, "search_catalog", { query: "Ritual" })).guides);
  assert.equal((await call(stdio, "get_farm", { slug: "ritual" })).slug, "ritual");
  assert.notEqual((await call(alice, "check_farm", {
    slug: "ritual", input: { tablets: [], waystone: "" },
  })).status, "met");
  assert.equal((await call(alice, "get_economy", {
    league: "Test", from: "div", to: "ex", hour: 1,
  })).status, "unavailable");
  await assert.rejects(call(alice, "get_context", { userId: "bob" }));
  await assert.rejects(call(stdio, "preview_build", { source: "<!DOCTYPE broken>" }));
  const source = await readFile("tests/pob/multiple-sets.xml", "utf8");
  const preview = await call(stdio, "preview_build", { source });
  const snapshot = await call(alice, "save_snapshot", {
    source, kind: "character", name: "Synthetic character", revision: 0,
  });
  const snapshotId = snapshot.id;
  assert.equal(snapshot.revision, 1);
  const context = await call(stdio, "get_context", { field: "equipment", limit: 1 });
  assert.equal(context.snapshotId, snapshotId);
  assert.deepEqual(context.active, preview.active);
  assert.equal((context.data as unknown[]).length, 1);
  assert.equal(context.nextOffset,1);
  const assigned=await call(alice,"get_context",{field:"passives"});
  assert.ok((assigned.data as {id:number;weaponSets:number[]}[]).some(row=>row.id===38143&&row.weaponSets.includes(3)));
  assert.equal(assigned.nextOffset,null);
  const config=await call(stdio,"get_context",{field:"configuration"});
  assert.ok((config.data as {name:string;boolean:string}[]).some(row=>row.name==="conditionEnemyFrozen"&&row.boolean==="true"));
  await assert.rejects(call(bob,"get_context",{field:"passives",snapshotId}),/NOT_FOUND/);
  await assert.rejects(call(bob, "get_context", { snapshotId }), /NOT_FOUND/);
  await assert.rejects(call(bob, "export_context", { snapshotId, format: "summary" }), /NOT_FOUND/);

  const raw = "Item Class: Helmets\nRarity: Rare\nSynthetic Hood\nShabby Hood\n--------\nItem Level: 44\n--------\n+44 to maximum Life";
  const item = await call(stdio, "save_item", { raw, revision: 1 });
  const saved = await call(alice, "get_context", {field:"candidates",limit:1});
  assert.equal((saved.data as {raw:string}[])[0].raw,raw);
  assert.deepEqual((await call(bob,"get_context",{field:"candidates"})).data,[]);
  await assert.rejects(call(alice, "save_item", { raw, revision: 1 }), /CONFLICT/);
  const scenario = { snapshotId, swaps: [{ slot: "Helmet", itemId: item.id }] };
  const compared = await call(alice, "compare_items", scenario);
  assert.equal(compared.snapshotId, snapshotId);
  assert.equal((await call(alice, "simulate_items", scenario)).status, "unavailable");
  const proposal = { ...scenario, title: "Helmet change", reason: "Synthetic test", status: "proposed" };
  const plan = await call(stdio, "save_plan", { ...proposal, revision: 2 });
  const update = { ...proposal, revision: 3, status: "accepted", planId: plan.id };
  await call(alice, "save_plan", update);
  await assert.rejects(call(stdio, "save_plan", update), /CONFLICT/);
  const report = await call(reader, "export_context", { format: "plan", planId: plan.id });
  await assert.rejects(call(alice,"export_context",{format:"build",planId:plan.id}),/snapshotId/);
  assert.equal(JSON.parse(String(report.content)).plans[0].impact.version,2);
  assert.equal(JSON.parse(String(report.content)).plans[0].status, "accepted");
  assert.ok(!String(report.content).includes(users[0].token));
  await assert.rejects(call(bob, "export_context", { format: "plan", planId: plan.id }), /NOT_FOUND/);
  assert.equal((await call(bob, "list_workspace")).revision, 0);
  assert.equal((await call(stdio, "list_workspace")).revision, 4);
  assert.ok(Array.isArray((await call(alice, "export_context", { format: "build", snapshotId })).omitted));
  const second = await call(stdio, "save_snapshot", {
    source:source.replace('WeaponSet3 nodes="38143"','WeaponSet3 nodes="38143,999999"'), kind: "reference", name: "Synthetic copy", revision: 4,
  });
  const extra=await call(alice,"get_context",{field:"passives",snapshotId:second.id});
  const rows=extra.data as {id:number;kind:string}[];
  assert.equal(rows.filter(r=>r.kind==="node").length,6);
  assert.equal(rows.find(r=>r.id===999999)?.kind,"unresolvedAssignment");
  const diff = await call(alice, "diff_snapshots", { beforeId: snapshotId, afterId: second.id });
  assert.deepEqual(diff.equipment, []);
  assert.equal((await call(alice, "list_workspace")).activeId, snapshotId);
});
