import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parsePob, selectContext } from "../../src/domain/pob";
import { allocations, indexPassives, nodeDelta, searchPassives } from "../../src/domain/pob/passive-data";
import ids from "../../src/domain/pob/planner-ids.json";

const graphFile = new URL("../../public/game-assets/poe2-tree-1-0.json", import.meta.url);
const atlasFile = new URL("../../public/game-assets/poe2-passives-1-0.webp", import.meta.url);

test("GGG 1.0.0 map, search and Build Planner share real IDs and bounded sprite frames", () => {
  const raw = JSON.parse(readFileSync(graphFile, "utf8"));
  const graph = indexPassives(raw);
  assert.equal(graph.byId.size, 5422);
  assert.equal(graph.edges.length, 6391);
  assert.equal(graph.nodes.filter(n => n.icon).length, 4986);
  assert.equal(graph.byId.get(4)?.key, "lightning14");
  assert.match(graph.searchable.get(30)!, /gathering winds.*tailwind/);
  assert.deepEqual(Object.fromEntries(graph.nodes.map(node => [node.id, node.key])), ids.passive);
  for (const { icon } of graph.nodes) {
    if (!icon) continue;
    const [x, y, width, height] = icon;
    assert.ok(x >= 0 && y >= 0 && x + width <= raw.width && y + height <= raw.height);
  }
  assert.equal(createHash("sha256").update(readFileSync(atlasFile)).digest("hex"),
    "776d36e936e8b4fc2583b6a35376d24aeed3abc2dcc8b2c0dd7321b1d00d0e06");
  assert.throws(() => indexPassives({ ...raw, version: "0.5.5" }), /Unexpected/);
});

test("comparison distinguishes removed, new and reassigned nodes across active trees", () => {
  const build = parsePob(readFileSync(new URL("./multiple-sets.xml", import.meta.url), "utf8"));
  const previous = selectContext(build, { loadoutId: "A" });
  const existing = allocations(previous.trees.find(tree => tree.id === previous.active.treeId));
  const next = allocations(build.trees.find(tree => tree.id === build.active.treeId));
  assert.equal(nodeDelta(next, existing, 50459), "");
  assert.equal(nodeDelta(next, existing, 13828), "Reassigned");
  assert.equal(nodeDelta(next, existing, 38143), "Added");
  assert.equal(nodeDelta(existing, next, 38143), "Removed");
  assert.equal(next.get(38143), 3);
  assert.equal(allocations({ ...build.trees[1], version: "0_5" }).size, 0);
});

test("tree search resolves exact visible IDs and keeps shared allocations in the active set", () => {
  const graph = indexPassives(JSON.parse(readFileSync(graphFile, "utf8")));
  const build = parsePob(readFileSync(new URL("./multiple-sets.xml", import.meta.url), "utf8"));
  const current = allocations(build.trees[1]);
  const previous = allocations(build.trees[0]);
  const ids = (scope: string, query = "") =>
    searchPassives(graph, current, previous, 3, scope, query).map(n => n.id).sort((a, b) => a - b);
  assert.deepEqual(ids("all", "#4 shock"), [4]);
  assert.deepEqual(ids("allocated", "#4"), []);
  assert.deepEqual(ids("all", "#999999"), []);
  assert.deepEqual(ids("active"), [1140, 38143, 46990, 50459]);
  assert.deepEqual(ids("active", "#13828"), []);
  assert.deepEqual(ids("changes", "#13828"), [13828]);
});
