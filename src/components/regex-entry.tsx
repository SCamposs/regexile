"use client";

import { Button } from "@base-ui/react/button";
import dynamic from "next/dynamic";
import { Fragment, useState } from "react";
import { Inspector } from "./inspector";
import { toggleFavorite, useFavorites } from "./favorites";
import { CircleAlert, FlaskConical, Info, Star, ScanSearch } from "lucide-react";

import { CopyButton } from "@/src/components/copy-button";
import { TABLET_DATA, TABLET_REVISION_URL } from "@/src/config/game";
import { Disclosure } from "@/src/components/disclosure";
import type { RegexEntry as RegexEntryType } from "@/src/content/regex";

const RegexWorkbench = dynamic(()=>import("./regex-workbench"),{loading:()=> <p role="status">Loading filters…</p>});

function VerificationLabel({ entry }: { entry: RegexEntryType }) {
  if (entry.verification === "dataset" || entry.verification === "needs-verification") {
    return null;
  }

  if (entry.verification === "experimental") {
    return <span className="verification verification-experimental"><FlaskConical size={13} aria-hidden="true" /> Experimental</span>;
  }

  return <span className="verification verification-pending"><CircleAlert size={13} aria-hidden="true" /> Historical · {entry.historicalPatch}</span>;
}

function PatternBar({ value, label }: { value: string; label?: string }) {
  return (
    <div className="pattern-bar">
      <code title={value}>{value.includes('" "') ? value.split(/(?<=") (?=")/).map((part, index) => (
        <Fragment key={index}>{index > 0 && " "}<span>{part}</span></Fragment>
      )) : value}</code>
      <CopyButton value={value} label={label} keepLabel />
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
                <CopyButton value={pattern.value} keepLabel />
              </div>
            </div>
          ))}
        </div>
      </Disclosure>
    </>
  );
}

export function RegexEntry({ entry, heading: Heading = "h2", farmRevision, showCategory = true, origin, onUnfavorite }: {
  entry: RegexEntryType;
  showCategory?: boolean;
  origin?: string;
  onUnfavorite?: () => void;
  heading?: "h2" | "h3" | "h4";
  farmRevision?: "0.5.5" | "1.0.0";
}) {
  const favorites=useFavorites();
  const [storageError,setStorageError]=useState(false);
  const [justStarred,setJustStarred]=useState(false);
  const starred = favorites.includes(entry.id);
  const retired=entry.verification==="historical";
  return (
    <article className="regex-entry" data-variant={retired?"default":entry.variant ?? "default"}>
      <div className="entry-topline">
        <div className="entry-title-group">
          <Heading className="entry-title">{entry.title}</Heading>
          {!retired && entry.variant === "high-value" ? (
            <span className="entry-badge entry-badge-gold">High value</span>
          ) : entry.variant === "warning" ? (
            <span className="entry-badge entry-badge-danger"><span aria-hidden="true">!</span> Warning</span>
          ) : null}
          {showCategory && <span className="entry-category">
            {origin && entry.category !== origin && entry.category !== origin + " Tablet" ? origin + " · " : ""}
            {entry.category}
          </span>}
        </div>
        {retired ? <VerificationLabel entry={entry} /> : farmRevision !== "0.5.5" && <div className="tool-row row-actions">
          <Inspector title={entry.title} trigger={<><ScanSearch size={15} aria-hidden="true"/> Test &amp; edit</>}>
            <RegexWorkbench entryId={entry.id} archived={farmRevision === "1.0.0"}/>
          </Inspector>
          <Button className="action favorite-action" aria-pressed={starred} aria-label={"Favorite " + entry.title}
            data-just-starred={justStarred || undefined} onAnimationEnd={() => setJustStarred(false)}
            onClick={() => {
              const saved = toggleFavorite(entry.id);
              setStorageError(!saved);
              setJustStarred(saved && !starred);
              if (saved && starred) onUnfavorite?.();
            }}>
            <Star size={16} fill={starred?"currentColor":"none"} aria-hidden="true"/>
          </Button>
        </div>}
      </div>

      {storageError && <p role="alert">Unable to save favorites. Enable browser storage to try again.</p>}
      {retired ? <details><summary>Retired in the 1.0 dataset · view original</summary>
        <p>The reviewed modifier pool includes +1. The +2 filter is kept for reference.</p>
        <p><a href={TABLET_REVISION_URL} target="_blank" rel="noreferrer">{TABLET_DATA.revision}</a> · {TABLET_DATA.date}</p>
        {entry.sources?.map(source=><p key={source.url}>
          Earlier reference · <a href={source.url} target="_blank" rel="noreferrer">{source.name}</a> · {source.verifiedAt}
        </p>)}
        <code>{entry.combinedPattern ?? entry.patterns[0].value}</code>
      </details> : <>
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
      </>}
    </article>
  );
}
