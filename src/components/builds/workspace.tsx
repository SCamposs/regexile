"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { WorkspaceShell } from "../workspace-shell";
import { PrivateAccess, download, errorText, request, type Run, type Workspace } from "../private-client";
import type { PobBuild, PobDiff } from "@/src/domain/pob";
import type { Snapshot } from "@/src/server/storage";
import { regexSections } from "@/src/content/regex";
import { farmGuides } from "@/src/content/farms";
import { filterEntries, filterFarmGuides } from "@/src/lib/search";
import { GuideSearchResults } from "../guide-search-results";
import { RegexEntry } from "../regex-entry";
import { BuildDetails, Exports, ItemDetail, equipped } from "./details";
import { ImportBuild } from "./import";
import { Collection, Compare } from "./compare";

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
    <div><button className="action primary" onClick={backup}>Download backup</button></div>
    <h3>Restore from JSON</h3>
    <p>Only new records are added. The current active selection is preserved. Conflicting records block the import.</p>
    <label>Workspace backup<input type="file" accept=".json" disabled={busy} onChange={async e=>{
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
      <div><button className="action" disabled={!workspace.canWrite||!!preview.conflicts.length||!preview.added||busy} onClick={async()=>{
        setBusy(true);
        try {await run("restore",{backup:file,revision:preview.base,confirm:true});setPreview(undefined);setMessage("Backup restored.");}
        catch(e){setMessage(errorText(e));}
        finally {setBusy(false);}
      }}>Confirm restore</button></div>
    </>}
    <span role="status">{busy?"Checking backup…":message}</span>
  </section>;
}

const tabs = {overview:"Overview",import:"Import",compare:"Items & plans",tree:"Passive tree",backup:"Backup"};
type Tab=keyof typeof tabs;

function useBuild(id?:string){
  const [result,setResult]=useState<{id:string;data?:PobBuild;error?:string}>();
  useEffect(()=>{
    if(!id)return;
    const ac=new AbortController();
    request<PobBuild>("build",{snapshotId:id},ac.signal).then(data=>setResult({id,data})).catch(e=>{
      if (!ac.signal.aborted) setResult({id,error:errorText(e)});
    });
    return ()=>ac.abort();
  },[id]);
  return result?.id===id?result:undefined;
}

function SideBySide({left,right}:{left:PobBuild;right:PobBuild}) {
  const gear=[equipped(left),equipped(right)];
  const slots=[...new Set(gear.flatMap(items=>items.map(i=>i.slot)))].sort();
  return <div className="table-scroll" role="region" aria-label="Snapshot comparison" tabIndex={0}>
    <table><thead><tr><th>Selected context</th><th>Compared snapshot</th><th>Active snapshot</th></tr></thead>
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
  const [importKey,setImportKey]=useState(0);
  const [copy,setCopy]=useState<Snapshot>();
  const [other,setOther]=useState("");
  const [diffResult,setDiff]=useState<(PobDiff & {beforeId:string;afterId:string})>();
  const active=w.snapshots.find(s=>s.id===w.activeId);
  const loaded=useBuild(active?.id);
  const comparison=useBuild(other);
  const build=loaded?.data;
  const diff=diffResult?.beforeId===other && diffResult?.afterId===active?.id ? diffResult : null;
  useEffect(()=>{
    if(!other || !active?.id || other===active.id) return;
    const ac=new AbortController();
    request<PobDiff & {beforeId:string;afterId:string}>("diff",{beforeId:other,afterId:active.id},ac.signal)
      .then(data=>{if(!ac.signal.aborted)setDiff(data);})
      .catch(()=>{if(!ac.signal.aborted)setDiff(undefined);});
    return ()=>ac.abort();
  },[active?.id,other]);
  function activate(snapshotId:string){
    setOther("");setDiff(undefined);setCopy(undefined);
    void run("activate",{snapshotId,revision:w.revision}).catch(()=>{});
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
      {(Object.keys(tabs) as Tab[]).map(k=><button key={k} className="action" aria-pressed={tab===k} disabled={!active&&k==="tree"}
        onClick={()=>setTab(k)}>{tabs[k]}</button>)}
    </div>
    {(loaded?.error||comparison?.error) && <p role="alert" className="tool-error">{loaded?.error||comparison?.error}</p>}
    <div hidden={tab!=="import"}><ImportBuild key={copy?.id??importKey} workspace={w} run={run} copy={copy}
      done={()=>{setImportKey(k=>k+1);setTab("overview");setCopy(undefined);setOther("");setDiff(undefined);}}/></div>
    {tab==="backup" && <Backup workspace={w} run={run}/>}
    <div hidden={tab==="import"||tab==="backup"} className="desk-current">
      {active && <div className="tool-grid tool-form history">
        <label>Active snapshot<select value={active.id} disabled={!w.canWrite} onChange={e=>activate(e.target.value)}>
          {w.snapshots.map(s=><option value={s.id} key={s.id}>{s.name} · {s.kind} · {s.updatedAt.slice(0,10)}</option>)}
        </select></label>
        <label>Compare with<select value={other} onChange={e=>{setOther(e.target.value);setDiff(undefined);}}>
          <option value="">Choose another snapshot…</option>
          {w.snapshots.filter(s=>s.id!==active.id).map(s=><option key={s.id} value={s.id}>{s.name} · {s.kind}</option>)}
        </select></label>
      </div>}
      {active && !build && !loaded?.error && <p role="status">Loading selected snapshot…</p>}
      {!active && tab==="overview" && <p>Import a PoB2 file or code to create your first snapshot.</p>}
      {!active && tab==="compare" && <Collection workspace={w} run={run}/>}
      {active && build && <>
        <section hidden={tab!=="overview"} className="tool-form overview">
          <BuildDetails build={build} snapshot={active}/>
          <div><button className="action" onClick={()=>{setCopy(active);setTab("import");}}>Duplicate &amp; change sets</button></div>
          {diff && <>
            <h3>Changes from {w.snapshots.find(s=>s.id===other)?.name} to {active.name}</h3>
            {comparison?.data && <SideBySide left={comparison.data} right={build}/>}
            {Object.entries(diff).filter(([,v])=>Array.isArray(v)).map(([k,v])=><div key={k} className="fact-row"><strong>{k}</strong><span>{v.join(", ")||"Unchanged"}</span></div>)}
          </>}
          <Exports snapshotId={active.id}/>
        </section>
        <div hidden={tab!=="compare"} className="comparison"><Compare key={active.id} workspace={w} run={run} build={build} snapshot={active}/></div>
        {tab==="tree" && <PassiveTree build={build} compare={comparison?.data}/>}
      </>}
    </div>
  </div></>;
}

export function BuildsWorkspace(){
  const [query,setQuery]=useState("");
  const inputRef=useRef<HTMLInputElement>(null);
  const entries=query.trim()?filterEntries(regexSections,query):[];
  const guides=query.trim()?filterFarmGuides(farmGuides,query):[];
  return <WorkspaceShell sections={regexSections} farms={farmGuides} activePath="/builds" query={query} onQueryChange={setQuery} inputRef={inputRef}>
    {query.trim() && <>
      <div role="status">{entries.length} filters · {guides.length} guides</div>
      <GuideSearchResults guides={guides} query={query}/>
      <div className="entry-list">{entries.map(({entry})=><RegexEntry key={entry.id} entry={entry}/>)}</div>
    </>}
    <div hidden={!!query.trim()}>
      <section className="section-header"><div><p className="breadcrumb">Core <span>/</span> <strong>Private</strong></p>
        <h1>Builds &amp; plans</h1><p>Keep the original build, compare gear and prepare your next upgrade.</p></div></section>
    </div>
    <PrivateAccess>{(workspace,run)=><Desk workspace={workspace} run={run} query={query}/>}</PrivateAccess>
    <p className="legal-note">This product isn’t affiliated with or endorsed by Grinding Gear Games in any way.</p>
  </WorkspaceShell>;
}
