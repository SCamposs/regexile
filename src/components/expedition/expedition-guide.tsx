import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Disclosure } from "@/src/components/disclosure";
import { gameAssets } from "@/src/content/game-assets";
import { expeditionSources, expeditionTerms, runes, runeTiers } from "@/src/content/expedition";
import { BlastDiagram } from "./blast-diagram";
import { ExplainTerm } from "./explain-term";
import { RemnantSequence } from "./remnant-sequence";
import styles from "./expedition.module.css";

export function ExpeditionGuide() {
  return (
    <article className={styles.guide}>
      <header className={styles.intro}>
        <p className="breadcrumb">Reference <span>/</span> <strong>PoE2 1.0.0</strong></p>
        <Image className={styles.opulent} src={runes.opulent.art} alt="" width={96} height={96} />
        <h1>Expedition &amp; Remnants</h1>
        <p>Plan a chain of explosives across a Kalguuran dig site. What you unearth first can change the monsters and rewards that come after it.</p>
        <nav className={styles.toc} aria-label="On this page">
          <a href="#field-guide">Recognize the site</a>
          <a href="#blast-order">Blast coverage</a>
          <a href="#remnant-order">Remnant order</a>
          <a href="#opulent-order">Opulent example</a>
          <a href="#rewards">Rewards</a>
        </nav>
      </header>

      <section id="field-guide" className={styles.section} aria-labelledby="field-title">
        <div className={styles.sectionHeading}>
          <h2 id="field-title">Read the excavation site</h2>
          <p>Inspect what each charge reaches before detonating the chain.</p>
        </div>
        <div className={styles.fieldGuide}>
          <figure className={styles.tablet}>
            <Image src={gameAssets.expeditionTablet.src} alt={gameAssets.expeditionTablet.alt} width={108} height={108} />
            <figcaption><strong>Expedition Tablet</strong><span>Adds an Expedition to a Map.</span></figcaption>
          </figure>
          <dl className={styles.fieldNotes}>
            <div><dt>Monster markers</dt><dd>Excavate enemies. Larger markers are more likely to uncover Runic Monsters.</dd></div>
            <div><dt>Buried chests</dt><dd>Excavate loot. A line that names Excavated Chests applies to these rewards.</dd></div>
            <div><dt>Verisium Remnant</dt><dd>Look for a rune-inscribed stone. Open it to read its <ExplainTerm {...expeditionTerms.runeshape} /> and highlighted rune before you detonate.</dd></div>
          </dl>
        </div>
        <div className={styles.footage}>
          <Disclosure label="See the Expedition site in GGG’s gameplay footage">
            <p>Return of the Ancients footage from PoE2 0.5. The excerpt shows the objects and controls used to plan a chain.</p>
            <iframe className={styles.video} loading="lazy" title="GGG’s Expedition gameplay excerpt"
              src="https://www.youtube-nocookie.com/embed/vkCu3V81N74?start=957" width={640} height={360}
              referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
            <a className={styles.sourceLink} href="https://www.youtube.com/watch?v=vkCu3V81N74&t=957s" target="_blank" rel="noreferrer">
              Watch the excavation on YouTube <ArrowUpRight size={15} aria-hidden />
            </a>
            <a className={styles.sourceLink} href="https://www.youtube.com/watch?v=vkCu3V81N74&t=414s" target="_blank" rel="noreferrer">
              See the Remnant and recipe panel in the same reveal <ArrowUpRight size={15} aria-hidden />
            </a>
          </Disclosure>
        </div>
      </section>

      <section id="blast-order" className={styles.section} aria-labelledby="blast-title">
        <div className={styles.sectionHeading}>
          <h2 id="blast-title">Where a modifier starts</h2>
          <p>Excavation modifiers from a Remnant apply from the charge that hits it onward. The line tells you which monsters or chests receive the effect.</p>
        </div>
        <BlastDiagram />
        <div className={styles.lines}>
          <div>
            <code>20% increased Quantity of Items Found in <mark>Excavated Chests</mark></code>
            <p>Chest reward example. Read the recipient at the end of the line.</p>
          </div>
          <div>
            <code><mark>Monsters</mark> are Immune to Cold Damage</code>
            <p>Monster modifier example. Check whether you can deal another damage type before including it.</p>
          </div>
        </div>
        <p className={styles.figureNote}>Separate examples from the Frigid Bluffs Vaal Relic pool. A Vaal Relic has preset modifiers and applies them from its blast through the later excavations.</p>
      </section>

      <section id="remnant-order" tabIndex={-1} className={styles.section} aria-labelledby="remnants-title">
        <div className={styles.sectionHeading}>
          <h2 id="remnants-title">Which Remnants go first?</h2>
          <p>Lead with Remnants that pass a strong rune. Save long recipes with valuable rewards for later so their waves inherit more modifiers.</p>
        </div>
        <div className={styles.priorityGuide}>
          <h3>Grand Expedition rune tiers</h3>
          <p>Fubgun’s 1.0 ranking for which runes to spread.</p>
          <ol className={styles.tiers}>
            {runeTiers.map(({ grade, label, runes: entries }) => (
              <li className={styles.tier} data-tier={grade} key={grade}>
                <span className={styles.tierGrade}><span className="sr-only">Tier </span>{grade}</span>
                <div>
                  <h4>{label}</h4>
                  <ul className={styles.tierRunes}>
                    {entries.map(rune => (
                      <li key={rune.name}>
                        <strong>{rune.name}</strong>
                        <span>{rune.effect}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                {grade === "SS" && <Image className={styles.tierArt} src={runes.opulent.art} alt="" width={64} height={64} unoptimized />}
              </li>
            ))}
          </ol>
        </div>
        <div className={styles.routing}>
          <h3>Read the gold outline before you detonate</h3>
          <p>The game rolls which slot will pass a <ExplainTerm {...expeditionTerms.runic} />. Compare recipes and look at the rune inside that gold outline. Once you complete the Remnant, that rune applies to monsters unearthed by later explosives.</p>
          <p>Spread different runes, since duplicates don’t stack. If Opulent is only available outside the highlighted slot on a strong 7+ rune recipe, consider keeping that Remnant for the end.</p>
        </div>
        <RemnantSequence />
        <div id="wave-order" tabIndex={-1} className={styles.wave}>
          <Disclosure label="Wave order within one Remnant">
            <ol className={styles.waves}>
              <li><strong>First wave</strong><span>First two inscriptions</span></li>
              <li><strong>Next wave</strong><span>Earlier inscriptions + the next one</span></li>
              <li><strong>Following waves</strong><span>Repeat until the sequence is used</span></li>
            </ol>
          </Disclosure>
        </div>
      </section>

      <section id="rewards" tabIndex={-1} className={styles.section} aria-labelledby="rewards-title">
        <div className={styles.sectionHeading}><h2 id="rewards-title">Choose what you unearth</h2></div>
        <dl className={styles.fieldNotes}>
          <div><dt>Remnant rewards</dt><dd>Each <ExplainTerm {...expeditionTerms.runeshape} /> shows a specific reward and the inscriptions that shape the fight. Clear its waves and use <strong>Shatter Remnant</strong> to collect the reward.</dd></div>
          <div><dt>Runic Monsters</dt><dd>These enemies can drop Expedition Logbooks. Prioritize reachable markers when that is your target.</dd></div>
          <div><dt>Chests</dt><dd>Look for chest-specific reward lines before placing the charge. Monster rarity belongs to a different recipient.</dd></div>
          <div><dt>Grand Expeditions</dt><dd>Use an <ExplainTerm {...expeditionTerms.logbook} /> to reveal an Ocean Biome on the Atlas, where larger Expedition sites can appear.</dd></div>
        </dl>
        <Link className={styles.sourceLink} href="/tablets/expedition">Find Expedition Tablet filters <ArrowUpRight size={15} aria-hidden /></Link>
      </section>

      <footer id="sources" className={styles.sourcesFooter}>
        <Disclosure label="Sources">
          <p>PoE2 1.0 references and English game text. The blast diagram and Remnant sequence are original explanatory examples.</p>
          <ul className={styles.sources}>
            {expeditionSources.map(source => (
              <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a><p>{source.detail}</p></li>
            ))}
            <li><a href="https://poe2db.tw/us/Frigid_Bluffs" target="_blank" rel="noreferrer">Frigid Bluffs Vaal Relic modifier pool</a><p>Chest and monster lines used in the blast example.</p></li>
            <li><a href="https://conquestcapped.com/guides/path-of-exile-2/expedition-remnants-runes/" target="_blank" rel="noreferrer">Community walkthrough for 1.0</a><p>Corroborates the Remnant recipe panel, wave order and Shatter Remnant action.</p></li>
            <li><a href="https://poe2db.tw/us/Expedition_Tablet" target="_blank" rel="noreferrer">Expedition Tablet art and item text</a><p>Game artwork provided by the Path of Exile 2 data mirror.</p></li>
          </ul>
        </Disclosure>
      </footer>
    </article>
  );
}
