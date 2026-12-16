import assert from "node:assert/strict";
import { test } from "node:test";
import { remnantExample } from "../../src/content/expedition";
import { blastCoverage, traceRemnants } from "../../src/domain/expedition/sequence";
import { findReferenceTopic } from "../../src/lib/search";

test("a blast's excavation modifiers cover its own position and all later positions", () => {
  assert.deepEqual(blastCoverage(0, 3), ["origin", "later", "later"]);
  assert.deepEqual(blastCoverage(1, 3), ["earlier", "origin", "later"]);
  assert.deepEqual(blastCoverage(2, 3), ["earlier", "earlier", "origin"]);
});

test("highlighted runes accumulate only after their own Remnant is completed", () => {
  const [cold, opulent, moon] = remnantExample;
  for (const order of [[cold, opulent, moon], [opulent, cold, moon]]) {
    const trace = traceRemnants(order, "default");
    assert.deepEqual(trace.map(row => row.received), [[], [order[0]], order.slice(0, 2)]);
    assert.deepEqual(trace.map(row => row.passesTo), [order.slice(1), [order[2]], []]);
    assert.deepEqual(trace.map(row => row.step), order);
  }
});

test("Nothing removes every handoff and keeps the local rune", () => {
  const trace = traceRemnants(remnantExample, "nothing");
  assert.deepEqual(trace.map(row => row.received), [[], [], []]);
  assert.deepEqual(trace.map(row => row.passesTo), [[], [], []]);
  assert.deepEqual(trace.map(row => row.step), remnantExample);
});

test("reference search uses stable section anchors and the Expedition alias", () => {
  assert.equal(findReferenceTopic("expedição")?.href, "/reference/expedition");
  assert.equal(findReferenceTopic("remnant order")?.href, "/reference/expedition#remnant-order");
  assert.equal(findReferenceTopic("opulent")?.href, "/reference/expedition#remnant-order");
  assert.equal(findReferenceTopic("Vaal Relic")?.href, "/reference/expedition#blast-order");
  assert.equal(findReferenceTopic("logbook")?.href, "/reference/expedition#rewards");
  assert.equal(findReferenceTopic("ritual"), undefined);
});
