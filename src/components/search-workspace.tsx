"use client";

import { Button } from "@base-ui/react/button";

import { useMemo, useRef, useSyncExternalStore } from "react";
import { SearchX, SlidersHorizontal } from "lucide-react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Inspector } from "./inspector";
import { useFavorites } from "./favorites";
import Image from "next/image";

import { RegexEntry } from "@/src/components/regex-entry";
import { WorkspaceShell } from "@/src/components/workspace-shell";
import { farmGuides } from "@/src/content/farms";
import { archivedFarmSearchGuides } from "@/src/content/farm-history";
import { regexSectionAssets } from "@/src/content/game-assets";
import styles from "./guide-search-results.module.css";
import type { RegexEntry as RegexEntryType, RegexSection } from "@/src/content/regex";
import { filterEntries, filterFarmGuides, findReferenceTopic } from "@/src/lib/search";
import { ReferenceSearchResult } from "@/src/components/reference-search-result";
import { expeditionTopic } from "@/src/content/reference-topics";
import Link from "next/link";
import { GuideSearchResults, SearchJumps } from "@/src/components/guide-search-results";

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
  if (filter === "historical") return entry.verification === "historical";
  if (entry.verification === "historical") return false;
  if (filter === "high-value") return entry.variant === "high-value";
  if (filter === "multi-pattern") return Boolean(entry.requireAllPatterns);
  return true;
}

function watchQuery(notify:()=>void) {
  window.addEventListener("popstate",notify);
  window.addEventListener("regexile-query",notify);
  return ()=>{
    window.removeEventListener("popstate",notify);
    window.removeEventListener("regexile-query",notify);
  };
}
function setQuery(value:string) {
  const url=new URL(window.location.href);
  if(value) url.searchParams.set("q",value);
  else url.searchParams.delete("q");
  if(url.href===window.location.href) return;
  window.history.replaceState(null,"",url);
  window.dispatchEvent(new Event("regexile-query"));
}

export function SearchWorkspace({ sections, selectedSection, initialQuery }: {
  sections: RegexSection[];
  selectedSection: RegexSection;
  initialQuery: string;
}) {
  const query = useSyncExternalStore(watchQuery,()=>new URL(window.location.href).searchParams.get("q")??"",()=>initialQuery);
  const params=useSearchParams();
  const favorites=useFavorites();
  const requested=params.get("filter");
  const filter:Filter=requested && Object.hasOwn(filterLabels,requested) ? requested as Filter : "all";
  function setFilter(value:Filter) {
    const url=new URL(window.location.href);
    if(value==="all") url.searchParams.delete("filter");
    else url.searchParams.set("filter",value);
    if(url.href!==window.location.href) window.history.pushState(null,"",url);
  }
  const inputRef = useRef<HTMLInputElement>(null);
  const favoritesFilter = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

  function restoreFavoriteFocus(index: number) {
    requestAnimationFrame(() => {
      const stars = list.current?.querySelectorAll<HTMLButtonElement>(".favorite-action");
      (stars?.[index] ?? stars?.[index - 1] ?? favoritesFilter.current)?.focus();
    });
  }

  const baseResults = useMemo(
    () => query.trim() || filter==="favorites"
      ? filterEntries(sections, query)
      : selectedSection.entries.map((entry) => ({ entry, section: selectedSection })),
    [query, sections, selectedSection,filter],
  );

  const availableFilters = useMemo(() => {
    const entries = baseResults.map(({ entry }) => entry);
    return (Object.keys(filterLabels) as Filter[]).filter((key) => key === "all" || key==="favorites" || key===filter || entries.some((entry) => matchesFilter(entry, key)));
  }, [baseResults,filter]);

  const results = baseResults.filter(({entry})=>matchesFilter(entry,filter) &&
    (filter!=="favorites" || favorites.includes(entry.id)));

  const searching = Boolean(query.trim());
  const showOrigin = searching || filter === "favorites";
  const sectionCategory = selectedSection.group === "maps" ? "Maps" :
    selectedSection.slug === "general" ? "General Tablet" : selectedSection.navigationLabel + " Tablet";
  const guides = searching ? filterFarmGuides(farmGuides, query) : [];
  const archived = searching ? filterFarmGuides(archivedFarmSearchGuides, query) : [];
  const reference = searching ? findReferenceTopic(query) : undefined;
  const artwork = searching || filter==="favorites" ? undefined : regexSectionAssets[selectedSection.slug];
  const title = filter==="favorites" ? "Favorites" : searching ? "Search Results" : selectedSection.title;
  const description = searching
    ? `${results.length} regex ${results.length === 1 ? "match" : "matches"} · ${guides.length} current · ${archived.length} archived${reference ? " · 1 reference" : ""}`
    : filter==="favorites" ? "Saved filters from this browser." :
      filter==="historical" ? "Retired filters are available here for reference." : selectedSection.description;
  const retiredOnly=searching && !results.length && filter==="all" && availableFilters.includes("historical");

  return (
    <WorkspaceShell
      sections={sections}
      activePath={selectedSection.path}
      query={query}
      onQueryChange={setQuery}
      inputRef={inputRef}
    >
            <section className="section-header catalogue-header" aria-labelledby="page-title">
              <div>
                <h1 id="page-title" className={styles.title}>
                  {artwork && <Image src={artwork.src} alt="" width={48} height={48} />}
                  {title}
                </h1>
                <p aria-live="polite" aria-atomic="true">{description}</p>
              </div>
              <Inspector title="Regex workbench" trigger={<><SlidersHorizontal size={15} aria-hidden="true"/> Build a filter</>}>
                <Workbench/>
              </Inspector>
            </section>
            <div className="tool-row catalogue-toolbar">
              {availableFilters.length > 1 ? (
                <div className="entry-filters" role="group" aria-label="Filter entries">
                  {availableFilters.map((key) => (
                    <Button type="button" key={key} ref={key === "favorites" ? favoritesFilter : undefined}
                      aria-pressed={filter === key} onClick={() => setFilter(key)}>{filterLabels[key]}</Button>
                  ))}
                </div>
              ) : null}
              <span>{filter==="historical" ? "Retired patterns · reference only" : "English · In-game checks pending"}</span>
            </div>
            {!searching && filter==="all" && selectedSection.slug==="expedition" &&
              <p><Link className="action" href={expeditionTopic.path}>Read the Expedition &amp; Remnants reference</Link></p>}
            <SearchJumps regexes={results.length} current={guides.length} archived={archived.length} />
            <ReferenceSearchResult match={reference} />
            {retiredOnly &&
              <Button className="action" onClick={()=>setFilter("historical")}>View retired matches in History</Button>}
            <div className="entry-list catalogue-list" id="regex-results" ref={list} tabIndex={-1}>
              {results.length ? (
                results.map(({ entry, section }, index) => (
                  <div key={entry.id} id={entry.id} className="search-result-wrap">
                    <RegexEntry entry={entry} showCategory={showOrigin || entry.category !== sectionCategory}
                      onUnfavorite={filter === "favorites" ? () => restoreFavoriteFocus(index) : undefined}
                      origin={showOrigin ? section.navigationLabel : undefined} />
                  </div>
                ))
              ) : guides.length || archived.length || reference || retiredOnly ? null : !searching ? (
                <div className="empty-state">
                  <div className="empty-state-icon"><SearchX size={22} aria-hidden="true" /></div>
                  <h2>{filter==="favorites"?"Star a filter to find it here.":"No entries for this filter"}</h2>
                </div>
              ) : (
                <div className="empty-state">
                  <div className="empty-state-icon"><SearchX size={22} aria-hidden="true" /></div>
                  <h2>{filter==="all"?"No matches":"No matches in "+filterLabels[filter]}</h2>
                  {filter==="all" ? <p>Try a farm, modifier or mechanic name.</p>
                    : <Button type="button" className="clear-search" onClick={()=>setFilter("all")}>Search all filters</Button>}
                  <Button type="button" className="clear-search" onClick={() => {
                    setQuery("");
                    setFilter("all");
                    inputRef.current?.focus();
                  }}>Clear search</Button>
                </div>
              )}
            </div>

            <GuideSearchResults guides={guides} query={query} />
            <GuideSearchResults guides={archived} query={query} archived />
            <footer className="legal-note">Regexile is an unofficial Path of Exile 2 community tool and is not affiliated with or endorsed by Grinding Gear Games.</footer>
    </WorkspaceShell>
  );
}
