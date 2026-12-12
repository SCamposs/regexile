"use client";

import { useState } from "react";
import { CopyButton } from "./copy-button";
import { getRegexEntry, regexSections } from "@/src/content/regex";
import { compose, properties, type Preset, type Property } from "@/src/domain/regex";
import { GENERATOR_URL, LIMIT_URL, SEARCH_LIMIT, TABLET_DATA, TARGET_PATCH } from "@/src/config/game";
import { targets } from "@/src/content/tablet-evidence";

const savedKey = "regexile.presets.1";
function initialPresets(): Preset[] {
  try {
    const value:unknown=JSON.parse(localStorage.getItem(savedKey) ?? "[]");
    if(!Array.isArray(value)) return [];
    return value.slice(0,20).filter(p=>{
      if(!Array.isArray(p?.entryIds) || !["and","or"].includes(p.mode) ||
        (p.minimums!==undefined && (!p.minimums || typeof p.minimums!=="object" || Array.isArray(p.minimums)))) return false;
      try { compose(p); return true; } catch { return false; }
    });
  } catch { return []; }
}

export default function RegexWorkbench({entryId}:{entryId?:string}) {
  const [preset,setPreset]=useState<Preset>({entryIds:entryId?[entryId]:[],mode:"and"});
  const [saved,setSaved]=useState(initialPresets);
  const [status,setStatus]=useState("");
  const [text,setText]=useState("");
  const entries=preset.entryIds.map(id=>getRegexEntry(id)!);
  const tablet=entries.some(e=>!e.id.startsWith("maps-"));
  let result,issue;
  try { result=compose(preset,text || undefined); }
  catch(e){ issue=e instanceof Error ? e.message : "Check your filters."; }

  function save(){
    const next=[preset,...saved.filter(value=>JSON.stringify(value)!==JSON.stringify(preset))].slice(0,20);
    try { localStorage.setItem(savedKey,JSON.stringify(next));setSaved(next);setStatus("Saved in this browser."); }
    catch {setStatus("Storage unavailable. Export instead.");}
  }

  return <div className="tool-form workbench">
    {entries.map(entry=><div className="workbench-line" key={entry.id}>
      <div className="tool-row"><strong>{entry.id===entryId?"English source":entry.title}</strong>
        <button className="action" onClick={()=>setPreset({...preset,entryIds:preset.entryIds.filter(id=>id!==entry.id)})}>Remove</button>
      </div>
      {entry.patterns.map(p=><p key={p.value}><code>{p.sourceText}</code></p>)}
      <small>{entry.validatedAgainst ? "English affixes checked against " + TABLET_DATA.revision : "English Waystone properties · 1.0 client check pending"}</small>
    </div>)}
    <div className="tool-grid">
      <label>Add a filter<select value="" onChange={e=>{
        if (e.target.value) setPreset({...preset,entryIds:[...preset.entryIds,e.target.value]});
      }}><option value="">Choose a requirement…</option>{regexSections.map(section=>
        <optgroup label={section.navigationLabel} key={section.slug}>
          {section.entries.filter(e=>e.verification!=="historical" && !preset.entryIds.includes(e.id))
            .map(e=><option key={e.id} value={e.id}>{e.title}</option>)}
        </optgroup>)}</select></label>
      <label>Match<select value={preset.mode} onChange={e=>setPreset({...preset,mode:e.target.value as Preset["mode"]})}>
        <option value="and">All requirements</option><option value="or">Any requirement</option></select></label>
    </div>
    {(!tablet || Object.keys(preset.minimums??{}).length>0) && <details open={!entryId}>
      <summary>Waystone minimums</summary>
      <div className="tool-grid">{(Object.keys(properties) as Property[]).map(key=>
        <label key={key}>{properties[key]}{key==="tier"||key==="revives"?"":" %"}
          <input type="number" min={key==="tier"?1:0} max={key==="tier"?16:key==="revives"?6:999}
            value={preset.minimums?.[key]??""} placeholder="Any"
            onChange={event=>{
              const minimums={...preset.minimums};
              if(event.target.value==="") delete minimums[key];
              else minimums[key]=event.target.valueAsNumber;
              setPreset({...preset,minimums});
            }}/>
        </label>)}</div>
    </details>}
    <label>English item text<textarea spellCheck={false} rows={3} maxLength={16384} value={text} placeholder="Paste a copied item to check these filters…" onChange={e=>setText(e.target.value)}/></label>
    {!tablet && <div className="tool-row"><span>Sample · synthetic</span>{[24,25,26].map(n=>
      <button className="action" key={n} onClick={()=>setText("Waystone (Tier 15)\nRevives Available: 2\nPack Size: +"+n+"%\nItem Rarity: +40%\nMonster Rarity: +"+n+"%")}>{n}%</button>)}</div>}
    <div role="status">{issue || (result && <>
      <strong className={result.matches===false?"tool-error":"tool-success"}>{result.matches==null?"Ready to test":result.matches?"Match":"No match"}</strong>
      {" · "}{result.length??"Separate searches"} / {SEARCH_LIMIT} characters
      {result.guidance && <p>{result.guidance}</p>}
    </>)}</div>
    {result?.searches.map(s=><div key={s} className="pattern-bar"><code>{s}</code><CopyButton value={s}/></div>)}
    {text && result && result.checks.length>1 && result.checks.map(c=><p className="clause" key={c.pattern}>{c.matches?"Matched":"Missing"} <code>{c.pattern}</code></p>)}
    <div className="tool-row">
      <button className="action" disabled={!result} onClick={save}>Save preset</button>
      <a className="action" href={"data:application/json;charset=utf-8,"+encodeURIComponent(JSON.stringify({version:1,targetPatch:TARGET_PATCH,preset,searches:result?.searches},null,2))} download="regexile-preset.json">Export preset</a>
      <span role="status">{status}</span>
    </div>
    {!!saved.length && <label>Saved in this browser<select value="" onChange={e=>{if(e.target.value!=="")setPreset(saved[Number(e.target.value)]);}}>
      <option value="">Load a preset…</option>
      {saved.map((p,i)=><option key={i} value={i}>{p.entryIds.map(id=>getRegexEntry(id)?.title).join(" + ")} {Object.entries(p.minimums??{}).map(([k,v])=>k+" "+v+"+").join(", ")}</option>)}
    </select></label>}
    <details><summary>Sources and limits</summary>
      <p>PoE2 {TARGET_PATCH} · English. Case-insensitive JavaScript line matching on local text. A match does not confirm stash behavior, item eligibility or market value. No text is sent to a server.</p>
      <p><a href={LIMIT_URL} target="_blank" rel="noreferrer">poe.re search budget</a> · <a href={GENERATOR_URL} target="_blank" rel="noreferrer">Waystone generator</a> · 12 Dec 2026. Older clients may have a lower limit.</p>
      {tablet && <p><a href={TABLET_DATA.url} target="_blank" rel="noreferrer">{TABLET_DATA.revision}</a> · {TABLET_DATA.date} · Non-unique Tablet affixes. {entries.flatMap(e=>e.patterns.flatMap(p=>targets(p.value))).map(t=>"Tower"+t).join(", ")}</p>}
      {entries.map(e=>e.sources?.map(s=><p key={e.id+s.url}>Earlier reference · <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> · {s.verifiedAt}</p>))}
    </details>
  </div>;
}
