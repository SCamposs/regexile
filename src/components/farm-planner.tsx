"use client";

import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { useEffect, useId, useState } from "react";
import { Check, CircleHelp, CircleX } from "lucide-react";
import { CopyButton } from "@/src/components/copy-button";
import Exchange from "@/src/components/exchange";
import { PrivateAccess } from "@/src/components/private-client";
import type { FarmGuide } from "@/src/content/farms";
import { getTechnicalFarmFilter } from "@/src/content/farm-archive";
import { getRegexEntry } from "@/src/content/regex";
import { canonical } from "@/src/domain/regex";
import { checkFarm, compareRecipes, farmInputSchema, getFarmRecipe, type FarmRecipe, type FarmInput } from "@/src/domain/farms";
import {
  comparableLogs, createSession, repeatSetup, sessionDraftSchema, updateRecipe, type Session, type SessionDraft,
} from "@/src/domain/farms/session";
import { isStaleRate, logSchema, summarizeLogs, type FarmLog } from "@/src/domain/economy/log";
import { isRitualSetupRecipe, ritualRouteRevision, ritualTabletRoles, supportsTribute, ritualVariantFor, ritualVariants, type RitualVariant } from "@/src/domain/farms/ritual";
import { RitualDeferral, RitualVariantSelect } from "./ritual-setup";
import { CheckboxField, NumericField, SelectField, Textarea } from "./form-controls";
import styles from "./farm-planner.module.css";

type Item = { id: string; raw: string; name?: string };
type Workspace = { revision: number; sessions: Session[]; items: Item[]; canWrite: boolean };
type Save = (input: unknown) => Promise<{ id: string; revision: number }>;
type Edit = (change: Partial<SessionDraft>) => void;

const labels = { met: "Met", unmet: "Unmet", unknown: "Unknown" };
const marks = { met: Check, unmet: CircleX, unknown: CircleHelp };

function toggle(active: string[], key: string) {
  return active.includes(key) ? active.filter(id => id !== key) : [...active, key];
}

function Checklist({ title, steps, checked, onChange }: {
  title: string;
  steps: FarmRecipe["preparation"];
  checked: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <fieldset className={styles.checklist}>
      <legend>{title} · {checked.length}/{steps.length}</legend>
      <div className={styles.grid}>
        {steps.map(step => (
          <CheckboxField key={step.id} className={styles.tick} checked={checked.includes(step.id)}
            onChange={() => onChange(toggle(checked, step.id))}>{step.label}</CheckboxField>
        ))}
      </div>
    </fieldset>
  );
}

function Paste({ label, value, items, onChange }: {
  label: string; value: string; items: Item[]; onChange: (value: string) => void;
}) {
  return (
    <div className={styles.paste}>
      <label>{label}
        <Textarea rows={3} spellCheck={false} value={value} placeholder="Paste English item text"
          onChange={e => onChange(e.target.value)} />
      </label>
      {items.length > 0 && (
        <SelectField label={"Use saved item for " + label} hideLabel value="" onChange={value => {
          const item = items.find(i => i.id === value);
          if (item) onChange(item.raw);
        }} options={[{ value: "", label: "Select a saved item…" }, ...items.map(i => ({ value: i.id, label: i.name || i.raw.split("\n")[0] }))]} />
      )}
    </div>
  );
}

function Coverage({ recipe, input, onChange }: { recipe: FarmRecipe; input: FarmInput; onChange: (value: FarmInput) => void }) {
  const validated = farmInputSchema.safeParse(input);
  if (!validated.success) return <p className={styles.warn} role="alert">Check the slots and use at most 8 KiB per item. Your paste is still here.</p>;
  const report = checkFarm(recipe.slug, validated.data, recipe.version);
  const variant = ritualVariantFor(recipe.version, input.ritualVariant);
  const route = recipe.version === ritualRouteRevision;
  const extras = input.extraRequirements ?? [];
  const status = { met: "Item requirements met", unmet: "Item requirements unmet", unknown: "Item requirements unknown" };
  return (
    <section className={styles.coverage} aria-label="Item checks">
      <div className={styles.actions}>
        <strong role="status" data-status={report.status}>{status[report.status]}</strong>
        <span>{route && variant !== "city" ? "Manually confirm six explicit modifiers and three active Tablet slots." : "Check the map, Atlas and effects separately."}</span>
      </div>
      {[...new Set(report.conflicts)].map(c => <p key={c} className={styles.warn}>{c}</p>)}
      {[...new Set(report.warnings)].map(w => <p key={w}>{w}</p>)}
      {report.tablets.length > 0 && (
        <details>
          <summary>Recognized regular affixes and remaining uses</summary>
          {report.tablets.map(t => (
            <p key={t.item}>
              {t.item} · {t.base} · Prefixes {t.prefixes} · Suffixes {t.suffixes} · Uses {t.usesRemaining ?? "unknown"}
            </p>
          ))}
          <p>Counts cover known regular rolls in the pasted text. Recheck uses in the game after each map.</p>
        </details>
      )}
      <ul>
        {report.checks.map(check => {
          const requirement = recipe.requirements.find(row => row.id === check.id)!;
          const Icon = marks[check.status];
          return (
            <li key={check.id}>
              <div className={styles.row}>
                <span className={styles.status} data-status={check.status}><Icon size={15} aria-hidden />{labels[check.status]}</span>
                {requirement.required || (route && variant === "city" && check.id === "tier") ? <span>{check.label}</span> : (
                  <CheckboxField className={styles.tick} checked={check.required}
                    onChange={() => onChange({ ...input, extraRequirements: toggle(extras, check.id) })}>
                    Require {check.label}
                  </CheckboxField>
                )}
                <span className={styles.assigned}>{check.items.join(" · ") || (check.required ? "Check input" : "Optional")}</span>
              </div>
              {check.required && check.status !== "met" && input.waystone.trim() && <p>{check.detail}</p>}
              <details>
                <summary>{requirement.entryIds.length > 0 ? "Details and filters" : "Details"}</summary>
                <p>{check.detail}</p>
                {requirement.entryIds.map(id => {
                  const entry = isRitualSetupRecipe(recipe.version) ? getRegexEntry(id) : getTechnicalFarmFilter(id);
                  return entry && (
                    <div className={styles.filter} key={id}>
                      <span>{entry.title}</span>
                      <code>{canonical(entry)}</code>
                      <CopyButton value={canonical(entry)} label="Copy" tone="gold" />
                    </div>
                  );
                })}
              </details>
            </li>
          );
        })}
      </ul>
      {report.ritual && <RitualDeferral key={variant} variant={variant} pasted={report.ritual} />}
    </section>
  );
}

function Preparation({ draft, current, items, edit }: {
  draft: SessionDraft; current: boolean; items: Item[]; edit: Edit;
}) {
  const { input, recipe } = draft;
  const tablets = items.filter(i => /\bTablet\b/i.test(i.raw));
  const ritual = isRitualSetupRecipe(recipe.version);
  const variant = ritualVariantFor(recipe.version, input.ritualVariant);
  const roles = ritual ? ritualTabletRoles(variant) : [];
  const slots = Array.from({ length: ritual ? ritualVariants[variant].slots : Math.max(3, input.tablets.length) }, (_, i) => input.tablets[i] ?? "");
  return (
    <>
      {ritual && <RitualVariantSelect value={variant} includeTribute={supportsTribute(recipe.version)} onChange={next => edit({ input: {
        ...input, ritualVariant: next,
        tablets: next === variant || (next !== "city" && variant !== "city") ? input.tablets :
          [input.tablets[0] ?? "", input.tablets[1] ?? "", input.tablets[3] ?? "", input.tablets[2] ?? ""],
      } })} />}
      <div className={styles.grid}>
        <label>Atlas context
          <Textarea value={draft.context} rows={2} maxLength={2000} placeholder="Region, route, Atlas choices, consumables…"
            onChange={e => edit({ context: e.target.value })} />
        </label>
        <SelectField label="Active Tablet slots" value={input.slots ?? ""} onChange={value => edit({
          input: { ...input, slots: value === "" ? undefined : Number(value) },
        })} options={[
          { value: "", label: "Check the device…" },
          ...(ritual ? [0, 1, 2, 3, 4] : [0, 1, 2, 3]).map(n => ({ value: String(n), label: String(n) })),
          ...(!ritual && input.slots === 4 ? [{ value: "4", label: "4 · historical" }] : []),
        ]} />
      </div>
      <Checklist title="Preparation" steps={recipe.preparation} checked={draft.prepared}
        onChange={prepared => edit({ prepared })} />
      <div className={styles.pastes}>
        <Paste label="Waystone" items={items.filter(i => /\bWaystone\b/i.test(i.raw))}
          value={input.waystone} onChange={waystone => edit({ input: { ...input, waystone } })} />
        {slots.map((value, i) => (
          <Paste key={i} label={`Tablet ${i + 1}${roles[i] ? " · " + roles[i].label : ""}`} items={tablets} value={value}
            onChange={text => {
              const updated = Array.from({ length: Math.max(slots.length, input.tablets.length) }, (_, index) =>
                index === i ? text : input.tablets[index] ?? "");
              edit({ input: { ...input, tablets: updated } });
            }} />
        ))}
      </div>
      {current ? <Coverage recipe={recipe} input={input} onChange={next => edit({ input: next })} /> : (
        <section>
          <h3>Saved requirements</h3>
          <p>Review the recipe update to check items with the current rules.</p>
          {recipe.requirements.map(r => <p key={r.id}>{r.label} · {r.detail}</p>)}
        </section>
      )}
    </>
  );
}

function Execution({ draft, current, edit }: { draft: SessionDraft; current: boolean; edit: Edit }) {
  const steps = draft.recipe.execution;
  const next = steps.find(s => !draft.completed.includes(s.id));
  const ready = current && farmInputSchema.safeParse(draft.input).success && checkFarm(draft.slug, draft.input, draft.recipe.version).status === "met";
  return (
    <section>
      {draft.context && <p>{draft.context}</p>}
      {draft.prepared.length < draft.recipe.preparation.length &&
        <p className={styles.warn}>Preparation is incomplete. Review outstanding checks before entering the map.</p>}
      {!ready && <p className={styles.warn}>Review the item checks under Prepare before spending a Waystone.</p>}
      <p className={styles.next} role="status">{next ? "Next · " + next.label : "All steps checked. Count this map once you finish it."}</p>
      <Checklist title="Map checklist" steps={steps} checked={draft.completed} onChange={completed => edit({ completed })} />
      <div className={styles.actions}>
        <Button type="button" className={styles.action} disabled={draft.maps >= 1e7}
          onClick={() => edit({ maps: draft.maps + 1, completed: [] })}>Finish map</Button>
        <Button type="button" className={styles.action} disabled={!draft.maps}
          onClick={() => edit({ maps: draft.maps - 1 })}>Subtract one map</Button>
        <span>Finishing clears map steps and keeps preparation.</span>
      </div>
    </section>
  );
}

const numbers = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const small = new Intl.NumberFormat("en-US", { notation: "scientific", maximumSignificantDigits: 4 });
const format = (value: number | null) => value === null ? "—" :
  (value && Math.abs(value) < 0.001 ? small : numbers).format(value);
const mapCount = (maps: number) => maps + (maps === 1 ? " map" : " maps");
function Summary({ logs }: { logs: FarmLog[] }) {
  const s = summarizeLogs(logs);
  return (
    <section className={styles.summary} aria-label="Log totals">
      <h4>{s.league} · {s.unit}</h4>
      <p>{s.samples} {s.samples === 1 ? "session" : "sessions"} · {mapCount(s.maps)} · {s.minutes ? format(s.minutes) + (s.minutes === 1 ? " active minute" : " active minutes") : "Time missing"}</p>
      <dl>
        {([
          ["Realized sales", s.realized], ["Paid costs", s.costs], ["Net cash", s.net],
          ["Known stock value", s.stock], ["Gross with priced stock", s.gross], ["Reported opportunity cost", s.opportunity],
          ["Jackpot sales", s.jackpotSales], ["Net excluding jackpots", s.recurringNet], ["Net per hour", s.netPerHour],
          ["Hourly without jackpots", s.recurringPerHour],
        ] as const).map(([title, amount]) => (
          <div key={title}><dt>{title}</dt><dd>{format(amount)}</dd></div>
        ))}
      </dl>
      {s.unpricedUnits > 0 && <p className={styles.warn}>Unpriced units excluded from gross · {s.unpricedUnits}</p>}
      <p>Net uses sales less paid costs. Stock estimates and reported opportunity costs remain separate. A dash means unknown. Hourly values divide net by total active minutes and multiply by 60. Every session needs a duration.</p>
      {s.samples > 1 && (
        <p>
          Mean net per map without jackpots · {format(s.meanPerMap)}. Sample variance · {format(s.variancePerMap)} {s.unit}².
          Each session counts once. Every session needs at least one completed map.
        </p>
      )}
    </section>
  );
}

function Amount({ label, value, onChange, integer = false }: {
  label: string; value?: number; onChange: (value: number) => void; integer?: boolean;
}) {
  return (
    <NumericField label={label} min={0} step={integer ? 1 : "any"}
      value={value !== undefined && Number.isFinite(value) ? value : null}
      onChange={next => onChange(next ?? NaN)} />
  );
}

const optional = (n: number) => Number.isNaN(n) ? undefined : n;
function replaceAt<T>(rows: T[], index: number, patch: Partial<T>): T[] {
  return rows.map((row, i) => i === index ? { ...row, ...patch } : row);
}

function PrivateLog({ log, others, setLog }: {
  log: FarmLog; others: FarmLog[]; setLog: (next: FarmLog) => void;
}) {
  const checked = logSchema.safeParse(log);
  const rates = log.rates ?? [];
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!rates.length) return;
    const refresh = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(refresh);
  }, [rates.length]);
  const locked = rates.length > 0 || log.costs.length > 0 || log.loot.length > 0;
  const ready = Boolean(log.league.trim() && log.unit.trim());
  const currencies = useId();
  const patch = (fields: Partial<FarmLog>) => setLog({ ...log, ...fields });
  function currency(value: string | undefined, change: (value?: string) => void) {
    return (
      <label>Currency
        <Input list={currencies} maxLength={100} placeholder={log.unit || "Session unit"} value={value ?? ""}
          onChange={e => change(e.target.value || undefined)} />
      </label>
    );
  }
  return (
    <details className={styles.log} open>
      <summary>Private log · {mapCount(log.maps)}</summary>
      <p>Map totals follow the run checklist. Use one league per session. Enter totals for paid costs and sales, then price remaining stock per item.</p>
      <div className={styles.grid}>
        <label>League
          <Input maxLength={100} placeholder="Exact league name" readOnly={locked} value={log.league}
            onChange={e => patch({ league: e.target.value })} />
        </label>
        <label>Accounting unit
          <Input maxLength={100} readOnly={locked} value={log.unit}
            onChange={e => patch({ unit: e.target.value })} />
        </label>
        <Amount label="Active minutes" value={log.minutes} onChange={minutes => patch({ minutes: optional(minutes) })} />
      </div>
      <datalist id={currencies}>
        {[log.unit, ...rates.map(r => r.from)].map(name => <option key={name} value={name} />)}
      </datalist>
      {!ready && <p>Enter the league and accounting unit before adding costs or loot.</p>}
      {locked && <p>Recorded amounts and rates lock the league and accounting unit. Start a new log to change either.</p>}
      {rates.map(rate => (
        <div className={styles.actions} key={rate.from}>
          <div>
            <span>1 {rate.from} = {rate.rate} {rate.to} · {rate.asOf} · {rate.source}</span>
            {isStaleRate(rate, now) && <p className={styles.warn}>Older observation. This log keeps the saved rate.</p>}
            {rate.observation ? (
              <details>
                <summary>Recorded rate details</summary>
                <p>{rate.observation.league} · {rate.observation.method}</p>
                {rate.observation.volumeFrom !== null && (
                  <p>Traded {rate.observation.volumeFrom} {rate.from} for {rate.observation.volumeTo} {rate.to}</p>
                )}
                {rate.observation.fromId && <p>From · {rate.observation.fromId}</p>}
                {rate.observation.toId && <p>To · {rate.observation.toId}</p>}
              </details>
            ) : <p>Older record. No observation details were saved.</p>}
          </div>
          <Button type="button" className={styles.action} onClick={() => patch({ rates: rates.filter(r => r.from !== rate.from) })}>
            Remove {rate.from} rate
          </Button>
        </div>
      ))}
      {log.league.trim() && log.unit.trim() && (
        <Exchange key={JSON.stringify([log.league, log.unit])} league={log.league.trim()} unit={log.unit.trim()} rates={rates}
          onRate={rate => patch({ rates: [...rates.filter(r => r.from !== rate.from), rate] })} />
      )}
      {log.costs.map((row, i) => {
        const update = (change: Partial<typeof row>) => patch({ costs: replaceAt(log.costs, i, change) });
        return (
          <fieldset key={i} className={styles.entry}>
            <legend>Cost {i + 1}</legend>
            <div className={styles.grid}>
              <label>Resource<Input maxLength={100} value={row.name} onChange={e => update({ name: e.target.value })} /></label>
              <Amount label="Total paid" value={row.paid} onChange={paid => update({ paid })} />
              <Amount label="Opportunity cost" value={row.opportunity} onChange={amount => update({ opportunity: optional(amount) })} />
              {currency(row.currency, currency => update({ currency }))}
              <Button type="button" className={styles.action} onClick={() => patch({ costs: log.costs.filter((_, j) => j !== i) })}>
                Remove cost {i + 1}
              </Button>
            </div>
          </fieldset>
        );
      })}
      {log.loot.map((row, i) => {
        const update = (change: Partial<typeof row>) => patch({ loot: replaceAt(log.loot, i, change) });
        return (
          <fieldset key={i} className={styles.entry}>
            <legend>Loot {i + 1}</legend>
            <div className={styles.grid}>
              <label>Drop<Input maxLength={100} value={row.name} onChange={e => update({ name: e.target.value })} /></label>
              <Amount label="Collected" integer value={row.quantity} onChange={quantity => update({ quantity })} />
              <Amount label="Units sold" integer value={row.sold} onChange={sold => update({ sold })} />
              <Amount label="Total sales" value={row.revenue} onChange={revenue => update({ revenue })} />
              <Amount label="Stock price per unit" value={row.stockUnitPrice} onChange={amount => update({ stockUnitPrice: optional(amount) })} />
              {currency(row.currency, currency => update({ currency }))}
              <CheckboxField className={styles.tick} checked={row.jackpot} onChange={jackpot => update({ jackpot })}>Jackpot</CheckboxField>
              <span>In stock · {Number.isInteger(row.quantity - row.sold) && row.quantity >= row.sold ? row.quantity - row.sold : "—"}</span>
              <Button type="button" className={styles.action} onClick={() => patch({ loot: log.loot.filter((_, j) => j !== i) })}>
                Remove loot {i + 1}
              </Button>
            </div>
          </fieldset>
        );
      })}
      <div className={styles.actions}>
        <Button type="button" className={styles.action} disabled={!ready || log.costs.length >= 128}
          onClick={() => patch({ costs: [...log.costs, { name: "", paid: 0 }] })}>Add cost</Button>
        <Button type="button" className={styles.action} disabled={!ready || log.loot.length >= 512}
          onClick={() => patch({ loot: [...log.loot, { name: "", quantity: 1, sold: 0, revenue: 0, jackpot: false }] })}>Add loot</Button>
      </div>
      <label>Session notes
        <Textarea rows={2} maxLength={2000} value={log.notes ?? ""} onChange={e => patch({ notes: e.target.value })} />
      </label>
      {checked.success ? (
        <>
          <Summary logs={[checked.data]} />
          {others.length > 0 && (
            <details>
              <summary>Compare {others.length + 1} logs with the same recipe, options, league and unit</summary>
              <p>Atlas choices and pasted items may differ. Each session uses its recorded rates.</p>
              <Summary logs={[checked.data, ...others]} />
            </details>
          )}
        </>
      ) : <p role="status" className={styles.warn}>{checked.error.issues[0].path.join(" → ")} · {checked.error.issues[0].message}</p>}
    </details>
  );
}

function draftFor(recipe: FarmRecipe, session?: SessionDraft, initialVariant?: RitualVariant) {
  if (!session) return createSession(recipe, initialVariant);
  const { name, slug, recipe: saved, context, input, prepared, completed, maps, mode, log } = session;
  return { name, slug, recipe: saved, context, input, prepared, completed, maps, mode, log };
}

function Revision({ draft, recipe, edit }: { draft: SessionDraft; recipe: FarmRecipe; edit: Edit }) {
  const diff = compareRecipes(draft.recipe, recipe);
  return (
    <details className={styles.revision}>
      <summary>Review updated recipe · {recipe.version}</summary>
      {Object.entries(diff).map(([group, rows]) => rows.length > 0 && (
        <p key={group}><strong>{group}</strong> · {rows.join(", ")}</p>
      ))}
      <p>Review the guide before adopting this version. Your pastes, accounting and unchanged steps stay. Recheck changed steps and optional requirements. Save to keep your choice.</p>
      <Button type="button" className={styles.action} onClick={() => edit(updateRecipe(draft, recipe))}>Use this revision</Button>
    </details>
  );
}

function Editor({ workspace, recipe, save, initialVariant }: {
  workspace: Workspace; recipe: FarmRecipe; save: Save; initialVariant?: RitualVariant;
}) {
  const sessions = workspace.sessions.filter(s => s.slug === recipe.slug);
  const initial = sessions.find(session => session.recipe.version === recipe.version) ??
    (recipe.slug === "ritual" ? undefined : sessions[0]);
  const [id, setId] = useState(initial?.id ?? "");
  const [original, setOriginal] = useState<SessionDraft>(() => draftFor(recipe, initial, initialVariant));
  const [draft, setDraft] = useState(original);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const [switchTo, setSwitchTo] = useState<string | null>(null);
  const [removeLog, setRemoveLog] = useState(false);
  const dirty = draft !== original;
  const saved = sessions.find(s => s.id === id);
  const conflict = id && (!saved || JSON.stringify(draftFor(recipe, saved)) !== JSON.stringify(draftFor(recipe, original)));
  const current = JSON.stringify(recipe) === JSON.stringify(draft.recipe);
  const preparing = draft.mode === "prepare";
  const edit: Edit = patch => {
    setFailure("");
    setNotice("");
    setDraft(previous => {
      const next = { ...previous, ...patch };
      if (next.log && next.log.maps !== next.maps) next.log = { ...next.log, maps: next.maps };
      return next;
    });
  };

  function open(next: string) {
    const selected = sessions.find(row => row.id === next);
    const nextDraft = draftFor(recipe, selected, initialVariant);
    setId(selected?.id ?? "");
    setDraft(nextDraft);
    setOriginal(nextDraft);
    setNotice(selected ? "Session loaded." : "");
    setFailure("");
    setSwitchTo(null);
    setRemoveLog(false);
  }
  function select(next: string) {
    if (dirty) setSwitchTo(next);
    else open(next);
  }
  async function store(asCopy = false) {
    if (pending) return;
    setFailure("");
    const parsed = sessionDraftSchema.safeParse(draft);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setFailure(issue.path.join(" → ") + " · " + issue.message);
      return;
    }
    setPending(true);
    try {
      const { id: savedId } = await save({
        ...parsed.data, revision: workspace.revision, sessionId: asCopy || !id ? undefined : id,
      });
      setDraft(parsed.data);
      setOriginal(parsed.data);
      setId(savedId);
      setNotice("Session saved.");
      setSwitchTo(null);
    } catch {
      setFailure("Could not save. Review the workspace message above. Your edits are still here.");
    } finally {
      setPending(false);
    }
  }
  return (
    <fieldset className={styles.planner} disabled={pending}>
      <legend className="sr-only">Farm session</legend>
      <div className={styles.toolbar}>
        <SelectField label="Saved sessions" value={id} onChange={select} disabled={pending} options={[
          { value: "", label: "New session" },
          ...sessions.map(row => ({ value: row.id, label: `${row.name} · ${row.updatedAt.slice(0, 16).replace("T", " ")} UTC` })),
        ]} />
        <Button type="button" className={styles.action} onClick={() => select("")}>New session</Button>
        {saved && current && !conflict && (
          <Button type="button" className={styles.action} disabled={dirty} onClick={() => {
            open("");
            setDraft(repeatSetup(draft));
            setNotice("New draft with your context and pastes. Recheck items and remaining uses, then save.");
          }}>Repeat setup</Button>
        )}
      </div>
      {switchTo !== null && (
        <div className={styles.actions} role="alert">
          <span>Switching discards unsaved changes.</span>
          <Button type="button" className={styles.action} onClick={() => setSwitchTo(null)}>Keep editing</Button>
          <Button type="button" className={styles.action} onClick={() => open(switchTo)}>Discard and switch</Button>
        </div>
      )}
      {conflict && (
        <div className={styles.actions} role="alert">
          <span>This session changed elsewhere. Review the latest version or save your draft as a separate session.</span>
          <Button type="button" className={styles.action} onClick={() => select(id)}>Load latest</Button>
          {workspace.canWrite && current &&
            <Button type="button" className={styles.action} onClick={() => store(true)}>Save as new session</Button>}
        </div>
      )}
      <div className={styles.toolbar}>
        <label>Session name
          <Input maxLength={100} value={draft.name} onChange={e => edit({ name: e.target.value })} />
        </label>
        <strong>Maps completed · {draft.maps}</strong>
      </div>
      <div className={styles.actions}>
        <Button type="button" className={styles.action} aria-pressed={preparing}
          onClick={() => !preparing && edit({ mode: "prepare" })}>Prepare</Button>
        <Button type="button" className={styles.action} aria-pressed={!preparing}
          onClick={() => preparing && edit({ mode: "run" })}>Run map</Button>
        <details>
          <summary>Recipe · {draft.recipe.version}</summary>
          <ul className={styles.sources}>
            {draft.recipe.sources.map((source, i) => (
              <li key={i}><a href={source.url} target="_blank" rel="noreferrer">{source.name}</a> · {source.verifiedAt}</li>
            ))}
          </ul>
        </details>
      </div>
      {!current && <Revision draft={draft} recipe={recipe} edit={edit} />}
      {preparing
        ? <Preparation draft={draft} current={current} items={workspace.items} edit={edit} />
        : <Execution draft={draft} current={current} edit={edit} />}
      {draft.log ? (
        <>
          <PrivateLog key={id} log={draft.log} setLog={log => edit({ log })}
            others={comparableLogs(draft, sessions, id)} />
          {removeLog ? (
            <div className={styles.actions}>
              <span>This clears all log entries from the current draft.</span>
              <Button type="button" className={styles.action} onClick={() => setRemoveLog(false)}>Keep log</Button>
              <Button type="button" className={styles.action} onClick={() => {
                edit({ log: undefined });
                setRemoveLog(false);
              }}>Clear log</Button>
            </div>
          ) : <Button type="button" className={styles.action} onClick={() => setRemoveLog(true)}>Remove private log</Button>}
        </>
      ) : <Button type="button" className={styles.action} onClick={() => edit({
        log: { league: "", unit: "Exalted Orb", maps: draft.maps, costs: [], loot: [] },
      })}>Add private log</Button>}
      <div className={styles.footer}>
        <Button type="button" className={styles.save} disabled={!workspace.canWrite || Boolean(conflict)}
          onClick={() => store()}>{pending ? "Saving…" : "Save session"}</Button>
        <span role="status">{!workspace.canWrite ? "Read-only access" : notice || (dirty ? "Unsaved changes" : "Private workspace")}</span>
      </div>
      {failure && <p role="alert" className={styles.warn}>{failure}</p>}
    </fieldset>
  );
}

export default function FarmPlanner({ guide, version, initialVariant }: {
  guide: FarmGuide; version: string; initialVariant?: RitualVariant;
}) {
  const recipe = getFarmRecipe(guide.slug, version);
  if (!recipe) return <p role="status">No recipe is available for this guide.</p>;
  return (
    <PrivateAccess farm={recipe.slug}>
      {(workspace, run) => <Editor key={guide.slug} workspace={workspace} recipe={recipe} initialVariant={initialVariant}
        save={input => run("saveSession", input)} />}
    </PrivateAccess>
  );
}
