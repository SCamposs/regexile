import { Button } from "@base-ui/react/button";
import { Textarea } from "@/src/components/form-controls";
import { useState } from "react";
import type { BuildView, SnapshotInfo } from "@/src/server/projections";
import { CopyButton } from "../copy-button";
import { itemFacts } from "@/src/domain/items";
import { modifierEvidence, modifierReference } from "@/src/domain/modifiers";
import { Inspector } from "../inspector";
import { request,download,errorText } from "../private-client";

export function ItemDetail({raw,label}:{raw:string;label?:string}) {
  const name=label??raw.match(/^Rarity:[^\r\n]*\r?\n([^\r\n]+)/im)?.[1]?.trim()??"Inspect item";
  return <Inspector title={name} trigger={name}><ItemBody raw={raw}/></Inspector>;
}

function ItemBody({raw}:{raw:string}) {
  const item=itemFacts(raw);
  const modifiers=modifierReference(item.base,item.itemLevel);
  return <div className="tool-form">
      <p>{item.rarity} · {item.base ?? "Unknown base"} · Item level {item.itemLevel??"?"} · Requires level {item.requiredLevel??"?"}</p>
      <div className="fact-row"><span>Requirements</span><span>{Object.entries(item.attributes).map(([key,value])=>key.slice(0,3)+" "+(value??"?")).join(" · ")}</span></div>
      <div className="fact-row"><span>Quality {item.quality==null?"?":item.quality+"%"}</span><span>Sockets {item.sockets??"?"} {item.corrupted?"· Corrupted":""}</span></div>
      {item.variant && <p>Variant · {item.variant}</p>}
      <h3>Source text</h3>
      <pre className="item-raw">{raw}</pre>
      {item.unknown.length>0 && <details><summary>Uninterpreted lines ({item.unknown.length})</summary><pre className="item-raw">{item.unknown.join("\n")}</pre></details>}
      <details><summary>Modifier tiers for this base</summary>
        {modifiers.length ? <>
          <p>{modifierEvidence.note}</p>
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Available tiers"><table><thead><tr><th>Affix</th><th>Tier</th><th>Min. ilvl</th><th>Range</th><th>Source</th></tr></thead>
            <tbody>{modifiers.map(m=><tr key={m.id}><td>{m.affix}</td><td>{m.tier}</td><td>{m.level}</td><td>{m.range}</td><td>{m.method}</td></tr>)}</tbody></table></div>
          <a href={modifierEvidence.source} target="_blank" rel="noreferrer">{modifierEvidence.revision}</a>
        </> : <p>Supply a supported helmet or boots base and item level to see eligible rolls.</p>}
      </details>
    </div>;
}
import { equippedItems as equipped } from "@/src/domain/pob/equipment";
export { equipped };
export function BuildDetails({build:b,snapshot:s}:{build:BuildView;snapshot:SnapshotInfo}) {
  const a=b.active;
  const tree=b.trees.find(t=>t.id===a.treeId);
  const skills=b.skillSets.find(set=>set.id===a.skillSetId);
  const config=b.configSets.find(set=>set.id===a.configSetId);
  const equipment=equipped(b);
  return <>
    <h2>{s.name}</h2>
    <p>{b.className||"Unknown class"} · {b.ascendancy||"No ascendancy"} · Level {b.level??"?"} · {s.kind} · {s.shared?"pobb.in · ":""}{b.source.toUpperCase()} · {s.updatedAt.slice(0,10)}</p>
    {s.notes && <p>{s.notes}</p>}
    <div className="context-strip">{[["Loadout",a.loadoutId],["Items",a.itemSetId],["Skills",a.skillSetId],["Tree",a.treeId],["Weapon",a.weaponSet],["Config",a.configSetId]].map(([k,v])=>
      <div key={k}><span>{k}</span><strong>{v??"—"}</strong></div>)}</div>
    {b.warnings.map((w,i)=><p key={i}>{w}</p>)}
    <div className="build-columns">
      <div><h3>Equipment</h3>
        {equipment.map(i=><div className="fact-row" key={i.slot}><span>{i.slot}</span><ItemDetail raw={i.raw}/></div>)}
        {!equipment.length && <p>No equipped items in this context.</p>}
      </div>
      <div><h3>Skills · {skills?.title || a.skillSetId || "Unselected"}</h3>
        {skills?.groups.map(g=><div key={g.id} className="fact-row">
          <span>{g.id===a.mainSkillId?"Main":"#"+g.id} {g.enabled?"":"· off"}</span>
          <Inspector title={g.label || g.gems[0]?.name || "Skill group"} trigger={[g.gems[0]?.name,g.label!==g.gems[0]?.name?g.label:""].filter(Boolean).join(" · ")||"Group "+g.id}>
            <p>Weapon sets · {g.weaponSets.join(", ") || "Unknown"}</p>
            {g.gems.map((gem,i)=><p key={i}>{gem.name} · Level {gem.level??"?"} · Quality {gem.quality??"?"}% {gem.enabled?"":"· off"}</p>)}
          </Inspector></div>)}
        <div className="fact-row"><span>Tree {tree?.version}</span><strong>{tree?.nodes.length??"?"} nodes</strong></div>
        <details><summary>Combat configuration · {config?.title||"Unknown"}</summary>
          {!config?.inputs.length && <p>No explicit inputs in this selection.</p>}
          {config?.inputs.map(({name,...values},i)=><div className="fact-row" key={i}><span>{name||"Input"}</span>
            <strong>{Object.entries(values).map(([k,v])=>["number","boolean","string"].includes(k)?v:k+" = "+v).join(" · ")||"?"}</strong></div>)}
          {!!config?.placeholders.length && <details><summary>Placeholders · {config.placeholders.length}</summary>
            <pre className="item-raw">{JSON.stringify(config.placeholders,null,2)}</pre></details>}
          {config?.customModifiers.map((m,i)=><div key={i}><h4>{m.title||"Custom modifiers"} · {m.enabled?"On":"Off"}</h4><pre className="item-raw">{m.text}</pre></div>)}
        </details>
        {!!b.importedStats.length && <details><summary>Imported stats · cached by PoB2</summary>
          <p>May be stale. Comparisons use a fresh calculation.</p>
          {b.importedStats.map((r,i)=><div className="fact-row" key={i}><span>{r.stat}</span>{r.value}</div>)}
        </details>}
      </div>
    </div>
  </>;
}

export function Exports({snapshotId,planId}:{snapshotId:string;planId?:string}) {
  const [message,setMessage]=useState("");
  const [summary,setSummary]=useState("");
  const [pending,setPending]=useState(false);
  const [isSheet,setIsSheet]=useState(false);
  async function get(format:string){
    if(pending) return;
    setPending(true);
    setMessage("");setSummary("");
    try {
      const sheet=format==="sheet";
      const data=await request<{content:string;included:string[];omitted:string[]}>(
        sheet?"sheet":"export",sheet?{snapshotId,planId}:{snapshotId,planId,format});
      setMessage("Included · "+data.included.join(", ")+". Omitted · "+(data.omitted.join(", ")||"none"));
      if(format==="summary"||sheet){setIsSheet(sheet);setSummary(data.content);return;}
      download("regexile-"+snapshotId.slice(0,8)+(format==="build"?".build":format==="pob"?".xml":"-plan.json"),data.content,format==="pob"?"application/xml":"application/json");
    } catch(e){setMessage(errorText(e));}
    finally{setPending(false);}
  }
  return <div className="tool-form export-tools">
    <div className="tool-row">
      {planId ? <Button disabled={pending} className="action" onClick={()=>get("plan")}>Export plan</Button>
        : <Button disabled={pending} className="action" onClick={()=>get("build")}>Export .build</Button>}
      <Button disabled={pending} className="action" onClick={()=>get("pob")}>{planId?"PoB2 with swaps":"PoB2 XML"}</Button>
      <Button disabled={pending} className="action" onClick={()=>get("summary")}>Chat summary</Button>
      <Button disabled={pending} className="action" onClick={()=>get("sheet")}>GPT sheet · PT-BR</Button>
    </div>
    {!planId && <p>The official .build file contains the supported planner fields only. For a full copy use Backup.</p>}
    {(pending || message) && <p role="status">{pending?"Preparing export…":message}</p>}
    {summary && <>
      <label>Review before sharing<Textarea lang={isSheet?"pt-BR":undefined} rows={isSheet?12:6} readOnly value={summary} onFocus={e=>e.target.select()}/></label>
      <div className="tool-row">
        <CopyButton value={summary} label={isSheet?"Copy sheet":"Copy summary"} privateText/>
        {isSheet && <Button className="action" onClick={()=>download("regexile.md",summary,"text/markdown;charset=utf-8")}>Download .md</Button>}
        <Button className="action" onClick={()=>{setSummary("");setMessage("");}}>Close preview</Button>
      </div>
    </>}
  </div>;
}
