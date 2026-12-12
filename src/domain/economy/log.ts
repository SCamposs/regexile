import { z } from "zod";

const label = z.string().trim().min(1).max(100);
const value = z.number().min(0).max(1e12);
const count = z.int().min(0).max(1e7);

export const rateSchema = z.strictObject({
  from: label,
  to: label,
  rate: z.number().positive().max(1e12),
  asOf: z.iso.datetime({ offset: true }),
  source: z.string().trim().min(1).max(512),
});
export type ConversionRate = z.infer<typeof rateSchema>;

const cost = z.strictObject({
  name: label,
  paid: value,
  opportunity: value.optional(),
  currency: label.optional(),
});
const drop = z.strictObject({
  name: label,
  quantity: count.min(1),
  sold: count,
  revenue: value,
  stockUnitPrice: value.optional(),
  jackpot: z.boolean(),
  currency: label.optional(),
}).refine(row => row.sold <= row.quantity, {
  message: "Sold quantity cannot exceed collected quantity.", path: ["sold"],
}).refine(row => row.sold > 0 || row.revenue === 0, {
  message: "Revenue needs at least one sold unit.", path: ["revenue"],
});

export const logSchema = z.strictObject({
  league: label,
  unit: label,
  maps: count,
  minutes: z.number().min(0).max(1e6).optional(),
  costs: z.array(cost).max(128),
  loot: z.array(drop).max(512),
  notes: z.string().max(2000).optional(),
  rates: z.array(rateSchema).max(64).optional(),
}).superRefine((log, ctx) => {
  const currencies = new Set([log.unit]);
  log.rates?.forEach(({ from, to }, index) => {
    if (to !== log.unit || currencies.has(from)) {
      ctx.addIssue({
        code: "custom", path: ["rates", index],
        message: "Use a single direct rate per source currency into the session unit.",
      });
    }
    currencies.add(from);
  });
  for (const field of ["costs", "loot"] as const) {
    log[field].forEach(({ currency }, index) => {
      if (currency && !currencies.has(currency)) {
        ctx.addIssue({
          code: "custom", path: [field, index, "currency"],
          message: `Record a ${currency} to ${log.unit} rate for this session.`,
        });
      }
    });
  }
});

export type FarmLog = z.infer<typeof logSchema>;

function totals(log: FarmLog) {
  const rates = new Map(log.rates?.map(rate => [rate.from, rate.rate]));
  rates.set(log.unit, 1);
  const multiplier = (currency?: string) => rates.get(currency ?? log.unit)!;
  let costs = 0, opportunity = 0, realized = 0, stock = 0, jackpotSales = 0, unpricedUnits = 0;
  for (const row of log.costs) {
    const rate = multiplier(row.currency);
    costs += row.paid * rate;
    if (row.opportunity !== undefined) opportunity += row.opportunity * rate;
  }
  for (const row of log.loot) {
    const rate = multiplier(row.currency);
    const unsold = row.quantity - row.sold;
    realized += row.revenue * rate;
    if (row.jackpot) jackpotSales += row.revenue * rate;
    if (row.stockUnitPrice === undefined) unpricedUnits += unsold;
    else stock += unsold * row.stockUnitPrice * rate;
  }
  return {
    costs, opportunity, realized, stock, jackpotSales, unpricedUnits,
    recurringNet: realized - jackpotSales - costs,
    maps: log.maps, minutes: log.minutes,
  };
}

export function summarizeLogs(logs: FarmLog[]) {
  const records = logs.map(log => logSchema.parse(log));
  const unit = records[0]?.unit ?? null;
  const league = records[0]?.league ?? null;
  if (records.some(log => log.unit !== unit || log.league !== league)) {
    throw new Error("Select a single league and accounting unit before aggregating sessions.");
  }
  const rows = records.map(totals);
  const samples = rows.length;
  const sum = (field: Exclude<keyof ReturnType<typeof totals>, "minutes">) =>
    rows.reduce((total, row) => total + row[field], 0);
  const maps = sum("maps");
  const minutes = samples && rows.every(row => row.minutes && row.minutes > 0)
    ? rows.reduce((total, row) => total + Number(row.minutes), 0)
    : null;
  const costs = sum("costs");
  const realized = sum("realized");
  const stock = sum("stock");
  const net = realized - costs;
  const recurringNet = sum("recurringNet");
  // Each session is one observation. A grouped log cannot reveal per-map dispersion.
  const meanPerMap = samples && rows.every(row => row.maps > 0)
    ? rows.reduce((total, row) => total + row.recurringNet / row.maps, 0) / samples
    : null;
  const variancePerMap = samples > 1 && meanPerMap !== null
    ? rows.reduce((total, row) => total + (row.recurringNet / row.maps - meanPerMap) ** 2, 0) / (samples - 1)
    : null;
  return {
    league, unit, samples, maps, minutes, costs, opportunity: sum("opportunity"),
    unpricedUnits: sum("unpricedUnits"), realized, stock, gross: realized + stock,
    jackpotSales: sum("jackpotSales"), net, recurringNet, meanPerMap, variancePerMap,
    netPerHour: minutes ? net * 60 / minutes : null,
    recurringPerHour: minutes ? recurringNet * 60 / minutes : null,
  };
}
