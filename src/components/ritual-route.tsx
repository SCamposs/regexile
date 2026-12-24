"use client";

import { useState } from "react";
import { ArrowRight, Coins, Gift, Hourglass, Repeat2, Route, ShoppingBag } from "lucide-react";
import { ritualCities, ritualProliferations } from "@/src/content/ritual";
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

export function RitualRoute({ tribute = false }: { tribute?: boolean }) {
  const [extended, setExtended] = useState(tribute);
  const maps = extended ? 6 : 5;
  return (
    <>
      <ol className={styles.chain} aria-label="Tribute economy">
        {economy.map(({ label, detail, Icon }) => <li key={label}><Icon size={18} aria-hidden /><strong>{label}</strong><small>{detail}</small></li>)}
      </ol>
      {tribute && <p className={styles.modelNote}>Open the Rite with Head of the King at Caer Tarth. With Ongoing Chants, each Head covers a six-map Rite. Track the Rite and remaining Tablet uses separately. Tablet-use preservation can stretch the batch. Replace Freedom of Faith when its uses run out, and start the next Head after the current Rite ends. The ten-map batch can finish before the second Rite ends.</p>}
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
          <h3>Boss altar routing</h3>
          <p>Later altars revive monsters from earlier altars. Lead with a high-value group if it fits the route. In the Rite, earlier map bosses return in the last Ritual of subsequent maps. Clear the map’s altars and collect its Effigy Piece without unnecessary backtracking.</p>
        </div>
      </div>
    </>
  );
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
