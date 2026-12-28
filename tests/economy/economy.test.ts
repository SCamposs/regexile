import assert from "node:assert/strict";
import test from "node:test";
import { exchangeReader } from "@/src/domain/economy/exchange";
import {
  isStaleRate, logSchema, manualQuote, quoteAsRate, summarizeLogs, type FarmLog,
} from "@/src/domain/economy";

const hour = 1797048000;
const from = "Metadata/Items/Currency/CurrencyModValues";
const to = "Metadata/Items/Currency/CurrencyAddModToRare";
const query = { from: "Divine Orb", to: "Exalted Orb", league: "Conquerors of Wraeclast", hour };
// Selected fields from https://web.poecdn.com/api/currency-exchange/poe2/1797048000
// captured 2026-12-12. The rest of these tests use synthetic records.
const historical = {
  next_change_id: hour + 3600,
  markets: [
    { league: "Early Access", market_pair: [from, to], volume_traded: { [from]: 12, [to]: 28007 } },
    { league: query.league, market_pair: [from, to], volume_traded: { [from]: 1095, [to]: 43140 } },
  ],
};

test("PoE2 historical volume, direction, units, age, league isolation and shared request", async () => {
  let calls = 0;
  let now = (hour + 3700) * 1000;
  const read = exchangeReader(async (url, init) => {
    calls++;
    assert.equal(url, "https://web.poecdn.com/api/currency-exchange/poe2/" + hour);
    assert.equal(init?.redirect, "error");
    assert.ok(init?.signal);
    assert.ok(new Headers(init?.headers).has("User-Agent"));
    return Response.json(historical);
  }, () => now);
  const [forward, reverse] = await Promise.all([
    read({ ...query, hour: undefined }),
    read({ ...query, from: to, to: from }),
  ]);
  assert.deepEqual(await read.leagues(), [query.league, "Early Access"]);
  assert.equal(forward.status, "available");
  assert.equal(forward.stale, false);
  assert.equal(forward.rate, 43140 / 1095);
  assert.equal(forward.volumeFrom, 1095);
  assert.equal(forward.volumeTo, 43140);
  assert.equal(reverse.rate, 1095 / 43140);
  assert.equal(reverse.asOf, "2026-12-12T04:00:00.000Z");
  now += 3_600_000;
  assert.equal((await read(query)).stale, true);
  assert.equal((await read({ ...query, league: "unlisted" })).rate, null);
  assert.equal((await read({ ...query, from: "Chaos Orb" })).rate, null);
  assert.equal((await read({ ...query, from: "ex" })).rate, null);
  assert.equal((await read({ ...query, hour: hour + 7200 })).rate, null);
  assert.equal((await read({ ...query, hour: hour + 10 })).rate, null);
  assert.equal(calls, 1);
  assert.throws(() => quoteAsRate(forward, "another league"));
});

test("provider backoff, malformed data, timeouts, stream end and zero volume never return invented rates", async () => {
  let calls = 0;
  let now = (hour + 3700) * 1000;
  const read = exchangeReader(async () => {
    calls++;
    if (calls === 1) return new Response(null, { status: 429, headers: { "Retry-After": "60" } });
    if (calls === 2) return Response.json({ next_change_id: hour, markets: [] });
    return Response.json(historical);
  }, () => now);
  assert.match((await read(query)).reason!, /429/);
  now += 10_000;
  assert.match((await read(query)).reason!, /50s/);
  now += 55_000;
  assert.match((await read(query)).reason!, /next UTC hour/);
  now += 10_000;
  assert.equal((await read(query)).rate, null);
  assert.equal(calls, 2);
  now += 3_600_000;
  assert.equal((await read(query)).status, "available");
  for (const provider of [
    async () => Response.json({}),
    async () => Response.json({ ...historical, next_change_id: hour + 7200 }),
    async () => Response.json({ ...historical, markets: [
      { ...historical.markets[1], volume_traded: { [from]: 0, [to]: 0 } },
    ] }),
    async () => { throw new Error("sensitive url"); },
    async () => new Response("{}", { headers: { "Content-Type": "application/json", "Content-Length": "999999999" } }),
  ]) {
    const result = await exchangeReader(provider, () => now)(query);
    assert.equal(result.status, "unavailable");
    assert.equal(result.rate, null);
    assert.doesNotMatch(result.reason!, /sensitive/);
  }
});

test("hourly evidence survives serialization and cannot be rekeyed to another league, currency, volume or hour", async () => {
  const now = (hour + 3700) * 1000;
  const read = exchangeReader(async () => Response.json(historical), () => now);
  const quote = await read(query);
  const rate = quoteAsRate(quote);
  assert.deepEqual(rate.observation, {
    league: query.league, method: quote.method, volumeFrom: 1095, volumeTo: 43140, fromId: from, toId: to,
  });
  assert.equal(isStaleRate(rate, now), false);
  assert.equal(isStaleRate(rate, now + 3_600_000), true);
  const record: FarmLog = {
    league: query.league, unit: query.to, maps: 1, costs: [{ name: "Owned", paid: 2, currency: query.from }],
    loot: [], rates: [rate],
  };
  const restored = logSchema.parse(JSON.parse(JSON.stringify(record)));
  assert.deepEqual(restored, record);
  assert.equal(summarizeLogs([restored]).costs, 2 * (43140 / 1095));
  assert.throws(() => logSchema.parse({ ...restored, league: "Other" }));
  for (const patch of [
    { rate: 1095 / 43140 }, { source: "Manual" }, { asOf: "2026-12-12T03:00:00.000Z" },
    { observation: { ...rate.observation, fromId: to } },
    { observation: { ...rate.observation, volumeTo: 1111 } },
    { observation: { ...rate.observation, volumeFrom: null } },
  ]) assert.throws(() => logSchema.parse({ ...restored, rates: [{ ...rate, ...patch }] }));
  const alias = quoteAsRate(await read({ ...query, from: "div" }));
  assert.throws(() => logSchema.parse({ ...restored, rates: [rate, alias] }));
  const legacy = { ...record, rates: [{ ...rate, observation: undefined }] };
  assert.deepEqual(summarizeLogs([legacy]), summarizeLogs([restored]));
});

test("duplicate pairs, malformed MIME and unusable ratios do not become actionable quotes", async () => {
  const market = historical.markets[1];
  const now = (hour + 3700) * 1000;
  for (const provider of [
    async () => Response.json({ ...historical, markets: [market, { ...market, market_pair: [to, from] }] }),
    async () => Response.json({ ...historical, markets: [
      { ...market, volume_traded: { [from]: 1, [to]: 1e12 + 1 } },
    ] }),
    async () => new Response(JSON.stringify(historical), { headers: { "Content-Type": "application/json-invalid" } }),
  ]) {
    const quote = await exchangeReader(provider, () => now)(query);
    assert.equal(quote.rate, null);
    assert.throws(() => quoteAsRate(quote));
  }
  let calls = 0;
  const read = exchangeReader(async () => {
    calls++;
    return new Response(null, { status: 503, headers: { "Retry-After": new Date(now + 90_000).toUTCString() } });
  }, () => now);
  assert.match((await read(query)).reason!, /503/);
  assert.match((await read(query)).reason!, /90s/);
  assert.equal(calls, 1);
});

test("manual entries preserve unknown volumes and reject aliases of the same currency", () => {
  const asOf = new Date(hour * 1000).toISOString();
  const manual = { league: "Custom", from: "Coins", to: "Tokens", rate: 2, asOf };
  const now = (hour + 60) * 1000;
  const recorded = quoteAsRate(manualQuote(manual, now));
  assert.equal(recorded.observation?.volumeFrom, null);
  assert.equal(recorded.observation?.volumeTo, null);
  assert.equal(recorded.observation?.league, manual.league);
  assert.equal(isStaleRate(recorded, now), false);
  assert.equal(isStaleRate(recorded, now + 3_600_000), true);
  assert.throws(() => manualQuote({ ...manual, to: "coins" }, now));
  assert.throws(() => manualQuote({ ...manual, from: "div", to: from }, now));
  assert.throws(() => manualQuote(manual, hour * 1000 - 1));
});

test("unreported opportunity cost and overflowing hourly results stay unknown, small recurring sales survive large jackpots", () => {
  const rate = quoteAsRate(manualQuote({
    league: "Synthetic", from: "Coins", to: "Units", rate: 1e12, asOf: "2026-12-12T04:00:00.000Z",
  }, (hour + 10) * 1000));
  const log: FarmLog = {
    league: "Synthetic", unit: "Units", rates: [rate], maps: 1, minutes: 1e-320,
    costs: [{ name: "Fee", paid: 1 }],
    loot: [
      { name: "Jackpot", quantity: 1, sold: 1, revenue: 1e12, currency: "Coins", jackpot: true },
      { name: "Usual", quantity: 1, sold: 1, revenue: 3, jackpot: false },
    ],
  };
  const totals = summarizeLogs([log]);
  assert.equal(totals.recurringNet, 2);
  assert.equal(totals.netPerHour, null);
  assert.equal(totals.recurringPerHour, null);
  assert.equal(totals.opportunity, null);
  const declared = summarizeLogs([{ ...log, minutes: 30, costs: [{ name: "Fee", paid: 1, opportunity: 0 }] }]);
  assert.equal(declared.recurringPerHour, 4);
  assert.equal(declared.opportunity, 0);
});

test("private ledger separates cash, opportunity, inventory, jackpots and unknown timing", () => {
  const rate = manualQuote({
    from: "Divine Orb", to: "Exalted Orb", league: "Synthetic", rate: 10,
    asOf: "2026-12-12T04:00:00Z",
  }, (hour + 60) * 1000);
  const log: FarmLog = {
    league: "Synthetic", unit: "Exalted Orb", maps: 2, minutes: 30,
    costs: [{ name: "Owned tablet", paid: 0, opportunity: 3 }, { name: "Map", paid: 2 }],
    loot: [
      { name: "Drop", quantity: 4, sold: 2, revenue: 12, stockUnitPrice: 3, jackpot: false },
      { name: "Unknown value", quantity: 3, sold: 0, revenue: 0, jackpot: false },
      { name: "Outlier", quantity: 1, sold: 1, revenue: 8, jackpot: true, currency: "Divine Orb" },
    ],
    rates: [quoteAsRate(rate)],
  };
  assert.deepEqual(summarizeLogs([log]), {
    league: "Synthetic", unit: "Exalted Orb", samples: 1, maps: 2, minutes: 30,
    costs: 2, opportunity: 3, unpricedUnits: 3, realized: 92, stock: 6,
    gross: 98, jackpotSales: 80, net: 90, recurringNet: 10, meanPerMap: 5,
    variancePerMap: null, netPerHour: 180, recurringPerHour: 20,
  });
  const many = summarizeLogs([log, { ...log, minutes: undefined, loot: [] }]);
  assert.equal(many.netPerHour, null);
  assert.equal(many.recurringPerHour, null);
  assert.equal(many.meanPerMap, 2);
  assert.equal(many.variancePerMap, 18);
  assert.equal(summarizeLogs([]).meanPerMap, null);
  assert.throws(() => summarizeLogs([log, { ...log, league: "Another" }]));
  assert.throws(() => summarizeLogs([log, { ...log, unit: "Chaos Orb", rates: [], loot: [] }]));
  assert.throws(() => logSchema.parse({ ...log, rates: [] }));
  assert.throws(() => logSchema.parse({ ...log, loot: [{ ...log.loot[0], sold: 5 }] }));
  assert.throws(() => logSchema.parse({ ...log, loot: [{ ...log.loot[0], sold: 0 }] }));
  assert.throws(() => logSchema.parse({ ...log, rates: [...log.rates!, ...log.rates!] }));
});
