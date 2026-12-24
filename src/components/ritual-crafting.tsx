import Image from "next/image";
import { RotateCcw } from "lucide-react";
import { ritualCraftCurrencies, ritualCraftSearches } from "@/src/content/ritual-crafting";
import type { RitualVariant } from "@/src/domain/farms/ritual";
import { Disclosure } from "./disclosure";
import { RecipeRegex } from "./recipe-regex";
import styles from "./ritual.module.css";

type CurrencyName = keyof typeof ritualCraftCurrencies;
const currencies = ["transmutation", "augmentation", "alchemy", "regal", "exalted"] as const;

function Currency({ name }: { name: CurrencyName }) {
  return <span className={styles.currency}>
    <Image src={`/game-assets/currency/${name}.webp`} alt="" width={24} height={24} />
    {ritualCraftCurrencies[name]}
  </span>;
}

export function RitualCrafting({ variant }: { variant: RitualVariant }) {
  const tribute = variant === "tribute";
  const engine = tribute ? "Tribute Engine" : "Reroll Engine";
  return (
    <Disclosure label="Bulk Tablet Crafting" className={styles.detailsControl}>
      <div className={styles.crafting}>
        <ol className={styles.craftSteps}>
          <li>
            <h3>Prepare the batch</h3>
            <p>Set aside uncorrupted Ritual Tablets. Take Divine Power and Environment of the Exceptional to craft four-modifier Rare Tablets.</p>
            <ul className={styles.currencies} aria-label="Crafting currencies">
              {currencies.map(name => <li key={name}><Currency name={name} /></li>)}
            </ul>
          </li>
          <li>
            <h3>Make two-modifier Magic Tablets</h3>
            <p>Transmute Normal Tablets. Augment only Magic Tablets that still have one modifier.</p>
          </li>
          <li id="ritual-crafting-triage">
            <div className={styles.craftHeading}>
              <h3>Separate the highlighted Tablets</h3>
              <RecipeRegex title="Bulk Crafting" searches={[tribute ? ritualCraftSearches.tributeBulk : ritualCraftSearches.bulk]} />
            </div>
            <p>Search your Ritual Tablets for {tribute ? "reduced reroll cost" : "extra rerolls"}, deferral reduction or Omen chance. Any roll qualifies for this pass.</p>
            <div className={styles.craftBranches}>
              <div>
                <h4>Highlighted</h4>
                <p>Regal to preserve the useful suffix. Exalt only while the required suffix still has room and the Tablet is below four modifiers.</p>
              </div>
              <div>
                <h4>Unhighlighted</h4>
                <p>Use an Orb of Alchemy to replace the Magic modifiers with four random Rare modifiers.</p>
              </div>
            </div>
          </li>
          <li>
            <h3>Sort the Rare results</h3>
            <p>Run each <a href="#ritual-tablet-loadout">Engine search</a> separately. Keep {tribute ? "reduced reroll cost" : "extra rerolls"} plus deferral for the {engine}, and Omen chance plus deferral for the Omen Engine. Set aside incomplete Tablets for reforging.</p>
            <p>{variant === "city" ? "Keep an extra Omen Engine for your fourth slot, or the Omen chance and reroll-cost pair if deferral is covered."
              : "Pair one of each Engine with a separate Freedom of Faith."}</p>
          </li>
          <li>
            <h3>Check the final rolls</h3>
            <p>Compare the results with the target rolls on the cards. Use a <Currency name="divine" /> only when the potential improvement justifies the cost.</p>
          </li>
        </ol>
        <div className={styles.reforge}>
          <h3><RotateCcw size={16} aria-hidden /> Reforge the leftovers</h3>
          <ol>
            <li>Put three unwanted Rare Ritual Tablets of the same base in the Forgemaster’s Bench. Check its preview, then identify the replacement.</li>
            <li>Run the <a href="#ritual-tablet-loadout">Engine searches</a> first to keep any completed combinations. Apply the <a href="#ritual-crafting-triage">bulk search</a> to the rest.</li>
            <li>Skip Regal on reforged Rares. Use one Exalted Orb on a three-modifier result only if the required suffix has room. Set aside Tablets with full suffixes.</li>
            <li>Check both combinations again. Return the failed Tablets to the next batch until you have the Engines you need or fewer than three eligible Tablets.</li>
          </ol>
        </div>
      </div>
    </Disclosure>
  );
}
