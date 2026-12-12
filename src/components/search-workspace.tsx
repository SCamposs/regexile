"use client";

import { Button } from "@base-ui/react/button";

import { useEffect, useMemo, useRef, useState } from "react";
import { SearchX, SlidersHorizontal } from "lucide-react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Inspector } from "./inspector";
import { useFavorites } from "./favorites";
import Image from "next/image";

import { RegexEntry } from "@/src/components/regex-entry";
import { WorkspaceShell } from "@/src/components/workspace-shell";
import { farmGuides } from "@/src/content/farms";
import { regexSectionAssets } from "@/src/content/game-assets";
import styles from "./guide-search-results.module.css";
import type { RegexEntry as RegexEntryType, RegexSection } from "@/src/content/regex";
import { filterEntries, filterFarmGuides } from "@/src/lib/search";
import { GuideSearchResults } from "@/src/components/guide-search-results";

const Workbench=dynamic(()=>import("./regex-workbench"));
type Filter = "all" | "high-value" | "multi-pattern" | "historical" | "favorites";

const filterLabels: Record<Filter, string> = {
  all: "All",
  "high-value": "High Value",
  "multi-pattern": "Multi-Pattern",
  favorites: "Favorites",
  historical: "History",
};

function matchesFilter(entry: RegexEntryType, filter: Filter) {
  if (filter === "high-value") return entry.variant === "high-value";
  if (filter === "multi-pattern") return Boolean(entry.requireAllPatterns);
  if (filter === "historical") return entry.verification === "historical";
  return true;
}

export function SearchWorkspace({ sections, selectedSection, initialQuery }: {
  sections: RegexSection[];
  selectedSection: RegexSection;
  initialQuery: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const params=useSearchParams();
  const favorites=useFavorites();
  const filter=(params.get("filter") || "all") as Filter;
  function setFilter(value:Filter) {
    const url=new URL(window.location.href);
    if(value==="all") url.searchParams.delete("filter");
    else url.searchParams.set("filter",value);
    window.history.pushState(null,"",url);
  }
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const restore=()=>setQuery(new URL(window.location.href).searchParams.get("q") ?? "");
    window.addEventListener("popstate",restore);
    const url = new URL(window.location.href);
    if (query) url.searchParams.set("q", query);
    else url.searchParams.delete("q");
    if(url.href!==window.location.href) window.history.replaceState(null,"",url);
    return ()=>window.removeEventListener("popstate",restore);
  }, [query]);


  const baseResults = useMemo(
    () => query.trim() || filter==="favorites"
      ? filterEntries(sections, query)
      : selectedSection.entries.map((entry) => ({ entry, section: selectedSection })),
    [query, sections, selectedSection,filter],
  );

  const availableFilters = useMemo(() => {
    const entries = baseResults.map(({ entry }) => entry);
    return (Object.keys(filterLabels) as Filter[]).filter((key) => key === "all" || key==="favorites" || entries.some((entry) => matchesFilter(entry, key)));
  }, [baseResults]);

  const activeFilter = availableFilters.includes(filter) ? filter : "all";
  const results = baseResults.filter(({entry})=>activeFilter==="favorites"
    ? favorites.includes(entry.id)
    : activeFilter==="historical" ? entry.verification==="historical"
    : entry.verification!=="historical" && matchesFilter(entry,activeFilter));

  const searching = Boolean(query.trim());
  const guides = searching ? filterFarmGuides(farmGuides, query) : [];
  const artwork = searching || activeFilter==="favorites" ? undefined : regexSectionAssets[selectedSection.slug];
  const title = activeFilter==="favorites" ? "Favorites" : searching ? "Search Results" : selectedSection.title;
  const description = searching
    ? `${results.length} regex ${results.length === 1 ? "match" : "matches"} · ${guides.length} farm ${guides.length === 1 ? "guide" : "guides"}`
    : activeFilter==="favorites" ? "Saved filters from this browser." : selectedSection.description;

  return (
    <WorkspaceShell
      sections={sections}
      farms={farmGuides}
      activePath={selectedSection.path}
      query={query}
      onQueryChange={setQuery}
      inputRef={inputRef}
    >
            <section className="section-header" aria-labelledby="page-title">
              <div>
                <p className="breadcrumb">{searching ? "Reference" : selectedSection.group === "maps" ? "Core" : "Tablets"} <span>/</span> <strong>{searching ? "Search" : selectedSection.navigationLabel}</strong></p>
                <h1 id="page-title" className={styles.title}>
                  {artwork && <Image src={artwork.src} alt="" width={48} height={48} />}
                  {title}
                </h1>
                <p aria-live="polite" aria-atomic="true">{description}</p>
              </div>
              {availableFilters.length > 1 ? (
                <div className="entry-filters" role="group" aria-label="Filter entries">
                  {availableFilters.map((key) => (
                    <Button type="button" key={key} aria-pressed={activeFilter === key} onClick={() => setFilter(key)}>{filterLabels[key]}</Button>
                  ))}
                </div>
              ) : null}
            </section>

            <div className="tool-row catalogue-toolbar">
              <Inspector title="Regex workbench" trigger={<><SlidersHorizontal size={15} aria-hidden="true"/> Build a filter</>}>
                <Workbench/>
              </Inspector>
              <span>{activeFilter==="historical" ? "Retired patterns · reference only" : "English · In-game checks pending"}</span>
            </div>
            <GuideSearchResults guides={guides} query={query} />
            {searching && !results.length && activeFilter==="all" && availableFilters.includes("historical") &&
              <button className="action" onClick={()=>setFilter("historical")}>View retired matches in History</button>}
            <div className="entry-list">
              {results.length ? (
                results.map(({ entry, section }) => (
                  <div key={entry.id} id={entry.id} className="search-result-wrap">
                    {searching ? <span className="search-result-context">{section.navigationLabel}</span> : null}
                    <RegexEntry entry={entry} />
                  </div>
                ))
              ) : guides.length ? null : !searching ? (
                <div className="empty-state">
                  <div className="empty-state-icon"><SearchX size={22} aria-hidden="true" /></div>
                  <h2>{activeFilter==="favorites"?"Star a filter to find it here.":"No filters available here yet"}</h2>
                </div>
              ) : (
                <div className="empty-state">
                  <div className="empty-state-icon"><SearchX size={22} aria-hidden="true" /></div>
                  <h2>No matches</h2>
                  <p>Try a farm, modifier or mechanic name.</p>
                  <Button type="button" className="clear-search" onClick={() => {
                    setQuery("");
                    setFilter("all");
                    inputRef.current?.focus();
                  }}>Clear search</Button>
                </div>
              )}
            </div>

            <footer className="legal-note">Regexile is an unofficial Path of Exile 2 community tool and is not affiliated with or endorsed by Grinding Gear Games.</footer>
    </WorkspaceShell>
  );
}
