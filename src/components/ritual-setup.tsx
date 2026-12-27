"use client";

import Image from "next/image";
import { useId, useState } from "react";
import { Meter } from "@base-ui/react/meter";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Check } from "lucide-react";
import { Disclosure } from "./disclosure";
import { CheckboxField, NumericField, SelectField, SliderField } from "./form-controls";
import { gameAssets } from "@/src/content/game-assets";
import { ritualCraftSearches, tributeSingleSearches } from "@/src/content/ritual-crafting";
import { RecipeRegex } from "./recipe-regex";
import { RitualCrafting } from "./ritual-crafting";
import affixes from "@/src/domain/farms/tablet-affixes-1-0-0.json";
import {
  estimateRitualDeferral, ritualRates, ritualTabletRoles, ritualVariants, type RitualVariant,
} from "@/src/domain/farms/ritual";
import styles from "./ritual.module.css";

const maxTributeFee = 1_000_000;

function isTributeFee(value: number | null): value is number {
  return value !== null && Number.isInteger(value) && value >= 0 && value <= maxTributeFee;
}

export function RitualVariantSelect({ value, onChange, includeTribute }: {
  value: RitualVariant; onChange: (value: RitualVariant) => void; includeTribute: boolean;
}) {
  const name = useId();
  const variants: RitualVariant[] = includeTribute ? ["tribute", "standard", "city"] : ["standard", "city"];
  return (
    <div className={styles.variants}>
      <p id={name}>Map setup</p>
      <RadioGroup aria-labelledby={name} className={styles.variantOptions} value={value} onValueChange={onChange}>
        {variants.map(id => (
          <Radio.Root key={id} value={id} className={styles.variant} nativeButton render={<button type="button" />}>
            <span><strong>{includeTribute && id !== "tribute" ? (id === "standard" ? "Reroll Engine" : "Citadel") : ritualVariants[id].label}</strong><small>{ritualVariants[id].slots} Tablets</small></span>
            <span className={styles.radioMark} aria-hidden><Radio.Indicator><Check size={13} /></Radio.Indicator></span>
          </Radio.Root>
        ))}
      </RadioGroup>
    </div>
  );
}

const deferralChoices = [0, ...Array.from({ length: 11 }, (_, index) => ritualRates.deferralMinimum + index)]
  .map(value => ({ value: String(value), label: value ? value + "% reduced" : "No roll" }));
const freedomChoices = [0, ...Array.from({ length: 6 }, (_, index) => ritualRates.freedomMinimum + index)]
  .map(value => ({ value: String(value), label: value ? value + "% increased" : "No penalty entered" }));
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
  const [baseCost, setBaseCost] = useState<number | null>(null);
  const [observed, setObserved] = useState<number | null>(null);
  const deferralRolls = roles.map((_, index) => overrides[index] ?? (pasted
    ? pasted.deferralRolls[index] ?? 0
    : config.defaultDeferral));
  const freedomCost = freedomOverride ?? (pasted ? pasted.freedomCost ?? 0 : ritualRates.freedomMinimum);
  const options = { slots: config.slots, deferralRolls, patientDevotion, matriarch, partialTranslations: effect, freedomCost, cartography };
  const result = estimateRitualDeferral(options);
  const worst = estimateRitualDeferral({ ...options, partialTranslations: 0 });
  const best = estimateRitualDeferral({ ...options, partialTranslations: ritualRates.jadoMaximum });
  const target = result.margin >= 0 ? "Breakpoint reached" : result.margin >= -5 ? "Near the breakpoint" : "Below the breakpoint";
  const estimatedCost = isTributeFee(baseCost) ? Math.round(baseCost * Math.max(0, 1 - result.reduction / 100)) : null;
  const difference = estimatedCost !== null && isTributeFee(observed) ? observed - estimatedCost : null;

  return (
    <div className={styles.calculator} id={pasted ? undefined : "deferral-calculator"}>
      <div className={styles.calculatorHeading}><h3>Deferral calculator</h3>
        {!pasted && <a href="#ritual-navigation">Back to shortcuts</a>}
        <p>{pasted ? "Uses recognized rolls from your pasted Tablets. Review the Atlas options below." : "Try a Tablet setup before crafting or buying."}</p></div>
      <div className={styles.calculatorGrid}>
        <div className={styles.inputs}>
          {roles.map((role, index) => <SelectField key={role.label} label={role.label + " deferral"}
            value={deferralRolls[index]} options={deferralChoices}
            onChange={value => setOverrides(previous => ({ ...previous, [index]: Number(value) }))} />)}
          <SelectField label="Freedom of Faith cost" value={freedomCost} options={freedomChoices}
            onChange={value => setFreedom(Number(value))} />
          <div className={styles.choices}>
            <CheckboxField checked={patientDevotion} onChange={setPatient}>Patient Devotion <small>−50% deferral cost</small></CheckboxField>
            <CheckboxField checked={matriarch} onChange={setMatriarch}>Matriarch’s Power <small>+5% per active Tablet</small></CheckboxField>
            {variant !== "tribute" && <CheckboxField checked={cartography} onChange={setCartography}>Cartography <small>−25% Tablet effect</small></CheckboxField>}
            <SliderField label="Partial Translations" value={effect} max={ritualRates.jadoMaximum} onChange={setEffect} />
          </div>
        </div>
        <div className={styles.estimate}>
          <dl>
            <div><dt>Tablet effect</dt><dd>{fmt(result.tabletEffect)}%</dd></div>
            <div><dt>Freedom of Faith after scaling</dt><dd>+{fmt(result.freedomImpact)}%</dd></div>
          </dl>
          <div className={styles.breakpoint} data-reached={result.margin >= 0}>
            <div role="status"><strong>{fmt(result.reduction)}%</strong> estimated deferral reduction <span>{target}</span></div>
            <Meter.Root aria-label="Estimated progress toward 100% deferral reduction" value={Math.max(0, Math.min(100, result.reduction))}>
              <Meter.Track className={styles.meterTrack}><Meter.Indicator className={styles.meterFill} /></Meter.Track>
            </Meter.Root>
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
          <NumericField label="Unmodified deferral fee (if known)" min={0} max={maxTributeFee} value={baseCost} onChange={setBaseCost} />
          <NumericField label="Observed deferral fee" min={0} max={maxTributeFee} value={observed} onChange={setObserved} />
          <p>{estimatedCost === null ? "Enter the unmodified fee for the same Favour to estimate its cost in Tribute." :
            `Estimated fee · ${fmt(estimatedCost)} Tribute${difference === null ? "" : ` | Observed minus estimate · ${difference > 0 ? "+" : ""}${fmt(difference)} Tribute`}`}</p>
        </div>
      </Disclosure>
    </div>
  );
}

export function RitualSetup({ variant }: { variant: RitualVariant }) {
  const { targetDeferral } = ritualVariants[variant];
  return (
    <>
      {variant === "tribute" && <div className={styles.tributeTargets}>
        <strong><b>50%+</b> combined deferral reduction</strong>
        <span>Aim for 55–60% across the two Rare Tablets. Start from a 0% Partial Translations roll when budgeting.</span>
      </div>}
      <ol id="ritual-tablet-loadout" className={styles.loadout} aria-label="Tablet loadout">
        {ritualTabletRoles(variant).map((role, i) => {
          const art = role.filter ? gameAssets.ritualTablet : gameAssets.freedomOfFaith;
          const searches = [ritualCraftSearches[role.filter ?? "freedom"]];
          const roleSearches = variant === "city" && i === 2
            ? [...searches, ritualCraftSearches["ritual-omen-reroll-cost"]] : searches;
          return <li key={role.label}>
            <Image src={art.src} alt="" width={44} height={44} />
            <div><small>Slot {i + 1} · {role.filter ? "Rare Ritual Tablet" : "Unique Ritual Tablet"}</small>
              <div className={styles.tabletTitle}>
                <h3>{role.label}</h3>
                <RecipeRegex title={role.label} searches={roleSearches} />
              </div>
              {role.filter ? <ul>
                <li>{i === 0 ? (variant === "tribute" ? "25–30% reduced reroll cost. Aim for 30%." : "+3 additional Favour rerolls")
                  : variant === "tribute" ? "60–70% increased Omen chance. Prefer 65%+ when affordable." : "60–70% increased Omen chance"}</li>
                <li>{targetDeferral}–30% reduced Deferral Cost</li>
              </ul> : <ul><li>Twice as many Favour rerolls</li><li>Prefer 10% increased Tribute cost</li>{variant === "tribute" && <li>Cover ten maps. Swap in a second five-use copy if needed.</li>}</ul>}
            </div>
          </li>;
        })}
      </ol>
      <p className={styles.modelNote}>These are target rolls. Start with legal rolls that cover the same roles. {variant === "city"
        ? "The third Rare Tablet can use Omen Chance + Reduced Reroll Cost once the other two cover deferral at the altar."
        : "Patient Devotion and Tablet effect help close the gap to free deferral with two Rare Tablets."}</p>
      {variant === "tribute" && <p className={styles.modelNote}>On the Tribute Engine, Pack Size and more Rare or Magic monsters are useful secondary rolls. Patient Devotion adds 50% reduced deferral cost. Matriarch’s Power and Partial Translations scale explicit Tablet modifiers, including Freedom of Faith’s increased Tribute cost. Check the resulting fee on the altar.</p>}
      <RitualCrafting variant={variant} />
      {variant === "tribute" && <Disclosure className={styles.detailsControl} label="Individual modifier searches">
        <RecipeRegex title="Essential Tribute Economy modifiers" searches={tributeSingleSearches} />
      </Disclosure>}
      <RitualDeferral key={variant} variant={variant} />
      <Disclosure className={styles.detailsControl} label="Ritual suffixes and useful prefixes">
        <p className={styles.modelNote}>On rare Tablets use up to two prefixes and two suffixes within the unlocked total modifier cap. A modifier family can appear once per Tablet. Rare crafting and higher total caps come from Environment of the Exceptional and Divine Power.</p>
        <ul className={styles.affixes}>
          {suffixes.map(({ id, line, min, max }) => <li key={id}>{line.replace(/^./, character => character.toUpperCase()).replace("#", `${min}–${max}`)}</li>)}
        </ul>
        <p className={styles.modelNote}>Prioritize Pack Size, Monster Rarity, additional Rare or Magic Monsters, and an additional Summoning Circle where useful. Monster Effectiveness and Item Rarity are optional extras.</p>
      </Disclosure>
    </>
  );
}
