"use client";

import Image from "next/image";
import { useState } from "react";
import { Button } from "@base-ui/react/button";
import { ArrowDownUp } from "lucide-react";
import { remnantExample, runes } from "@/src/content/expedition";
import { traceRemnants } from "@/src/domain/expedition/sequence";
import styles from "./expedition.module.css";

export function RemnantSequence() {
  const [opulentFirst, setOpulentFirst] = useState(true);
  const [cold, opulent, moon] = remnantExample;
  const order = opulentFirst ? [opulent, cold, moon] : [cold, opulent, moon];
  const trace = traceRemnants(order, "default");
  const recipients = trace[opulentFirst ? 0 : 1].passesTo.length;

  return (
    <div className={styles.sequence} id="opulent-order" tabIndex={-1}>
      <div className={styles.sequenceHeader}>
        <div>
          <h3>See what changes when Opulent goes first</h3>
          <p role="status">Opulent reaches {recipients} later {recipients === 1 ? "Remnant" : "Remnants"}.</p>
        </div>
        <Button className="action" onClick={() => setOpulentFirst(first => !first)}>
          <ArrowDownUp size={16} aria-hidden />{opulentFirst ? "Move Opulent to second" : "Put Opulent first"}
        </Button>
      </div>
      <ol className={styles.track} aria-label="Remnants in blast order">
        {trace.map(({ step, received }, index) => {
          const rune = runes[step.rune];
          return (
            <li className={styles.step} key={step.id} data-opulent={step.rune === "opulent"}>
              <div className={styles.stepHeading}>
                <span className={styles.stepIndex}>{index + 1}</span>
                <strong>{step.rune === "moon" ? "7+ rune recipe" : "Remnant " + (index + 1)}</strong>
              </div>
              <div className={styles.stepRune}>
                <Image className={styles.runeArt} data-tone={rune.tone} src={rune.art} alt="" width={44} height={44} unoptimized />
                <span><strong>{rune.name}</strong><small>Highlighted</small></span>
              </div>
              <div className={styles.inheritance}>
                <small>Inherits</small>
                {received.length ? (
                  <ul>{received.map(origin => (
                    <li key={origin.id} data-opulent={origin.rune === "opulent"}>{runes[origin.rune].name}</li>
                  ))}</ul>
                ) : <span>None yet</span>}
              </div>
            </li>
          );
        })}
      </ol>
      <p className={styles.figureNote}>Example uses the default transfer rule. With Double or Nothing, Double can add another rune and Nothing disables transfer.</p>
    </div>
  );
}
