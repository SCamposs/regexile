import { z } from "zod";
import { rateSchema, type ConversionRate } from "./log";

const aliases = new Map<string, string>();
for (const [id, names] of [
  ["CurrencyModValues", ["Divine Orb", "divine", "div"]],
  ["CurrencyAddModToRare", ["Exalted Orb", "exalted", "exalt", "ex"]],
  ["CurrencyRerollRare", ["Chaos Orb", "chaos", "c"]],
] as const) {
  for (const name of names) aliases.set(name.toLowerCase(), "Metadata/Items/Currency/" + id);
}

export function currencyId(name: string) {
  return aliases.get(name.toLowerCase()) ??
    (/^Metadata\/Items\/[a-zA-Z0-9_/-]+$/.test(name) ? name : null);
}

export type Quote = {
  status: "available" | "unavailable";
  league: string;
  from: string;
  to: string;
  fromId?: string;
  toId?: string;
  rate: number | null;
  volumeFrom: number | null;
  volumeTo: number | null;
  asOf: string;
  stale: boolean;
  source: string;
  method: string;
  reason?: string;
};

const named = z.string().trim().min(1).max(100);
export const querySchema = z.strictObject({
  league: named, from: named, to: named, hour: z.int().positive().optional(),
});
export type QuoteQuery = z.infer<typeof querySchema>;
const manual = rateSchema.omit({ source: true }).extend({ league: named });

export function manualQuote(input: z.infer<typeof manual>, now = Date.now()): Quote {
  const data = manual.parse(input);
  const elapsed = now - Date.parse(data.asOf);
  if (elapsed < 0) throw new Error("The manual observation cannot be in the future.");
  if ((currencyId(data.from) ?? data.from) === (currencyId(data.to) ?? data.to)) {
    throw new Error("Select two different currencies.");
  }
  return {
    ...data, status: "available", volumeFrom: null, volumeTo: null,
    method: "User-declared units received per unit spent",
    source: "Manual", stale: elapsed > 3_600_000,
  };
}

export function quoteAsRate(quote: Quote, league = quote.league): ConversionRate {
  if (quote.status !== "available" || !quote.rate || quote.league !== league) {
    throw new Error("Use an available reference from this session's league.");
  }
  const { from, to, rate, asOf, source } = quote;
  return rateSchema.parse({ from, to, rate, asOf, source });
}
