import { z } from "zod";
import { querySchema, type Quote, type QuoteQuery } from "./quote";
import { currencyId, exchangeEndpoint, maxRate } from "./currencies";

const agent = "OAuth regexile/1.0.0 (contact: https://github.com/SCamposs/regexile/issues) Public-CDN-only unregistered";
const hourSeconds = 3_600;
const maxBytes = 8 * 1024 * 1024;
const market = z.object({
  league: z.string().max(256),
  market_pair: z.tuple([z.string().max(512), z.string().max(512)]),
  volume_traded: z.record(z.string().max(512), z.int().nonnegative()),
});
const digestSchema = z.object({
  next_change_id: z.int().positive(),
  markets: z.array(market).max(12_000),
});
type Digest = z.infer<typeof digestSchema>;

class ExchangeError extends Error {}

async function readDigest(response: Response): Promise<Digest> {
  if (!response.body || response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json" ||
      Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    throw new ExchangeError("Unexpected exchange response format or size.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0, text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      throw new ExchangeError("The exchange digest exceeded the size limit.");
    }
    text += decoder.decode(value, { stream: true });
  }
  const result = digestSchema.safeParse(JSON.parse(text + decoder.decode()));
  if (!result.success) throw new ExchangeError("Unrecognized exchange data. Enter a manual rate.");
  return result.data;
}

// Honor Retry-After and the windows the provider reports as exhausted.
function waitSeconds(response: Response, now: number) {
  const number = (value?: string | null) => /^\d+$/.test(value ?? "") ? Number(value) : 0;
  const headers = response.headers;
  const retry = headers.get("retry-after")?.trim();
  const until = retry?.endsWith("GMT") ? Date.parse(retry) : NaN;
  let wait = Number.isFinite(until) ? Math.max(0, Math.ceil((until - now) / 1000)) : number(retry);
  for (const rule of headers.get("x-rate-limit-rules")?.split(",") ?? []) {
    if (!/^[\w-]+$/.test(rule.trim())) continue;
    const name = "x-rate-limit-" + rule.trim();
    const limits = headers.get(name)?.split(",") ?? [];
    const states = headers.get(name + "-state")?.split(",") ?? [];
    states.forEach((state, index) => {
      const [used, window, remaining] = state.trim().split(":").map(number);
      const maximum = number(limits[index]?.trim().split(":")[0]);
      if (maximum && used >= maximum && window) wait = Math.max(wait, window);
      if (remaining) wait = Math.max(wait, remaining);
    });
  }
  return wait || (response.status === 429 ? 60 : 0);
}

export function exchangeReader(request: typeof fetch = fetch, now = Date.now) {
  // Public data alone is cached. One digest serves all users and currency pairs.
  const cache = new Map<number, { digest: Digest; expiresAt: number }>();
  let pending: { hour: number; promise: Promise<Digest> } | undefined;
  let retryAt = 0;

  async function download(hour: number) {
    const response = await request(exchangeEndpoint + hour, {
      headers: { Accept: "application/json", "User-Agent": process.env.REGEXILE_GGG_USER_AGENT || agent },
      signal: AbortSignal.timeout(8_000),
      redirect: "error",
      cache: "no-store",
    });
    retryAt = Math.max(retryAt, now() + waitSeconds(response, now()) * 1_000);
    if (!response.ok) {
      await response.body?.cancel();
      throw new ExchangeError(`Exchange HTTP ${response.status}. Check the selected hour or enter a manual rate.`);
    }
    const digest = await readDigest(response);
    if (digest.next_change_id !== hour && digest.next_change_id !== hour + hourSeconds) {
      throw new ExchangeError("The provider returned a different hour. No substitution was made.");
    }
    if (cache.size >= 3) cache.delete(cache.keys().next().value!);
    const expiresAt = digest.next_change_id === hour
      ? (Math.floor(now() / 3_600_000) + 1) * 3_600_000 : Infinity;
    cache.set(hour, { digest, expiresAt });
    return digest;
  }

  async function fetchHour(hour: number) {
    const previous = cache.get(hour);
    if (previous) {
      // A terminal cursor may advance at the next UTC boundary.
      if (now() < previous.expiresAt) return previous.digest;
      cache.delete(hour);
    }
    if (pending?.hour === hour) return pending.promise;
    if (pending || retryAt > now()) {
      const seconds = Math.max(1, Math.ceil((retryAt - now()) / 1_000));
      throw new ExchangeError(`Exchange requests paused. Retry in ${seconds}s or enter a manual rate.`);
    }
    retryAt = now() + 2_000;
    pending = { hour, promise: download(hour) };
    try {
      return await pending.promise;
    } finally {
      pending = undefined;
    }
  }

  async function getQuote(input: QuoteQuery): Promise<Quote> {
    const { league, from, to, hour } = querySchema.parse(input);
    const current = Math.floor(now() / 3_600_000) * hourSeconds;
    const start = hour ?? current - hourSeconds;
    const fromId = currencyId(from);
    const toId = currencyId(to);
    const base: Quote = {
      league, from, to, fromId: fromId ?? undefined, toId: toId ?? undefined,
      status: "unavailable", source: exchangeEndpoint + start, stale: start < current - hourSeconds,
      method: "Historical hourly volume traded, destination units per source unit",
      asOf: start <= current ? new Date(start * 1_000).toISOString() : "",
      rate: null, volumeFrom: null, volumeTo: null,
    };
    if (start >= current || start % hourSeconds !== 0) {
      return { ...base, reason: "Choose a completed UTC hour in Unix seconds." };
    }
    if (!fromId || !toId || fromId === toId) {
      return { ...base, reason: "Select different currencies. Use Divine Orb, Exalted Orb, Chaos Orb or exact Metadata/Items/ IDs." };
    }
    try {
      const digest = await fetchHour(start);
      if (digest.next_change_id === start) {
        return { ...base, reason: "No published data for this hour. Try again after the next UTC hour." };
      }
      const matches = digest.markets.filter(row => row.league === league &&
        row.market_pair.includes(fromId) && row.market_pair.includes(toId));
      if (matches.length > 1) return { ...base, reason: "Multiple records for the same league and pair. Check the digest." };
      const pair = matches[0];
      if (!pair) return { ...base, reason: "No matching league and pair in the selected hour." };
      const volumeFrom = pair.volume_traded[fromId] ?? null;
      const volumeTo = pair.volume_traded[toId] ?? null;
      if (!volumeFrom || !volumeTo) {
        return { ...base, volumeFrom, volumeTo, reason: "No usable trade volume in this direction." };
      }
      const rate = volumeTo / volumeFrom;
      if (rate > maxRate) return { ...base, volumeFrom, volumeTo, reason: "The rate exceeds the supported range." };
      return { ...base, status: "available", volumeFrom, volumeTo, rate };
    } catch (error) {
      return { ...base, reason: error instanceof ExchangeError
        ? error.message : "Exchange data unavailable. Check connectivity or enter a manual rate." };
    }
  }

  async function leagues() {
    const start = Math.floor(now() / 3_600_000) * hourSeconds - hourSeconds;
    const digest = await fetchHour(start);
    if (digest.next_change_id === start) return [];
    return [...new Set(digest.markets.map(row => row.league))].sort();
  }

  return Object.assign(getQuote, { leagues });
}

const exchange = exchangeReader();
export const getQuote: (input: QuoteQuery) => Promise<Quote> = exchange;
export const getMarketLeagues = exchange.leagues;
