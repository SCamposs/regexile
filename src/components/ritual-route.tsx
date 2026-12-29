"use client";

import { useState } from "react";
import { ArrowRight, Coins, Gift, Hourglass, Repeat2, Route, ShoppingBag } from "lucide-react";
import { ritualCities, ritualProliferations } from "@/src/content/ritual";
import type { RitualVariant } from "@/src/domain/farms/ritual";
import { Disclosure } from "./disclosure";
import { CheckboxField } from "./form-controls";
import styles from "./ritual.module.css";

function OmenIcon() {
  return <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
    <path d="m12 2.5 7.5 5v9l-7.5 5-7.5-5v-9zM4.5 12c4.5-5.5 10.5-5.5 15 0-4.5 5.5-10.5 5.5-15 0Z" />
    <path d="M12 9.5v5" />
  </svg>;
}

const economy = [
  { label: "Earn Tribute", detail: "Clear every altar.", Icon: Coins },
  { label: "Reroll Favours", detail: "Spend on fresh boards.", Icon: Repeat2 },
  { label: "Find Omens", detail: "See more chances to find one.", Icon: OmenIcon },
  { label: "Defer", detail: "Preserve unaffordable rewards.", Icon: Hourglass },
  { label: "Buy later", detail: "Redeem when affordable.", Icon: ShoppingBag },
];

const stages = [
  ["Map 1", "Boss first", "Build a reserve before bonuses stack."],
  ["Map 2", "Boss first", "Go faster with +25% Tribute and room to spend."],
  ["Map 3", "Situational", "Still tight after two maps? Repeat the boss."],
  ["Maps 4–6", "Fast route", "Cut backtracking unless Tribute runs low."],
];

export function RitualRoute({ variant }: { variant: RitualVariant }) {
  const tribute = variant === "tribute";
  const [extended, setExtended] = useState(tribute);
  const maps = extended ? 6 : 5;
  const example = <>
      <ol className={styles.chain} aria-label="Tribute economy">
        {economy.map(({ label, detail, Icon }) => <li key={label}><Icon size={18} aria-hidden /><strong>{label}</strong><small>{detail}</small></li>)}
      </ol>
      <div className={styles.routeHeader}>
        <h3>How bonuses build across the Rite</h3>
        <CheckboxField checked={extended} onChange={setExtended}>Ongoing Chants</CheckboxField>
      </div>
      <p className={styles.modelNote}>Example route with {maps} maps. Proliferations stay active on subsequent Rite maps. Check the available choices before committing.</p>
      <ol className={styles.route} aria-label="Example Rite maps">
        {Array.from({ length: maps }, (_, i) => <li key={i}>
          <span>Map {i + 1}</span>
          <strong>{i ? ritualProliferations[i - 1].label : "Start the Rite"}</strong>
          <small>{i > 1 ? `Carries ${i - 1} prior ${i === 2 ? "bonus" : "bonuses"}` : i ? "First Proliferation" : "Opening map"}</small>
        </li>)}
      </ol>
      <div className={styles.routeNotes}>
        <div>
          <h3><Route size={17} aria-hidden /> Foretold Proliferation</h3>
          <ol>{ritualProliferations.map(({ label, benefit }) => <li key={label}><strong>{label}</strong><span>{benefit}</span></li>)}</ol>
        </div>
        <div>
          <h3><Gift size={18} aria-hidden /> Foretold Bounty</h3>
          <p>The named Favour is added to that map’s first board. A valuable Bounty can justify changing the route. Check the price and reserve Tribute for it.</p>
          {variant === "city" && <h3>Boss altar routing</h3>}
          <p>Later altars can revive monsters from earlier altars. Lead with a high-value group when safe. Clear every altar and collect the map’s Effigy Piece.</p>
        </div>
      </div>
  </>;
  if (variant === "city") return example;
  return <>
    <div className={styles.cycle}>
      <h3>First altar per Head</h3>
      <p>Complete the Ritual containing the Map Boss first. Killing the boss alone is not enough for it to return at later altars. If there’s no boss altar or a repeat is risky, start with the densest pack, preferably rares.</p>
      <ol aria-label="Altar order per Head with Ongoing Chants">
        {stages.map(([map, action, tip]) => <li key={map}><span>{map}</span><strong>{action}</strong><small>{tip}</small></li>)}
      </ol>
      <p><strong>Reset at each new Head.</strong> With Ongoing Chants, count six maps per Rite. On a fresh run, maps 7–10 are maps 1–4 of the next Head. Resume an unfinished Rite where you left off. Track Tablet uses separately.</p>
      <p><strong>Reserve ~1,000 Tribute per reroll left</strong> plus 500–1,000 for purchases and deferrals when possible. {tribute
        ? "Cheaper rerolls let you switch to faster routes sooner and buy valuable Favours directly."
        : "Extra boards cost more Tribute. Keep starting with the boss until you can reroll, defer and buy comfortably."}</p>
    </div>
    <Disclosure label="When to take the faster route">
      <div className={styles.cycle}>
        <p>On map 1, repeating the boss can earn extra Tribute even for strong builds. On map 2, a 25% increased Tribute Proliferation only helps if you see a surplus. From map 3, skip the detour when accumulated bonuses leave enough for every reroll, important deferrals and purchases.</p>
        <p>With 11 rerolls left, allow about 11,500–12,000 Tribute. This conservative estimate can exceed the actual cost by a wide margin with discounts, free rerolls or other modifiers. Check the altar price.</p>
        <p>Start each Head without counting on previous bonuses. For ten fresh maps, bring two Heads. Preserved Tablet uses may outlast the Rite. Replace Freedom of Faith when it runs out.</p>
      </div>
    </Disclosure>
    <Disclosure label="Example Rite and Proliferations">{example}</Disclosure>
  </>;
}

export function RitualCities() {
  return (
    <>
      <ul className={styles.cities} aria-label="Cities, Citadels and fragments">
        {ritualCities.map(({ city, citadel, fragment }) => <li key={city}>
          <span>{city}</span><ArrowRight size={14} aria-hidden /><strong>{citadel}</strong><small>{fragment}</small>
        </li>)}
      </ul>
      <p className={styles.modelNote}>Standard maps use three slots with a six-mod Waystone. In Cities, check that the fourth slot and all four Tablets are active before opening the map. Citadels and special maps can restrict Tablets. If one is greyed out in the Map Device, review its tooltip and use the Standard setup if three Ritual Tablets still apply.</p>
      <p className={styles.modelNote}>Cartography uses the same choice as the Citadel Pinnacle of Power and surrounding-map specializations. Run a Citadel when it fits the chain. In 1.0, Waystone Drop Chance on the Waystone still scales additional Crisis Fragments. Increased Waystones Found on Tablets does not.</p>
    </>
  );
}
