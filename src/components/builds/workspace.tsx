"use client";

import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import dynamic from "next/dynamic";
import { SelectField } from "../form-controls";
import { useEffect, useRef, useState } from "react";
import { WorkspaceShell } from "../workspace-shell";
import { PrivateAccess, download, errorText, request, type Run, type Workspace } from "../private-client";
import type { BuildView } from "@/src/server/projections";
import type { PobDiff } from "@/src/domain/pob";
import type { Snapshot } from "@/src/server/storage";
import { regexSections } from "@/src/content/regex";
import { farmGuides } from "@/src/content/farms";
import { archivedFarmSearchGuides } from "@/src/content/farm-history";
import { filterEntries, filterFarmGuides, findReferenceTopic } from "@/src/lib/search";
import { ReferenceSearchResult } from "@/src/components/reference-search-result";
import { GuideSearchResults, SearchJumps } from "../guide-search-results";
import { Disclosure } from "../disclosure";
import { RegexEntry } from "../regex-entry";
import { BuildDetails, Exports, ItemDetail, equipped } from "./details";
import { ImportBuild } from "./import";
import { blankDraft, Collection, Compare, type Draft } from "./compare";

const PassiveTree=dynamic(()=>import("../passive-tree"),{loading:()=> <p role="status">Loading tree…</p>});
type Restore = {added:number;conflicts:string[];activeId:string|null;revision?:number};

function Backup({workspace,run}:{workspace:Workspace;run:Run}){
  const [file,setFile]=useState<unknown>();
  const [preview,setPreview]=useState<Restore & {base:number}>();
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  async function backup(){
    try {
      const {backup}=await request<{backup:unknown}>("backup");
      download("regexile-workspace-v2.json",JSON.stringify(backup));
    } catch(e){setMessage(errorText(e));}
  }
  return <section className="tool-form">
    <h2>Private backup</h2>
    <p>Includes original build imports, notes, candidates, plans, session logs and saved recipes. No access keys. Favorites and filter presets stay in your browser. Keep this file private.</p>
    <div><Button className="action primary" onClick={backup}>Download backup</Button></div>
    <h3>Restore from JSON</h3>
    <p>Only new records are added. The current active selection is preserved. Conflicting records block the import.</p>
    <label>Workspace backup<Input type="file" accept=".json" disabled={busy} onChange={async e=>{
      const upload=e.target.files?.[0];if(!upload)return;
      setPreview(undefined);setMessage("");setBusy(true);
      try {
        if(upload.size>4*1024*1024) throw new Error("Use a JSON file under 4 MiB.");
        const value=JSON.parse(await upload.text());
        const summary=await request<Restore>("restore",{backup:value,revision:workspace.revision,confirm:false});
        setFile(value);setPreview({...summary,base:workspace.revision});
      } catch(e){setMessage(e instanceof SyntaxError?"Invalid JSON. Choose an exported workspace file.":errorText(e));}
      finally {setBusy(false);}
    }}/></label>
    {preview && <>
      <p>{preview.added} new records · {preview.conflicts.length} conflicts</p>
      {preview.conflicts.map(c=><code key={c}>{c}</code>)}
      <div><Button className="action" disabled={!workspace.canWrite||!!preview.conflicts.length||!preview.added||busy} onClick={async()=>{
        setBusy(true);
        try {await run("restore",{backup:file,revision:preview.base,confirm:true});setPreview(undefined);setMessage("Backup restored.");}
        catch(e){setMessage(errorText(e));}
        finally {setBusy(false);}
      }}>Confirm restore</Button></div>
    </>}
    <span role="status">{busy?"Checking backup…":message}</span>
  </section>;
}

const tabs = {overview:"Overview",import:"Import",compare:"Items & plans",tree:"Passive tree",backup:"Backup"};
type Tab=keyof typeof tabs;

function useBuild(id?:string){
  const [result,setResult]=useState<{id:string;data?:BuildView;error?:string}>();
  useEffect(()=>{
    if(!id)return;
    const ac=new AbortController();
    request<BuildView>("build",{snapshotId:id},ac.signal).then(data=>setResult({id,data})).catch(e=>{
      if (!ac.signal.aborted) setResult({id,error:errorText(e)});
    });
    return ()=>ac.abort();
  },[id]);
  return result?.id===id?result:undefined;
}

function SideBySide({left,right}:{left:BuildView;right:BuildView}) {
  const gear=[equipped(left),equipped(right)];
  const slots=[...new Set(gear.flatMap(items=>items.map(i=>i.slot)))].sort();
  return <div className="table-scroll snapshot-comparison" role="region" aria-label="Snapshot comparison" tabIndex={0}>
    <table><thead><tr><th>Selected context</th><th>Compared snapshot</th><th>Viewing</th></tr></thead>
      <tbody>
        <tr><th>Progression</th>{[left,right].map((b,i)=><td key={i}>{b.className??"Unknown"} · {b.ascendancy??"—"} · Level {b.level??"?"}</td>)}</tr>
        <tr><th>Assumptions</th>{[left,right].map((b,i)=><td key={i}>Weapon {b.active.weaponSet??"?"} · Group {b.active.mainSkillId??"?"} · Config {b.active.configSetId??"?"}</td>)}</tr>
        {slots.map(slot=><tr key={slot}><th>{slot}</th>{gear.map((items,i)=>{
          const item=items.find(entry=>entry.slot===slot);
          return <td key={i}>{item?<ItemDetail raw={item.raw}/>:"Empty or unavailable"}</td>;
        })}</tr>)}
      </tbody>
    </table>
  </div>;
}

function Desk({workspace:w,run,query}:{workspace:Workspace;run:Run;query:string}){
  const [tab,setTab]=useState<Tab>(w.snapshots.length?"overview":"import");
  // Drafts live until the workspace locks or the page is closed. A context
  // switch discards the calculation, while keeping the source inputs intact.
  const [drafts,setDrafts]=useState<Record<string,Draft>>({});
  const [opened,setOpened]=useState(false);
  const [importKey,setImportKey]=useState(0);
  const [copy,setCopy]=useState<Snapshot>();
  const [other,setOther]=useState("");
  const [diffResult,setDiff]=useState<(PobDiff & {beforeId:string;afterId:string})>();
  const [selected,setSelected]=useState(w.activeId);
  const active=w.snapshots.find(s=>s.id===(selected??w.activeId));
  function snapshotLabel(s:Workspace["snapshots"][number]){
    const duplicate=w.snapshots.some(row=>row.id!==s.id && row.name===s.name && row.kind===s.kind);
    const date = s.updatedAt.slice(0,10).replaceAll("-", "\u2011");
    return [s.name,s.kind,date,duplicate?s.id.slice(0,6):""].filter(Boolean).join(" ·\u00a0");
  }
  const [notice,setNotice]=useState("");
  const [loadingCopy,setLoadingCopy]=useState(false);
  const [diffError,setDiffError]=useState("");
  async function duplicate(snapshotId:string){
    setLoadingCopy(true);setNotice("");
    try {
      const original=await request<Snapshot>("snapshotSource",{snapshotId});
      setCopy(original);setTab("import");
    } catch(e){setNotice(errorText(e));}
    finally {setLoadingCopy(false);}
  }
  const loaded=useBuild(active?.id);
  const comparison=useBuild(other);
  const build=loaded?.data;
  const diff=diffResult?.beforeId===other && diffResult?.afterId===active?.id ? diffResult : null;
  useEffect(()=>{
    if(!other || !active?.id || other===active.id) return;
    const ac=new AbortController();
    request<PobDiff & {beforeId:string;afterId:string}>("diff",{beforeId:other,afterId:active.id},ac.signal)
      .then(data=>{if(!ac.signal.aborted)setDiff(data);})
      .catch(e=>{if(!ac.signal.aborted)setDiffError(errorText(e));});
    return ()=>ac.abort();
  },[active?.id,other]);
  function select(snapshotId:string|null){
    setSelected(snapshotId);setOther("");setDiff(undefined);setDiffError("");setNotice("");
  }
  const terms=query.toLowerCase().trim().split(/\s+/);
  const matches=(value:string)=>terms.every(word=>value.toLowerCase().includes(word));
  const items=query.trim() ? [...w.items.map(i=>({id:i.id,name:i.name,raw:i.raw})),
    ...(build?equipped(build).map(i=>({id:i.slot,name:i.slot,raw:i.raw})):[])].filter(i=>matches(i.name+" "+i.raw)) : [];
  const plans=query.trim() ? w.plans.filter(p=>matches(p.title+" "+p.reason)) : [];
  return <>
    {query.trim() && <section aria-label="Private matches" className="tool-form">
      <h2>Private results</h2>
      <p role="status">{items.length} items · {plans.length} plans</p>
      {items.map(i=><ItemDetail key={i.id} raw={i.raw} label={i.name}/>)}
      {plans.map(p=><p key={p.id}><strong>{p.title}</strong> · {p.reason}</p>)}
    </section>}
    <div className="desk" hidden={!!query.trim()}>
    <div className="tool-row desk-tabs" role="group" aria-label="Workspace views">
      {(Object.keys(tabs) as Tab[]).map(k=><Button key={k} className="action" aria-pressed={tab===k} disabled={loadingCopy||(!active&&k==="tree")}
        onClick={()=>{if(k==="compare")setOpened(true);setTab(k);}}>{tabs[k]}</Button>)}
    </div>
    {notice && <p role="alert" className="tool-error">{notice}</p>}
    {(loaded?.error||comparison?.error) && <p role="alert" className="tool-error">{loaded?.error||comparison?.error}</p>}
    <div hidden={tab!=="import"}><ImportBuild key={copy?.id??importKey} workspace={w} run={run} copy={copy}
      done={id=>{setImportKey(k=>k+1);setTab("overview");setCopy(undefined);select(id);}}/></div>
    {tab==="backup" && <Backup workspace={w} run={run}/>}
    <div hidden={tab==="import"||tab==="backup"} className="desk-current">
      {active && <div className="tool-grid tool-form history">
        <SelectField label={"Viewing snapshot" + (active.id===w.activeId?" · Active":"")} value={active.id} disabled={loadingCopy}
          onChange={select} options={w.snapshots.map(s=>({ value: s.id, label: snapshotLabel(s) }))} />
        {tab !== "compare" && w.snapshots.length > 1 && <SelectField label="Compare with" value={other} onChange={value=>{setOther(value);setDiff(undefined);setDiffError("");}}
          options={[
            { value: "", label: "Choose another snapshot…" },
            ...w.snapshots.filter(s=>s.id!==active.id).map(s=>({ value: s.id, label: snapshotLabel(s) })),
          ]} />}
      </div>}
      {active && active.id!==w.activeId && <div className="tool-row view-warning">
        <span>Viewing {active.name} · Active for MCP is {w.snapshots.find(s=>s.id===w.activeId)?.name??"unselected"}.</span>
        {w.canWrite && <Button className="action" onClick={()=>void run("activate",{snapshotId:active.id,revision:w.revision}).catch(()=>{})}>Make active</Button>}
      </div>}
      {tab !== "compare" && diffError && <p className="tool-error" role="alert">{diffError}</p>}
      {tab !== "compare" && other && !diff && !diffError && <p role="status">Comparing snapshots…</p>}
      {active && !build && !loaded?.error && <p role="status">Loading selected snapshot…</p>}
      {!active && tab==="overview" && <p>Import a PoB2 file or code to create your first snapshot.</p>}

      {active && build && <>
        <section hidden={tab!=="overview"} className="tool-form overview">
          <h2 className="sr-only">{active.name}</h2>
          {diff && <>
            <h3>Changes from {w.snapshots.find(s=>s.id===other)?.name} to {active.name}</h3>
            {comparison?.data && <SideBySide left={comparison.data} right={build}/>}
            {Object.entries(diff).filter(([,v])=>Array.isArray(v)).map(([k,v])=><div key={k} className="fact-row"><strong>{k}</strong><span>{v.join(", ")||"Unchanged"}</span></div>)}
          </>}
          <BuildDetails build={build} snapshot={active}/>
          {w.canWrite && <div><Button className="action" disabled={loadingCopy} onClick={()=>duplicate(active.id)}>{loadingCopy?"Loading original…":"Duplicate & change sets"}</Button></div>}
          <Exports key={active.id+"|"+w.revision} snapshotId={active.id}/>
        </section>
        {tab==="tree" && <PassiveTree build={build} compare={comparison?.data}/>}
      </>}
      {opened && <div hidden={tab!=="compare"} className="comparison">
        <Collection workspace={w} run={run}/>
        {active && build && <Compare key={active.id} workspace={w} run={run} build={build} snapshot={active}
          draft={drafts[active.id]??blankDraft}
          patch={fields=>setDrafts(previous=>({...previous,[active.id]:{...previous[active.id]??blankDraft,...fields}}))}/>}
      </div>}
    </div>
  </div></>;
}

export function BuildsWorkspace(){
  const [query,setQuery]=useState("");
  const inputRef=useRef<HTMLInputElement>(null);
  const matches=query.trim()?filterEntries(regexSections,query):[];
  const entries=matches.filter(({entry})=>entry.verification!=="historical");
  const history=matches.filter(({entry})=>entry.verification==="historical");
  const guides=query.trim()?filterFarmGuides(farmGuides,query):[];
  const archived=query.trim()?filterFarmGuides(archivedFarmSearchGuides,query):[];
  const reference = findReferenceTopic(query);
  return <WorkspaceShell sections={regexSections} activePath="/builds" query={query} onQueryChange={setQuery} inputRef={inputRef}>
    <section className="section-header build-header"><div>
      <h1>{query.trim() ? "Search Results" : "Builds & plans"}</h1>
      {query.trim() ? <p role="status">{entries.length} regex {entries.length === 1 ? "match" : "matches"} · {guides.length} current · {archived.length} archived{reference ? " · 1 reference" : ""}{history.length ? " · " + history.length + " historical" : ""}</p>
        : <p className="build-intro">Keep the original build, compare gear and prepare your next upgrade.</p>}
    </div></section>
    <PrivateAccess>{(workspace,run)=><Desk workspace={workspace} run={run} query={query}/>}</PrivateAccess>
    {query.trim() && <>
      <SearchJumps regexes={matches.length} current={guides.length} archived={archived.length} />
      <ReferenceSearchResult match={reference} />
      <div className="entry-list catalogue-list" id="regex-results" tabIndex={-1}>
        {entries.map(({entry,section})=><RegexEntry key={entry.id} entry={entry} origin={section.navigationLabel}/>)}
        {history.length > 0 && <Disclosure key={query} label={`Historical filters (${history.length})`}>
          {history.map(({entry,section})=><RegexEntry key={entry.id} entry={entry} origin={section.navigationLabel}/>)}
        </Disclosure>}
      </div>
      <GuideSearchResults guides={guides} query={query}/>
      <GuideSearchResults guides={archived} query={query} archived />
    </>}
    <p className="legal-note">This product isn’t affiliated with or endorsed by Grinding Gear Games in any way.</p>
  </WorkspaceShell>;
}
