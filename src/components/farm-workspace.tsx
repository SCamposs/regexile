"use client";

import { Button } from "@base-ui/react/button";
import { Tabs } from "@base-ui/react/tabs";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Inspector } from "./inspector";
import {
  ArrowRight,
  ArrowUpRight,
  Info,
  ListChecks,
  Route,
  Tags,
} from "lucide-react";

import { RegexEntry } from "@/src/components/regex-entry";
import { Disclosure } from "@/src/components/disclosure";
import { WorkspaceShell } from "@/src/components/workspace-shell";
import { farmGuides, type FarmGuide, type FarmSection, type GameAsset } from "@/src/content/farms";
import { farmArchivePath, findArchivedFarm, getArchiveFilter, type ArchivedFarm, type FarmArchiveRevision } from "@/src/content/farm-archive";
import { archivedFarmSearchGuides } from "@/src/content/farm-history";
import { getRegexEntry, regexSections, type RegexEntry as RegexEntryType } from "@/src/content/regex";
import { filterEntries, filterFarmGuides, findReferenceTopic } from "@/src/lib/search";
import { GuideSearchResults, SearchJumps } from "@/src/components/guide-search-results";
import { ReferenceSearchResult } from "@/src/components/reference-search-result";
import { expeditionTopic } from "@/src/content/reference-topics";
import { RitualSetup } from "./ritual-setup";
import { ritualSectionsFor, ritualStrategyTabs } from "@/src/content/ritual";
import type { RitualVariant } from "@/src/domain/farms/ritual";
import { RecipeRegex } from "./recipe-regex";
import { canonical } from "@/src/domain/regex";
import { RitualCities, RitualRoute } from "./ritual-route";
import { MechanicTree } from "./mechanic-tree";
import ritualStyles from "./ritual.module.css";

const FarmPlanner = dynamic(()=>import("./farm-planner"),{loading:()=> <p role="status">Opening session planner…</p>});

const farmTypeLabels: Record<FarmGuide["farmTypes"][number], string> = {
  city: "City",
  transit: "Transit",
  "map-spam": "Map Spam",
  mechanic: "Mechanic",
  boss: "Boss",
};

function resolveRegexEntries(ids: string[], revision?: FarmArchiveRevision["key"]): RegexEntryType[] {
  return ids.map(id => revision ? getArchiveFilter(revision, id) : getRegexEntry(id))
    .filter((entry): entry is RegexEntryType => Boolean(entry));
}

function SearchResults({ results, guides, archived, reference, summary, query, onClear }: {
  query:string;
  results: ReturnType<typeof filterEntries>;
  guides: FarmGuide[];
  archived: FarmGuide[];
  reference: ReturnType<typeof findReferenceTopic>;
  summary: string;
  onClear: () => void;
}) {
  return (
    <>
      <section className="section-header catalogue-header" aria-labelledby="page-title">
        <div>
          <h1 id="page-title">Search Results</h1>
          <p>{summary}</p>
        </div>
      </section>
      <SearchJumps regexes={results.length} current={guides.length} archived={archived.length} />
      <ReferenceSearchResult match={reference} />
      <div className="entry-list catalogue-list" tabIndex={-1} id="regex-results">
        {results.length ? results.map(({ entry, section }) => (
          <div key={entry.id} className="search-result-wrap">
            <RegexEntry entry={entry} origin={section.navigationLabel} />
          </div>
        )) : guides.length || archived.length || reference ? null : (
          <div className="empty-state">
            <h2>No matches</h2>
            <p>Try a farm, modifier or mechanic name.</p>
            <Button type="button" className="clear-search" onClick={onClear}>Clear search</Button>
          </div>
        )}
      </div>
      <GuideSearchResults guides={guides} query={query} />
      <GuideSearchResults guides={archived} query={query} archived />
    </>
  );
}

function GameArtwork({ asset, size = "section" }: { asset: GameAsset; size?: "item" | "section" | "hero" }) {
  const pixels = size === "hero" ? 110 : size === "item" ? 55 : 60;

  return (
    <span className="game-artwork" data-size={size} title={asset.alt}>
      <Image src={asset.src} alt="" width={pixels} height={pixels} />
    </span>
  );
}

function SectionHeading({ id, title, description, icon, asset }: { id: string; title: string; description?: string; icon?: React.ReactNode; asset?: GameAsset }) {
  return (
    <div className="farm-section-heading">
      <div className="farm-heading-lockup">
        {asset ? <GameArtwork asset={asset} /> : null}
        {!asset && icon ? <span className="farm-section-icon">{icon}</span> : null}
        <div><h2 id={id}>{title}</h2>{description ? <p>{description}</p> : null}</div>
      </div>
    </div>
  );
}

function FarmSectionContent({ section, sectionId, revision, compact, ritualVariant }: {
  section: FarmSection; sectionId: string; revision?: FarmArchiveRevision["key"]; compact?: boolean; ritualVariant?: RitualVariant;
}) {
  if (section.type === "ritual-setup" || section.type === "ritual-route" || section.type === "ritual-cities") {
    return <section className="farm-section" aria-labelledby={sectionId}>
      <SectionHeading id={sectionId} title={section.title} description={section.description} />
      {section.type === "ritual-setup" ? <RitualSetup variant={ritualVariant ?? "standard"} /> :
        section.type === "ritual-route" ? <RitualRoute variant={ritualVariant ?? "standard"} /> : <RitualCities />}
    </section>;
  }

  if (section.type === "atlas-priorities") {
    return <section className="farm-section" aria-labelledby={sectionId}>
      <SectionHeading id={sectionId} title={section.title} description={section.description} />
      {section.tree && <MechanicTree key={section.tree.name} data={section.tree} />}
      {section.groups.map(({ label, nodes }) => <Disclosure key={label} label={label} className={section.tree ? ritualStyles.treeNotes : ritualStyles.detailsControl}>
        <dl className={`farm-guidance-list ${ritualStyles.atlasNotes}`}>{nodes.map(({ name, detail }) => (
          <div className="farm-guidance-row" key={name}>
            <span className="guidance-marker" aria-hidden="true" />
            <div><dt><strong>{name}</strong></dt><dd>{detail}</dd></div>
          </div>
        ))}</dl>
      </Disclosure>)}
    </section>;
  }

  if (section.type === "master") {
    const nodeGroups = [
      { label: compact ? "Recommended choices" : "Required nodes", nodes: section.required },
      ...(section.optional?.length ? [{ label: "Optional", nodes: section.optional }] : []),
    ];

    return (
      <section className="farm-section" aria-labelledby={sectionId}>
        <SectionHeading id={sectionId} title={section.title} description={section.description} />
        <div className="farm-master">
          <div className="farm-master-identity">
            <div className="farm-master-portrait"><Image src={section.portrait.src} alt="" fill sizes="(max-width: 54.6875rem) 4.5rem, 8rem" /></div>
            <div><span>Atlas Master</span><h3>{section.name}</h3></div>
          </div>
          <div className="farm-master-groups">
            {nodeGroups.map((group) => (
              <div className="farm-master-group" key={group.label}>
                <h3>{group.label}</h3>
                <div className="farm-master-nodes">
                  {group.nodes.map((node) => (
                    <article className="farm-master-node" key={node.id}>
                      <GameArtwork asset={node.asset} size="item" />
                      <div><Inspector title={node.name} image={node.asset} trigger={node.name}>
                        <p className="breadcrumb">{section.name} · {group.label}</p>
                        <p>{node.summary}</p><p>Check the references at the end of this guide before assigning points.</p>
                      </Inspector><p>{node.summary}</p></div>
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (section.type === "summary") {
    return (
      <section className="farm-section" aria-labelledby={sectionId}>
        <SectionHeading id={sectionId} title={section.title} description={section.description} icon={<ListChecks size={18} aria-hidden="true" />} />
        <dl className="farm-summary-grid">
          {section.items.map((item) => (
            <div key={item.label} data-tone={item.tone ?? "default"}><dt>{item.label}</dt><dd>{item.value}</dd></div>
          ))}
        </dl>
      </section>
    );
  }

  if (section.type === "checklists") {
    return (
      <section className="farm-section" aria-labelledby={sectionId}>
        <SectionHeading id={sectionId} title={section.title} description={section.description} />
        <div className="requirement-columns" data-columns={section.columns.length}>
          {section.columns.map((column) => (
            <div className={`farm-panel farm-panel-${column.tone}`} key={column.title}>
              <div className="farm-panel-title">
                <h3>{column.title}</h3>
              </div>
              <ul className="farm-checklist">
                {column.items.map((item) => {
                  const searches = item.searches?.flatMap(({ entryId, label }) =>
                    resolveRegexEntries([entryId], revision).map(entry => ({ label, value: canonical(entry) })));
                  return (
                    <li data-has-art={item.asset ? "true" : undefined} key={item.id}>
                      {item.asset ? <GameArtwork asset={item.asset} size="item" /> : <span className="checklist-marker" aria-hidden="true" />}
                      <div>
                        {searches?.length ? <div className="farm-checklist-action">
                          <strong>{item.label}</strong>
                          <RecipeRegex title={item.label} searches={searches} />
                        </div> : <strong>{item.label}</strong>}
                        {item.detail}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (section.type === "callout") {
    return (
      <section className="farm-section farm-callout" aria-labelledby={sectionId}>
        <div>
          <h2 id={sectionId}>{section.title}</h2>
          {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          {section.sequence?.length ? (
            <div className="boss-order">
              {section.sequence.map((step, index) => (
                <span className="farm-sequence-part" key={step}>{index === 0 ? <strong>{step}</strong> : <span>{step}</span>}{index < section.sequence!.length - 1 ? <ArrowRight size={14} aria-hidden="true" /> : null}</span>
              ))}
            </div>
          ) : null}
        </div>
      </section>
    );
  }

  if (section.type === "tablets") {
    return (
      <section className="farm-section" aria-labelledby={sectionId}>
        <div className="farm-section-heading">
          <div className={section.asset ? "farm-heading-lockup" : undefined}>
            {section.asset ? <GameArtwork asset={section.asset} /> : null}
            <div><h2 id={sectionId}>{section.title}</h2><p>{section.description}</p></div>
          </div>
          {section.status ? <span className="farm-section-status">{section.status}</span> : null}
        </div>
        <div className="tablet-coverage">
          {section.requirements.map((item) => (
            <article className="coverage-row" key={item.id}>
              <span className="coverage-count">{item.count}</span>
              <div><h3>{item.label}</h3><p>{item.purpose}</p></div>
              <div className="coverage-roll"><span>{item.range}</span><strong>{item.recommendation}</strong></div>
            </article>
          ))}
        </div>
        {section.note ? <div className="farm-inline-note"><Info size={15} aria-hidden="true" /><span>{section.note}</span></div> : null}
        {section.extras ? <div className="secondary-modifiers"><h3>{section.extras.title}</h3><ul>{section.extras.items.map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
      </section>
    );
  }

  if (section.type === "ranked") {
    return (
      <section className="farm-section" aria-labelledby={sectionId}>
        <SectionHeading id={sectionId} title={section.title} description={section.description} icon={<Route size={18} aria-hidden="true" />} asset={section.asset} />
        <ol className="route-priority">
          {section.items.map((item) => <li data-has-art={item.asset ? "true" : undefined} key={item.rank}><span className="route-rank">{item.rank}</span>{item.asset ? <GameArtwork asset={item.asset} size="item" /> : null}<div><strong>{item.label}</strong><p>{item.reason}</p></div></li>)}
        </ol>
        {section.extras ? <div className="also-useful"><h3>{section.extras.title}</h3><div>{section.extras.items.map((item) => <span key={item}>{item}</span>)}</div>{section.extras.note ? <p>{section.extras.note}</p> : null}</div> : null}
      </section>
    );
  }

  if (section.type === "cards") {
    return (
      <section className="farm-section" aria-labelledby={sectionId}>
        <SectionHeading id={sectionId} title={section.title} description={section.description} />
        <div className="farm-guidance-list">
          {section.items.map((item) => <article className="farm-guidance-row" data-tone={item.tone ?? "neutral"} key={item.label}><span className="guidance-marker" aria-hidden="true" /><div><strong>{item.label}</strong><p>{item.detail}</p></div></article>)}
        </div>
      </section>
    );
  }

  if (section.type === "tree") {
    return (
      <section className="farm-section" aria-labelledby={sectionId}>
        <SectionHeading id={sectionId} title={section.title} description={section.description} asset={section.asset} />
        <div className="tree-warning"><span className="warning-mark" aria-hidden="true">!</span><span>{section.warning}</span></div>
        <div className="farm-tree" data-tree-id={section.treeId}>
          {section.nodes.map((node) => (
            <article className="farm-tree-node" data-priority={node.priority} key={node.id}>
              <span className="tree-node-marker" aria-hidden="true" />
              <div><div className="tree-node-title"><h3>{node.name}</h3><span>{node.priority}</span></div><p>{node.note}</p></div>
            </article>
          ))}
        </div>
      </section>
    );
  }

  if (section.type === "regex") {
    return (
      <section className="farm-section farm-regex-section" aria-labelledby={sectionId}>
        <SectionHeading id={sectionId} title={section.title} description={section.description} />
        {section.groups.map((group) => {
          const entries = <div className="entry-list">{resolveRegexEntries(group.entryIds, revision).map((entry) => (
            <RegexEntry key={entry.id} entry={entry} heading={compact ? "h3" : "h4"} farmRevision={revision} />
          ))}</div>;
          return compact
            ? <Disclosure key={group.label} label={group.label} className={ritualStyles.detailsControl}>{entries}</Disclosure>
            : <div className="farm-regex-group" key={group.label}><h3>{group.label}</h3>{entries}</div>;
        })}
      </section>
    );
  }

  if (section.type === "rewards") {
    return (
      <section className="farm-section" aria-labelledby={sectionId}>
        <SectionHeading id={sectionId} title={section.title} description={section.description} asset={section.asset} />
        <ul className="reward-grid">{section.items.map((item) => <li key={item}>{item}</li>)}</ul>
        {section.note ? <div className="farm-inline-note"><Info size={15} aria-hidden="true" /><span>{section.note}</span></div> : null}
      </section>
    );
  }

  if (section.type === "tags") {
    return (
      <section className="farm-section" aria-labelledby={sectionId}>
        <SectionHeading id={sectionId} title={section.title} description={section.description} icon={<Tags size={18} aria-hidden="true" />} />
        <div className="farm-tag-list">{section.items.map((item) => <span key={item}>{item}</span>)}</div>
      </section>
    );
  }

  if (section.type === "links") {
    return (
      <section className="farm-section" aria-labelledby={sectionId}>
        <SectionHeading id={sectionId} title={section.title} description={section.description} />
        <div className="farm-link-list">
          {section.links.map((link) => {
            const slug = /^\/farms\/([^/]+)$/.exec(link.url)?.[1];
            const sameRevision = link.external === false && revision === "0.5.5" && slug ? findArchivedFarm(revision, slug) : undefined;
            return <a href={sameRevision?.path ?? link.url} target={link.external === false ? undefined : "_blank"} rel={link.external === false ? undefined : "noreferrer"} key={link.url}><span><strong>{link.label}</strong>{link.note ? <small>{link.note}</small> : null}</span>{link.external === false ? <ArrowRight size={16} aria-hidden="true" /> : <ArrowUpRight size={16} aria-hidden="true" />}</a>;
          })}
        </div>
      </section>
    );
  }

  if (section.type !== "notes") return null;
  return (
    <section className="farm-section" aria-labelledby={sectionId}>
      <SectionHeading id={sectionId} title={section.title} />
      <ul className="farm-note-list">{section.items.map((item) => <li key={item}><Info size={14} aria-hidden="true" /><span>{item}</span></li>)}</ul>
    </section>
  );
}

function readRitualCityAnchor() {
  // The previous guide exposed this anchor before there were strategy tabs.
  return window.location.hash === "#farm-section-2";
}

function watchRitualAnchor(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function RitualStrategySections({ current, onSelect }: { current: RitualVariant; onSelect: (id: RitualVariant) => void }) {
  return <Tabs.Root value={current} onValueChange={onSelect} className={ritualStyles.strategies}>
    <Tabs.List aria-label="Ritual strategies" className={ritualStyles.strategyTabs}>
      {ritualStrategyTabs.map(({ id, label, focus }) => <Tabs.Tab value={id} key={id} className={ritualStyles.strategyTab}>
        <span className={ritualStyles.strategyLabel}>{label}{id === "tribute" && <small>Recommended</small>}</span>
        <span className={ritualStyles.strategyFocus}>{focus}</span>
      </Tabs.Tab>)}
    </Tabs.List>
    {ritualStrategyTabs.map(({ id, description }) => {
      const sections = ritualSectionsFor(id);
      const shortcuts = sections.filter(({section}) => section.type === "regex" || section.type === "checklists");
      const otherSections = sections.filter(item => !shortcuts.includes(item));
      return <Tabs.Panel key={id} value={id} className={ritualStyles.strategyPanel}>
        <p className={ritualStyles.strategyDescription}>{description}</p>
        <nav className={ritualStyles.sectionNav} aria-label="On this page" id="ritual-navigation">
          <a href="#deferral-calculator" onClick={() => onSelect(id)}>Deferral calculator</a>
          {shortcuts.reverse().map(({ section, index }) =>
            <a key={index} href={"#farm-section-" + index} onClick={() => onSelect(id)}>
              {section.type === "regex" ? "Waystone filters" : section.title}
            </a>)}
          <Disclosure label="More sections" className={ritualStyles.sectionMenu}>
            {otherSections.map(({ section, index }) => <a key={index} href={"#farm-section-" + index}
              onClick={() => onSelect(id)}>{section.title}</a>)}
          </Disclosure>
        </nav>
        {sections.map(({ section, index }) => <FarmSectionContent key={index} section={section}
          sectionId={"farm-section-" + index} ritualVariant={id} compact />)}
      </Tabs.Panel>;
    })}
  </Tabs.Root>;
}

function FarmGuideContent({ guide, archived }: { guide: FarmGuide; archived?: ArchivedFarm }) {
  const [planner,setPlanner]=useState<"initial"|"open"|"hidden">("initial");
  const revision = archived?.revision.key;
  const hasRitualStrategies = !archived && guide.slug === "ritual";
  const [ritualSelection, selectRitual] = useState<RitualVariant>();
  const cityAnchor = useSyncExternalStore(watchRitualAnchor, readRitualCityAnchor, () => false);
  const ritualVariant = ritualSelection ?? (cityAnchor ? "city" : "tribute");
  const plannerVersion = archived ? (archived.revision.key === "1.0.0" ? archived.revision.label : undefined) : guide.recipeVersion;
  useEffect(() => {
    if (!plannerVersion) return;
    const openSession = () => {
      if (window.location.hash === "#session") setPlanner("open");
    };
    openSession();
    window.addEventListener("hashchange", openSession);
    return () => window.removeEventListener("hashchange", openSession);
  }, [plannerVersion]);
  useEffect(() => {
    if (planner === "open" && window.location.hash === "#session") {
      document.querySelector('[aria-controls="session"]')?.scrollIntoView({block:"start"});
    }
  }, [planner]);
  const titleParts = guide.title.split("—");
  const displayTitle = titleParts.length > 1 ? titleParts.slice(1).join("—").trim() : guide.title;
  const featuredRegexGroup = guide.strategyVersion ? undefined : guide.sections
    .flatMap((section) => section.type === "regex" ? section.groups : [])
    .find((group) => resolveRegexEntries(group.entryIds, revision).some(entry => entry.category === "Maps"));

  return (
    <>
      <section className="section-header farm-header" data-current-ritual={hasRitualStrategies || undefined} data-has-art={guide.heroArtwork ? "true" : undefined} aria-labelledby="page-title">
        <div className="farm-title-block">
          <p className="breadcrumb">{archived ? "Farms" : <Link href="/farms">Current farms</Link>} <span>/</span> <strong>{guide.mechanic}</strong></p>
          <div className="farm-title-lockup">
            <div>
              <h1 id="page-title">{displayTitle}</h1>
              {!hasRitualStrategies && <p>{guide.description}</p>}
            </div>
          </div>
          <div className="farm-meta" role="group" aria-label="Farm metadata">
            <span><strong>Patch</strong> {guide.gameVersion}</span>
            {guide.strategyVersion && <span><strong>Strategy</strong> v{guide.strategyVersion}</span>}
            {guide.difficulty && guide.strategyVersion && <span><strong>Difficulty</strong> {guide.difficulty}</span>}
            <span><strong>Type</strong> {guide.farmTypes.map((type) => farmTypeLabels[type]).join(" / ")}</span>
          </div>
        </div>
        {guide.heroArtwork ? (
          <div className="farm-hero-art" aria-hidden="true">
            <Image src={guide.heroArtwork.src} alt="" fill priority sizes="(max-width: 54.6875rem) 5rem, 9rem" />
          </div>
        ) : null}
      </section>

      {plannerVersion && <><div className="tool-row farm-toolbar">
        <Button className="action primary" aria-expanded={planner==="open"} aria-controls="session" onClick={()=>{
          if (planner === "open" && window.location.hash === "#session") {
            window.history.replaceState(null,"",window.location.pathname + window.location.search);
          }
          setPlanner(planner==="open"?"hidden":"open");
        }}>
          <ListChecks size={16} aria-hidden="true"/>{planner==="open"?"Hide planner":"Plan a session"}
        </Button>
        {!hasRitualStrategies && <span>Check items, save progress and record returns</span>}
      </div>
      <section id="session" aria-label="Session planner" hidden={planner!=="open"}>
        {planner!=="initial" && <FarmPlanner guide={guide} version={plannerVersion} initialVariant={hasRitualStrategies ? ritualVariant : undefined} />}
      </section></>}

      {featuredRegexGroup ? (
        <section className="farm-section farm-regex-section farm-featured-regex" aria-labelledby="featured-regex-title">
          <SectionHeading id="featured-regex-title" title="Waystone regex" description={featuredRegexGroup.label} />
          <div className="entry-list">{resolveRegexEntries(featuredRegexGroup.entryIds, revision).map((entry) => (
            <RegexEntry key={entry.id} entry={entry} heading="h3" farmRevision={revision} />
          ))}</div>
        </section>
      ) : null}

      {hasRitualStrategies ? <RitualStrategySections current={ritualVariant} onSelect={selectRitual} /> : <>
        {guide.strategyVersion ? <nav className={ritualStyles.sectionNav} aria-label="On this page">
          {guide.sections.map((section, index) => <a key={section.title} href={`#farm-section-${index}`}>{section.title}</a>)}
        </nav> : <div className="farm-flow" role="group" aria-label="Farm flow">
          {guide.flow.map((step, index) => <div className="farm-flow-step" key={step.id}><span>{step.label}</span>{index < guide.flow.length - 1 ? <ArrowRight size={14} aria-hidden="true" /> : null}</div>)}
        </div>}

        {guide.sections.map((section, index) => {
          const visibleSection = section.type === "regex" && featuredRegexGroup
            ? { ...section, groups: section.groups.filter((group) => group !== featuredRegexGroup) }
            : section;

          if (visibleSection.type === "regex" && !visibleSection.groups.length) return null;
          return <FarmSectionContent key={`${section.type}-${section.title}`} section={visibleSection} sectionId={`farm-section-${index}`} revision={revision} compact={Boolean(guide.strategyVersion)} />;
        })}
      </>}

      {guide.sources.length ? (
        <Disclosure className="farm-sources" label="References">
          <div className="farm-source-links">{guide.sources.map((source) => <a href={source.url} target="_blank" rel="noreferrer" key={source.url}>{source.name}<ArrowUpRight size={12} aria-hidden="true" /></a>)}</div>
        </Disclosure>
      ) : null}

      <footer className="legal-note">
        {guide.strategyVersion && <p><a href={`/farms/archive/0.5.5/${guide.slug}`}>View the PoE2 0.5.5 guide in the archive</a></p>}
        <p>{guide.strategyVersion ? "Original farm strategy by Ítalo Soares Campos." : revision === "0.5.5" ? "Farm strategies created and tested by Ítalo Soares Campos." :
          "Original farm strategies by Ítalo Soares Campos. Patch 1.0 playtesting and profitability are still unconfirmed."}</p>
        <p>Regexile is an unofficial Path of Exile 2 community tool and is not affiliated with or endorsed by Grinding Gear Games.</p>
      </footer>
    </>
  );
}

function watchQuery(notify:()=>void){
  window.addEventListener("popstate",notify);
  window.addEventListener("regexile-query",notify);
  return ()=>{window.removeEventListener("popstate",notify);window.removeEventListener("regexile-query",notify);};
}
function setQuery(value:string) {
  const url=new URL(window.location.href);
  if(value) url.searchParams.set("q",value);
  else url.searchParams.delete("q");
  window.history.replaceState(null,"",url);
  window.dispatchEvent(new Event("regexile-query"));
}
export function FarmBrowseWorkspace({ activePath, children }: { activePath: string; children: ReactNode }) {
  const query=useSyncExternalStore(watchQuery,()=>new URL(window.location.href).searchParams.get("q")??"",()=>"");
  useEffect(()=>{
    const hash = window.location.hash;
    const section = hash.slice(1);
    const referenceTarget = activePath === expeditionTopic.path && (section === "opulent-order" || expeditionTopic.sections.some(item => item.id === section));
    if (query || (!referenceTarget && section !== "deferral-calculator" && !/^#farm-section-\d+$/.test(hash))) return;
    const frame=requestAnimationFrame(()=>document.getElementById(section)?.scrollIntoView({block:"start"}));
    return ()=>cancelAnimationFrame(frame);
  },[activePath,query]);
  const inputRef = useRef<HTMLInputElement>(null);
  const searching = Boolean(query.trim());
  const results = useMemo(() => searching ? filterEntries(regexSections, query) : [], [searching, query]);
  const guides = useMemo(() => searching ? filterFarmGuides(farmGuides, query) : [], [searching, query]);
  const archived = useMemo(() => searching ? filterFarmGuides(archivedFarmSearchGuides, query) : [], [searching, query]);
  const reference = findReferenceTopic(query);
  const summary = `${results.length} regex ${results.length === 1 ? "match" : "matches"} · ${guides.length} current · ${archived.length} archived${reference ? " · 1 reference" : ""}`;

  return (
    <WorkspaceShell sections={regexSections} activePath={activePath} query={query} onQueryChange={setQuery} inputRef={inputRef}>
      <p className="sr-only" role="status">{searching ? summary : ""}</p>
      {searching ? <SearchResults results={results} guides={guides} archived={archived} reference={reference} query={query} summary={summary} onClear={() => {
        setQuery("");
        inputRef.current?.focus();
      }} /> : null}
      <div hidden={searching}>{children}</div>
    </WorkspaceShell>
  );
}

export function FarmWorkspace({ guide, archived }: { guide: FarmGuide; archived?: ArchivedFarm }) {
  const other = archived && findArchivedFarm(archived.revision.key === "0.5.5" ? "1.0.0" : "0.5.5", guide.slug);
  return (
    <FarmBrowseWorkspace activePath={archived?.path ?? guide.path}>
      {archived && <nav className="farm-archive-nav" aria-label="Archived revision">
        <Link href={farmArchivePath}>Archive</Link>
        <strong>Archived · PoE2 {guide.gameVersion}</strong>
        <span>{archived.revision.label} · <time dateTime={archived.revision.date}>{archived.revision.date}</time></span>
        {archived.revision.key === "1.0.0" && <span>{archived.revision.dataset} · hotfix {archived.revision.hotfix} reviewed</span>}
        <span>{archived.inGame}{archived.profitability && ` · ${archived.profitability}`}</span>
        {other && <Link href={other.path}>{other.revision.key === "1.0.0" ? "1.0.0 technical revision & saved sessions" : "0.5.5 historical guide"}</Link>}
      </nav>}
      <FarmGuideContent guide={guide} archived={archived} />
    </FarmBrowseWorkspace>
  );
}
