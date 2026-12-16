import { blastCoverage } from "@/src/domain/expedition/sequence";
import styles from "./expedition.module.css";

const blasts = [
  { x: 105, y: 110, label: "Earlier charge", detail: "Its excavation is unaffected by this Relic." },
  { x: 315, y: 87, label: "Charge hits Relic", detail: "The modifier starts with this excavation." },
  { x: 522, y: 111, label: "Later charge", detail: "The modifier applies here as well." },
];
const coverage = blastCoverage(1, blasts.length);

export function BlastDiagram() {
  return (
    <figure className={styles.blastFigure}>
      <svg viewBox="0 0 630 210" className={styles.blastMap} aria-hidden="true">
        <path className={styles.contour} d="M0 59Q76 16 166 57T317 48T467 34T630 51M0 74Q76 31 166 72T317 63T467 49T630 66M0 165Q102 127 166 156T320 149T443 164T630 150M0 182Q102 144 166 173T320 166T443 181T630 167" />
        <path className={styles.inactiveFuse} d="M22 123L105 110L315 87" />
        <path className={styles.activeFuse} d="M315 87L522 111L607 121" />
        {blasts.map(({ x, y }, index) => (
          <g key={x} transform={`translate(${x} ${y})`} data-reach={coverage[index]}>
            <circle className={styles.footprint} r="61" />
            <path className={styles.mapTicks} d="M-72 0h10M62 0h10M0 -72v10M0 62v10" />
            <circle className={styles.blastNode} r="17" />
            <text className={styles.blastNumber} textAnchor="middle" dominantBaseline="central">{index + 1}</text>
          </g>
        ))}
        <path className={styles.relic} d="M347 104l13 13-13 13-13-13Z" />
        <path className={styles.activeFuse} d="m597 111 10 10-13 7" />
      </svg>
      <figcaption>
        <ol className={styles.blastLabels}>
          {blasts.map(({ label, detail }, index) => (
            <li key={label} data-reach={coverage[index]}>
              <span className={styles.blastLabelIndex}>{index + 1}</span>
              <div><strong>{label}</strong><p>{detail}</p></div>
            </li>
          ))}
        </ol>
      </figcaption>
    </figure>
  );
}
