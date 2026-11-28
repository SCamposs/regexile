import { CircleAlert, FlaskConical, Info } from "lucide-react";

import { CopyButton } from "@/src/components/copy-button";
import { Disclosure } from "@/src/components/disclosure";
import type { RegexEntry as RegexEntryType } from "@/src/content/regex";

function VerificationLabel({ entry }: { entry: RegexEntryType }) {
  if (entry.verification === "verified") {
    return null;
  }

  if (entry.verification === "experimental") {
    return <span className="verification verification-experimental"><FlaskConical size={13} aria-hidden="true" /> Experimental</span>;
  }

  return <span className="verification verification-pending"><CircleAlert size={13} aria-hidden="true" /> Needs verification</span>;
}

function PatternBar({ value, label }: { value: string; label?: string }) {
  return (
    <div className="pattern-bar">
      <code title={value}>{value}</code>
      <CopyButton value={value} label={label} />
    </div>
  );
}

function MultiPattern({ entry, value }: { entry: RegexEntryType; value: string }) {
  return (
    <>
      <PatternBar value={value} label={entry.combinedCopyLabel ?? "Copy combined"} />
      <Disclosure className="pattern-parts" label={`Individual filters (${entry.patterns.length})`}>
        <div className="requirements-grid">
          {entry.patterns.map((pattern, index) => (
            <div className="requirement" key={pattern.value}>
              <span className="requirement-label">{pattern.label ?? `Requirement ${index + 1}`}</span>
              <div className="requirement-pattern">
                <code>{pattern.value}</code>
                <CopyButton value={pattern.value} />
              </div>
            </div>
          ))}
        </div>
      </Disclosure>
    </>
  );
}

export function RegexEntry({ entry, heading: Heading = "h2" }: {
  entry: RegexEntryType;
  heading?: "h2" | "h3" | "h4";
}) {
  return (
    <article className="regex-entry" data-variant={entry.variant ?? "default"}>
      <div className="entry-topline">
        <div className="entry-title-group">
          <Heading className="entry-title">{entry.title}</Heading>
          {entry.variant === "high-value" ? (
            <span className="entry-badge entry-badge-gold">High value</span>
          ) : entry.variant === "warning" ? (
            <span className="entry-badge entry-badge-danger"><span aria-hidden="true">!</span> Warning</span>
          ) : null}
          <span className="entry-category">{entry.category}</span>
        </div>
        <VerificationLabel entry={entry} />
      </div>

      {entry.description ? <p className="entry-description">{entry.description}</p> : null}

      {entry.requireAllPatterns && entry.combinedPattern ? (
        <MultiPattern entry={entry} value={entry.combinedPattern} />
      ) : entry.patterns[0] ? (
        <PatternBar value={entry.patterns[0].value} />
      ) : (
        <div className="pending-pattern">
          <CircleAlert size={15} aria-hidden="true" />
          <span>Copyable pattern withheld until the English modifier is confirmed.</span>
        </div>
      )}

      {entry.notes?.length ? (
        <ul className="entry-notes" aria-label="Notes">
          {entry.notes.map((note) => (
            <li key={note}><Info size={13} aria-hidden="true" /><span>{note}</span></li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
