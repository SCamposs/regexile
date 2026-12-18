"use client";

import Image from "next/image";
import { useId, useState } from "react";
import { Disclosure } from "./disclosure";
import { gameAssets } from "@/src/content/game-assets";
import affixes from "@/src/domain/farms/tablet-affixes-1-0-0.json";
import {
  estimateRitualDeferral, ritualRates, ritualTabletRoles, ritualVariants, type RitualVariant,
} from "@/src/domain/farms/ritual";
import styles from "./ritual.module.css";

export function RitualVariantSelect({ value, onChange }: { value: RitualVariant; onChange: (value: RitualVariant) => void }) {
  const name = useId();
  return (
    <fieldset className={styles.variants}>
      <legend>Map setup</legend>
      {(Object.entries(ritualVariants) as [RitualVariant, (typeof ritualVariants)[RitualVariant]][]).map(([id, variant]) => (
        <label key={id} data-selected={id === value}>
          <input name={name} type="radio" checked={id === value} onChange={() => onChange(id)} />
          <span><strong>{variant.label}</strong><small>{variant.slots} Tablets</small></span>
        </label>
      ))}
    </fieldset>
  );
}

const deferralChoices = [0, ...Array.from({ length: 11 }, (_, index) => ritualRates.deferralMinimum + index)];
const freedomChoices = [0, ...Array.from({ length: 6 }, (_, index) => ritualRates.freedomMinimum + index)];
const numberFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const fmt = (n: number) => numberFormat.format(n);
const suffixes = affixes.filter(affix => affix.base === "ritual");

export function RitualDeferral({ variant, pasted }: {
  variant: RitualVariant;
  pasted?: { deferralRolls: number[]; freedomCost?: number };
}) {
  const config = ritualVariants[variant];
  const roles = ritualTabletRoles(variant).slice(0, -1);
  const [overrides, setOverrides] = useState<Partial<Record<number, number>>>({});
  const [patientDevotion, setPatient] = useState(true);
  const [matriarch, setMatriarch] = useState(true);
  const [cartography, setCartography] = useState(variant === "city");
  const [effect, setEffect] = useState(0);
  const [freedomOverride, setFreedom] = useState<number>();
  const [baseCost, setBaseCost] = useState("");
  const [observed, setObserved] = useState("");
  const deferralRolls = roles.map((_, index) => overrides[index] ?? (pasted
    ? pasted.deferralRolls[index] ?? 0
    : config.defaultDeferral));
  const freedomCost = freedomOverride ?? (pasted ? pasted.freedomCost ?? 0 : ritualRates.freedomMinimum);
  const options = { slots: config.slots, deferralRolls, patientDevotion, matriarch, partialTranslations: effect, freedomCost, cartography };
  const result = estimateRitualDeferral(options);
  const worst = estimateRitualDeferral({ ...options, partialTranslations: 0 });
  const best = estimateRitualDeferral({ ...options, partialTranslations: ritualRates.jadoMaximum });
  const target = result.margin >= 0 ? "Breakpoint reached" : result.margin >= -5 ? "Near the breakpoint" : "Below the breakpoint";
  const estimatedCost = baseCost === "" ? null : Math.round(Number(baseCost) * Math.max(0, 1 - result.reduction / 100));

  return (
    <div className={styles.calculator}>
      <div className={styles.calculatorHeading}><h3>Deferral calculator</h3>
        <p>{pasted ? "Uses recognized rolls from your pasted Tablets. Review the Atlas options below." : "Try a Tablet setup before crafting or buying."}</p></div>
      <div className={styles.calculatorGrid}>
        <div className={styles.inputs}>
          {roles.map((role, index) => <label key={role.label}>{role.label} deferral
            <select value={deferralRolls[index]} onChange={event => {
              const value = Number(event.target.value);
              setOverrides(previous => ({ ...previous, [index]: value }));
            }}>
              {deferralChoices.map(value => <option key={value} value={value}>{value ? value + "% reduced" : "No roll"}</option>)}
            </select>
          </label>)}
          <label>Freedom of Faith cost
            <select value={freedomCost} onChange={event => setFreedom(Number(event.target.value))}>
              {freedomChoices.map(value => <option key={value} value={value}>{value ? value + "% increased" : "No penalty entered"}</option>)}
            </select>
          </label>
          <div className={styles.choices}>
            <label><input type="checkbox" checked={patientDevotion} onChange={e => setPatient(e.target.checked)} /> Patient Devotion <small>−50% deferral cost</small></label>
            <label><input type="checkbox" checked={matriarch} onChange={e => setMatriarch(e.target.checked)} /> Matriarch’s Power <small>+5% per active Tablet</small></label>
            <label><input type="checkbox" checked={cartography} onChange={e => setCartography(e.target.checked)} /> Cartography <small>−25% Tablet effect</small></label>
            <label>Partial Translations · {effect}% <input type="range" min={0} max={ritualRates.jadoMaximum} value={effect} onChange={e => setEffect(Number(e.target.value))} /></label>
          </div>
        </div>
        <div className={styles.estimate}>
          <dl>
            <div><dt>Tablet effect</dt><dd>{fmt(result.tabletEffect)}%</dd></div>
            <div><dt>Freedom of Faith after scaling</dt><dd>+{fmt(result.freedomImpact)}%</dd></div>
          </dl>
          <div className={styles.breakpoint} data-reached={result.margin >= 0}>
            <div role="status"><strong>{fmt(result.reduction)}%</strong> estimated deferral reduction <span>{target}</span></div>
            <meter aria-label="Estimated progress toward 100% deferral reduction" min={0} max={100} value={Math.max(0, Math.min(100, result.reduction))} />
            <p>{result.margin === 0 ? "Exactly at 100%" : fmt(Math.abs(result.margin)) + " percentage points " + (result.margin >= 0 ? "above" : "below") + " 100%"}</p>
          </div>
          <p>Partial Translations at 0% or 40% · {fmt(worst.reduction)}% / {fmt(best.reduction)}% reduction.</p>
          {variant === "city" && !cartography && <p>Four active Tablets require Cartography in an eligible City. This comparison excludes its penalty.</p>}
          {pasted && pasted.freedomCost === undefined && <p>Paste the unique’s Tribute cost line for an estimate that includes its penalty.</p>}
        </div>
      </div>
      <p className={styles.modelNote}>This estimate assumes additive cost changes and scaled explicit Tablet rolls. Use the deferral cost shown at the altar to confirm the breakpoint. The purchase price is a separate value.</p>
      <Disclosure label="Compare with the altar">
        <div className={styles.observations}>
          <label>Unmodified deferral fee (if known)<input type="number" min={0} max={1000000} value={baseCost} onChange={e => setBaseCost(e.target.validity.valid ? e.target.value : "")} /></label>
          <label>Observed deferral fee<input type="number" min={0} max={1000000} value={observed} onChange={e => setObserved(e.target.validity.valid ? e.target.value : "")} /></label>
          <p>{estimatedCost === null ? "Enter the unmodified fee for the same Favour to estimate its cost in Tribute." :
            `Estimated fee · ${fmt(estimatedCost)} Tribute${observed === "" ? "" : ` | Observed minus estimate · ${Number(observed) - estimatedCost > 0 ? "+" : ""}${fmt(Number(observed) - estimatedCost)} Tribute`}`}</p>
        </div>
      </Disclosure>
    </div>
  );
}

export function RitualSetup() {
  const [variant, setVariant] = useState<RitualVariant>("standard");
  const { targetDeferral } = ritualVariants[variant];
  return (
    <>
      <RitualVariantSelect value={variant} onChange={setVariant} />
      <ol className={styles.loadout} aria-label="Tablet loadout">
        {ritualTabletRoles(variant).map((role, i) => {
          const art = role.filter ? gameAssets.ritualTablet : gameAssets.freedomOfFaith;
          return <li key={role.label}>
            <Image src={art.src} alt="" width={44} height={44} />
            <div><small>Slot {i + 1} · {role.filter ? "Rare Ritual Tablet" : "Unique Ritual Tablet"}</small>
              <h3>{role.label}</h3>
              {role.filter ? <ul>
                <li>{i === 0 ? "+3 additional Favour rerolls" : "60–70% increased Omen chance"}</li>
                <li>{targetDeferral}–30% reduced Deferral Cost</li>
              </ul> : <ul><li>Twice as many Favour rerolls</li><li>Prefer 10% increased Tribute cost</li></ul>}
            </div>
          </li>;
        })}
      </ol>
      <p className={styles.modelNote}>These are target rolls. Start with legal rolls that cover the same roles. {variant === "city"
        ? "The third Rare Tablet can use Omen Chance + Reduced Reroll Cost once the other two cover deferral at the altar."
        : "Patient Devotion and Tablet effect help close the gap to free deferral with two Rare Tablets."}</p>
      <RitualDeferral key={variant} variant={variant} />
      <Disclosure label="Ritual suffixes and useful prefixes">
        <p className={styles.modelNote}>On rare Tablets use up to two prefixes and two suffixes within the unlocked total modifier cap. A modifier family can appear once per Tablet. Rare crafting and higher total caps come from Environment of the Exceptional and Divine Power.</p>
        <ul className={styles.affixes}>
          {suffixes.map(({ id, line, min, max }) => <li key={id}>{line.replace(/^./, character => character.toUpperCase()).replace("#", `${min}–${max}`)}</li>)}
        </ul>
        <p className={styles.modelNote}>Prioritize Pack Size, Monster Rarity, additional Rare or Magic Monsters, and an additional Summoning Circle where useful. Monster Effectiveness and Item Rarity are optional extras.</p>
      </Disclosure>
    </>
  );
}
