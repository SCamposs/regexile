"use client";
import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { SelectField } from "./form-controls";

import { useId, useState } from "react";
import { request } from "@/src/components/private-client";
import type { ConversionRate } from "@/src/domain/economy/log";
import { maxRate, sameCurrency } from "@/src/domain/economy/currencies";
import { manualQuote, quoteAsRate, type Quote } from "@/src/domain/economy/quote";
import styles from "./exchange.module.css";

type Props = {
  league?: string;
  unit?: string;
  onRate?: (rate: ConversionRate) => void;
  rates?: ConversionRate[];
};

export default function Exchange({ league, unit, onRate, rates = [] }: Props = {}) {
  const options = useId();
  const [manual, setManual] = useState(false);
  const [selectedLeague, setLeague] = useState("");
  const [from, setFrom] = useState(unit && sameCurrency(unit, "Divine Orb") ? "Exalted Orb" : "Divine Orb");
  const [to, setTo] = useState("Exalted Orb");
  const [date, setDate] = useState("");
  const [rate, setRate] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const existing = quote && rates.find(r => sameCurrency(r.from, quote.from));

  function clearResult() {
    setQuote(null);
    setNotice("");
  }

  async function observe() {
    if (pending) return;
    clearResult();
    const pair = {
      league: (league ?? selectedLeague).trim(), from: from.trim(), to: (unit ?? to).trim(),
    };
    if (!pair.league || !pair.from || !pair.to) return setNotice("Enter a league and both currencies.");
    if (sameCurrency(pair.from, pair.to)) return setNotice("Choose two different currencies.");
    const timestamp = date ? Date.parse(date + "Z") : undefined;
    if (timestamp !== undefined && (!Number.isFinite(timestamp) || timestamp <= 0 ||
      (!manual && timestamp % 3_600_000 !== 0))) {
      return setNotice(manual ? "Choose a valid observation time." : "Set the UTC minutes to 00.");
    }
    if (manual && (!Number.isFinite(Number(rate)) || Number(rate) <= 0 || Number(rate) > maxRate)) {
      return setNotice("Enter a positive rate up to 1 trillion.");
    }
    setPending(true);
    try {
      const result = manual
        ? manualQuote({ ...pair, rate: Number(rate), asOf: new Date(timestamp ?? Date.now()).toISOString() })
        : await request<Quote>("economy", { ...pair, hour: timestamp === undefined ? undefined : timestamp / 1000 });
      setQuote(result);
      setNotice(result.reason ?? (result.stale ? "Older observation. Review the timestamp before using it." : ""));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not read this rate. Try manual entry.");
    } finally {
      setPending(false);
    }
  }

  function applyRate(value: Quote) {
    if (!onRate) return;
    try {
      const rate = quoteAsRate(value, league?.trim());
      onRate(existing ? { ...rate, from: existing.from } : rate);
      setQuote(null);
      setNotice("Rate added. Save the session to keep it.");
    } catch {
      setNotice("Could not apply this rate. Check the currency pair, league and observation.");
    }
  }

  async function copy(value: number) {
    try {
      await navigator.clipboard.writeText(String(value));
      setNotice("Rate copied.");
    } catch {
      setNotice("Copy unavailable. Select the rate above and copy it manually.");
    }
  }

  return (
    <details className={styles.exchange}>
      <summary>Currency conversion</summary>
      <fieldset className={styles.controls} disabled={pending} onChange={clearResult}>
        <legend className="sr-only">Exchange rate</legend>
        <SelectField label="Source" value={manual ? "manual" : "exchange"} disabled={pending}
          options={[{ value: "exchange", label: "Hourly exchange" }, { value: "manual", label: "Manual rate" }]}
          onChange={value => { setManual(value === "manual"); clearResult(); }} />
        <label>League
          <Input value={league ?? selectedLeague} maxLength={100} readOnly={league !== undefined}
            onChange={e => setLeague(e.target.value)} placeholder="Exact league name" />
        </label>
        <datalist id={options}>
          {["Divine Orb", "Exalted Orb", "Chaos Orb"].map(name => <option key={name} value={name} />)}
        </datalist>
        <label>From
          <Input value={from} list={options} maxLength={100} onChange={e => setFrom(e.target.value)} />
        </label>
        <label>To
          <Input value={unit ?? to} list={options} maxLength={100} readOnly={unit !== undefined}
            onChange={e => setTo(e.target.value)} />
        </label>
        <label>{manual ? "Observed at (UTC)" : "Hour starting (UTC)"}
          <Input type="datetime-local" value={date} step={manual ? 60 : 3600} onChange={e => setDate(e.target.value)} />
        </label>
        {manual && <label>Received for 1 unit
          <Input type="number" value={rate} step="any" min={0} onChange={e => setRate(e.target.value)} />
        </label>}
        <Button type="button" className="action" onClick={observe}>{pending ? "Checking…" : manual ? "Preview rate" : "Check rate"}</Button>
      </fieldset>
      <p>{manual
        ? "Leave the time blank to record the current time."
        : "Leave the time blank for the last completed UTC hour. Use a listed currency or exact Metadata/Items/ ID. Historical trades do not guarantee a price."}</p>
      <div role="status" className={styles.feedback}>
        {quote?.rate != null && (
          <p>
            1 {quote.from} = <strong>{quote.rate}</strong> {quote.to} · {quote.league}
            <br />{quote.asOf.replace("T", " ").replace(".000Z", " UTC")} · {quote.method}
            {quote.volumeFrom !== null && <><br />Traded {quote.volumeFrom} {quote.from} for {quote.volumeTo} {quote.to}</>}
          </p>
        )}
        {notice && <p>{notice}</p>}
        {quote?.rate != null && existing && (
          <p>Replacing 1 {existing.from} = {existing.rate} {existing.to} recalculates every matching amount in this log.</p>
        )}
      </div>
      {quote?.rate != null && (
        <div className={styles.actions}>
          <Button type="button" className="action" onClick={() => copy(quote.rate!)}>Copy rate</Button>
          {onRate && <Button type="button" className="action" onClick={() => applyRate(quote)}>
            {existing ? "Replace rate and recalculate" : "Use in log"}
          </Button>}
          {quote.source !== "Manual" && <a href={quote.source} rel="noreferrer" target="_blank">GGG digest ↗</a>}
        </div>
      )}
    </details>
  );
}
