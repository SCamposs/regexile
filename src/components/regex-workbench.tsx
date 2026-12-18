"use client";
import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { SelectField, Textarea } from "./form-controls";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { exportPreset, importPreset, maxPresetBytes, maxSaved, presetKey, readSaved, updateSaved } from "@/src/domain/regex/presets";
import { CopyButton } from "./copy-button";
import { getRegexEntry, regexSections, type RegexEntry } from "@/src/content/regex";
import { compose, properties, type FilterCatalogue, type Preset, type Property } from "@/src/domain/regex";
import { GENERATOR_URL, LIMIT_URL, SEARCH_LIMIT, TABLET_DATA, TABLET_REVISION_URL, TARGET_PATCH } from "@/src/config/game";
import { targets } from "@/src/content/tablet-evidence";
import { getTechnicalFarmFilter, technicalFarmFilterEvidence, technicalFarmRegexSections } from "@/src/content/farm-archive";

const savedKey = "regexile.presets.1";
const technicalKey = "regexile.presets.farm-1.0.0";
const technicalCatalogue: FilterCatalogue = { getEntry: getTechnicalFarmFilter,
  patch: technicalFarmFilterEvidence.patch, limit: technicalFarmFilterEvidence.limit };
function readSnapshot(archived: boolean) {
  try {
    const saved = localStorage.getItem(savedKey) ?? "";
    return archived ? localStorage.getItem(technicalKey) ?? JSON.stringify(readSaved(saved, technicalCatalogue).saved) : saved;
  }
  catch { return ""; }
}
function subscribe(notify:()=>void) {
  window.addEventListener("storage",notify);
  window.addEventListener("regexile-presets",notify);
  return ()=>{
    window.removeEventListener("storage",notify);
    window.removeEventListener("regexile-presets",notify);
  };
}

function describe(p:Preset, getEntry = getRegexEntry) {
  return [
    ...p.entryIds.map(id=>getEntry(id)?.title),
    ...Object.entries(p.minimums??{}).map(([k,v])=>properties[k as Property]+" "+v+"+"),
  ].join(p.mode==="or"?" OR ":" AND ");
}

// Adjust the examples to the selected percentage and keep tier and revives independent.
function waystoneExamples(entries:RegexEntry[], minimums:Preset["minimums"]={}) {
  const {tier,revives,...percentages}=minimums;
  const rolls=[
    ...Object.values(percentages),
    ...entries.flatMap(entry=>entry.requireAllPatterns
      ? entry.patterns.map(p=>Number(p.sourceText?.match(/(\d+)%$/)?.[1])) : []),
  ].filter(n=>Number.isInteger(n) && n>=0 && n<=999);
  const boundary=rolls.length?Math.max(...rolls):25;
  return [boundary-1,boundary,boundary+1].filter(n=>n>=0).map(n=>({
    label:n+"%",
    text:[
      "Waystone (Tier "+Math.max(15,tier??1)+")",
      "Revives Available: "+(revives??2),
      "Pack Size: +"+n+"%", "Item Rarity: +"+n+"%",
      "Monster Rarity: +"+n+"%", "Monster Effectiveness: +"+n+"%",
    ].join("\n"),
  }));
}

export default function RegexWorkbench({entryId, archived = false}:{entryId?:string; archived?: boolean}) {
  const catalogue = archived ? technicalCatalogue : undefined;
  const getEntry = catalogue?.getEntry ?? getRegexEntry;
  const sections = archived ? technicalFarmRegexSections : regexSections;
  const limit = catalogue?.limit ?? SEARCH_LIMIT;
  const patch = catalogue?.patch ?? TARGET_PATCH;
  const tabletData = archived ? technicalFarmFilterEvidence.tablet : TABLET_DATA;
  const tabletUrl = archived ? technicalFarmFilterEvidence.tabletUrl : TABLET_REVISION_URL;
  const generatorUrl = archived ? technicalFarmFilterEvidence.generatorUrl : GENERATOR_URL;
  const limitUrl = archived ? technicalFarmFilterEvidence.limitUrl : LIMIT_URL;
  const checkTargets = archived
    ? (value: string) => (technicalFarmFilterEvidence.targets as Record<string, string[]>)[value] ?? []
    : targets;
  const [preset,setPreset]=useState<Preset>({entryIds:entryId?[entryId]:[],mode:"and"});
  const snapshot=useSyncExternalStore(subscribe,()=>readSnapshot(archived),()=>"");
  const {saved,invalid}=useMemo(()=>readSaved(snapshot, catalogue),[snapshot,catalogue]);
  const [review,setReview]=useState<ReturnType<typeof importPreset>>();
  const revision=useRef(0);
  const [status,setStatus]=useState("");
  const [text,setText]=useState("");
  const entries=preset.entryIds.map(id=>getEntry(id)!);
  const tablet=entries.some(e=>!e.id.startsWith("maps-"));
  const hasWaystone=entries.some(e=>e.id.startsWith("maps-")) || !!Object.keys(preset.minimums??{}).length;
  let result,issue;
  try { result=compose(preset,text || undefined,catalogue); }
  catch(e){ issue=e instanceof Error ? e.message : "Check your filters."; }

  function change(next:Preset, message=""){
    revision.current++;
    setReview(undefined);
    setPreset(next);
    setStatus(message);
  }

  function save(remove=false){
    try {
      const latest=readSnapshot(archived);
      const updated=updateSaved(latest,preset,remove,catalogue);
      localStorage.setItem(archived ? technicalKey : savedKey,updated);
      window.dispatchEvent(new Event("regexile-presets"));
      setStatus(remove?"Preset removed from this browser.":"Saved in this browser.");
    } catch (e) {
      setStatus(e instanceof Error && !(e instanceof DOMException) ? e.message : "Storage unavailable. Export instead.");
    }
  }

  async function load(file:File){
    const request=++revision.current;
    setReview(undefined);
    setStatus("Checking preset…");
    try {
      if (file.size>maxPresetBytes) throw new Error("Preset exceeds 32 KiB.");
      const data=importPreset(await file.text(),catalogue);
      if(request!==revision.current) return;
      if(data.changed) {
        setStatus("");
        setReview(data);
      } else change(data.preset,"Imported. Save to keep this preset in your browser.");
    } catch(e) {
      if(request===revision.current) setStatus(e instanceof Error ? e.message : "Unable to read preset.");
    }
  }

  return <div className="tool-form workbench">
    {entries.map(entry=><div className="workbench-line" key={entry.id}>
      <div className="tool-row"><strong>{entry.title}</strong>
        <Button className="action" aria-label={"Remove "+entry.title} onClick={()=>change({...preset,entryIds:preset.entryIds.filter(id=>id!==entry.id)})}>Remove</Button>
      </div>
      {entry.description && <p>{entry.description}</p>}
      {entry.patterns.map(p=><p key={p.value}><code>{p.sourceText}</code></p>)}
      <small>{entry.validatedAgainst ? "English examples checked against " + tabletData.revision : "English Waystone properties · " + patch + " client check pending"}</small>
    </div>)}
    <div className="tool-grid">
      <SelectField label="Add a filter" disabled={entries.length>=20} value="" onChange={value=>{
        if (value) change({...preset,entryIds:[...preset.entryIds,value]});
      }} options={[
        { value: "", label: entries.length>=20?"20 filters selected":"Choose a requirement…" },
        ...sections.filter(section=>section.group==="maps" ? !tablet : !hasWaystone).map(section=>({
          label: section.navigationLabel,
          items: section.entries.filter(e=>e.verification!=="historical" && !preset.entryIds.includes(e.id))
            .map(e=>({ value: e.id, label: e.title })),
        })).filter(group=>group.items.length),
      ]} />
      <SelectField label="Match" value={preset.mode ?? "and"} onChange={value=>change({...preset,mode:value as Preset["mode"]})}
        options={[{ value: "and", label: "All requirements" }, { value: "or", label: "Any requirement" }]} />
    </div>
    {(!tablet || Object.keys(preset.minimums??{}).length>0) && <details open={!entryId}>
      <summary>Waystone minimums</summary>
      <div className="tool-grid">{(Object.keys(properties) as Property[]).map(key=>
        <label key={key}>{properties[key]}{key==="tier"||key==="revives"?"":" %"}
          <Input type="number" min={key==="tier"?1:0} max={key==="tier"?16:key==="revives"?6:999}
            value={preset.minimums?.[key]??""} placeholder="Any"
            onChange={event=>{
              const minimums={...preset.minimums};
              if(event.target.value==="") delete minimums[key];
              else minimums[key]=event.target.valueAsNumber;
              change({...preset,minimums});
            }}/>
        </label>)}</div>
    </details>}
    <label>English item text<Textarea spellCheck={false} rows={3} value={text} placeholder="Paste a copied item to check these filters…" onChange={e=>setText(e.target.value)}/></label>
    {!tablet && <div className="tool-row"><span>Samples · synthetic</span>
      {waystoneExamples(entries,preset.minimums).map(example=>
        <Button className="action" key={example.label} onClick={()=>setText(example.text)}>{example.label}</Button>)}
      <Button className="action" onClick={()=>setText("Item Class: Waystones\nRarity: Rare")}>Try header only</Button>
    </div>}
    {tablet && <div className="tool-row"><span>Samples · synthetic</span>
      <Button className="action" onClick={()=>setText(["Rarity: Rare",...entries.flatMap(entry=>entry.patterns.map(p=>p.sourceText))].join("\n"))}>Try example lines</Button>
      <Button className="action" onClick={()=>setText("Item Class: Tablets\nRarity: Rare\nPrecursor Tablet")}>Try header only</Button>
    </div>}
    <div role="status">{issue || (result && <>
      <strong className={result.matches===false?"tool-error":"tool-success"}>{result.matches==null?"Ready to test":result.matches?"Match":"No match"}</strong>
      {" · "}{result.length===null?"Separate searches":result.length+" / "+limit+" characters"}
      {result.guidance && <p>{result.guidance}</p>}
    </>)}</div>
    {result?.searches.map((s,i)=><div key={s}>
      {result.searches.length>1 && <small>Search {i+1} · {s.length} / {limit} characters</small>}
      <div className="pattern-bar"><code>{s}</code><CopyButton value={s}/></div>
    </div>)}
    {tablet && result && <small>Text matching only. Check Tablet eligibility and affix limits in farm preparation.</small>}
    {text && result && result.checks.map(c=><div key={c.pattern}>
      {result.mode==="or" && <strong>{c.matches?"Matched":"Missed"} alternative</strong>}
      {c.clauses.map(part=><p className="clause" key={part.pattern}>
        <span className={part.matches?"tool-success":"tool-error"}>{part.matches?"Matched":"Missing"}</span>{" "}
        {part.label} <code>{part.pattern}</code>
      </p>)}
    </div>)}
    <div className="tool-row">
      <Button className="action" disabled={!result || invalid} onClick={()=>save()}>Save preset</Button>
      {result && <a className="action" href={"data:application/json;charset=utf-8,"+encodeURIComponent(exportPreset(preset,catalogue))} download="regexile-preset.json">Export preset</a>}
      {saved.some(p=>presetKey(p)===presetKey(preset)) && <Button className="action" disabled={invalid} onClick={()=>save(true)}>Remove saved preset</Button>}
    </div>
    {!!saved.length && <SelectField label={`Saved in this browser (${saved.length}/${maxSaved})`} value="" onChange={value=>{
      if(value!=="") change(saved[Number(value)],"Loaded with current catalogue filters.");
    }} options={[{ value: "", label: "Load a preset…" }, ...saved.map((p,i)=>({ value: String(i), label: describe(p,getEntry) }))]} />}
    {invalid && <p role="alert">Some saved presets cannot be read. Your stored data was left intact. Use Export preset to keep your changes.</p>}
    <label>Import preset<Input type="file" accept=".json,application/json" onChange={e=>{
      const file=e.target.files?.[0];
      e.target.value="";
      if(file) void load(file);
    }}/></label>
    <span role="status">{status}</span>
    {review && <div className="workbench-line">
      <p role="alert">This file targets {review.patch}. Its patch or filters differ from the current catalogue. Review the rebuilt searches before applying them.</p>
      <strong>{describe(review.preset,getEntry)}</strong>
      {review.current.map(s=><p key={s}><code>{s}</code></p>)}
      <div className="tool-row">
        <Button className="action" onClick={()=>change(review.preset,"Updated preset loaded. Save to keep it in this browser.")}>Use updated preset</Button>
        <Button className="action" onClick={()=>setReview(undefined)}>Cancel</Button>
      </div>
    </div>}
    <details><summary>Sources and limits</summary>
      <p>PoE2 {patch} · English. Case-insensitive JavaScript line matching on local text. A match does not confirm stash behavior, item eligibility or market value. No text is sent to a server.</p>
      <p><a href={limitUrl} target="_blank" rel="noreferrer">poe.re search budget</a> · <a href={generatorUrl} target="_blank" rel="noreferrer">Waystone generator</a> · 12 Dec 2026. Older clients may have a lower limit.</p>
      {tablet && <p><a href={tabletUrl} target="_blank" rel="noreferrer">{tabletData.revision}</a> · {tabletData.date} · Non-unique Tablet affixes. {entries.flatMap(e=>e.patterns.flatMap(p=>checkTargets(p.value))).map(t=>"Tower"+t).join(", ")}</p>}
      {entries.map(e=>e.sources?.map(s=><p key={e.id+s.url}>Earlier reference · <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> · {s.verifiedAt}</p>))}
    </details>
  </div>;
}
