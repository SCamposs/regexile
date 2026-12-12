import { useState } from "react";
import type { PobBuild } from "@/src/domain/pob";
import type { Snapshot } from "@/src/server/storage";
import { itemFacts } from "@/src/domain/items";
import { modifierEvidence, modifierReference } from "@/src/domain/modifiers";
import { Inspector } from "../inspector";
import { request,download,errorText } from "../private-client";

export function ItemDetail({raw,label}:{raw:string;label?:string}) {
  const item=itemFacts(raw);
  const modifiers=modifierReference(item.base,item.itemLevel);
  return <Inspector title={item.name} trigger={label??item.name}>
    <div className="tool-form">
      <p>{item.rarity} · {item.base ?? "Unknown base"} · Item level {item.itemLevel??"?"} · Requires level {item.requiredLevel??"?"}</p>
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
    </div>
  </Inspector>;
}
import { equippedItems as equipped } from "@/src/domain/pob/equipment";
export { equipped };
export function BuildDetails({build:b,snapshot:s}:{build:PobBuild;snapshot:Snapshot}) {
  const a=b.active;
  const tree=b.trees.find(t=>t.id===a.treeId);
  const skills=b.skillSets.find(set=>set.id===a.skillSetId);
  const config=b.configSets.find(set=>set.id===a.configSetId);
  const equipment=equipped(b);
  return <>
    <h2>{s.name}</h2>
    <p>{b.className} · {b.ascendancy} · Level {b.level??"?"} · {s.kind} · {s.provider?"pobb.in · ":""}{b.source.toUpperCase()} · {s.updatedAt.slice(0,10)}</p>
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
          <Inspector title={g.label || g.gems[0]?.name || "Skill group"} trigger={g.label||g.gems[0]?.name||"Group "+g.id}>
            <p>Weapon sets · {g.weaponSets.join(", ") || "Unknown"}</p>
            {g.gems.map((gem,i)=><p key={i}>{gem.name} · Level {gem.level??"?"} · Quality {gem.quality??"?"}% {gem.enabled?"":"· off"}</p>)}
          </Inspector></div>)}
        <div className="fact-row"><span>Tree {tree?.version}</span><strong>{tree?.nodes.length??"?"} nodes</strong></div>
        <details><summary>Combat configuration · {config?.title||"Unknown"}</summary>
          <pre className="item-raw">{JSON.stringify(config?.inputs ?? [],null,2)}</pre>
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
  async function get(format:string){
    try {
      const data=await request<{content:string;included:string[];omitted:string[]}>("export",{snapshotId,planId,format});
      setMessage("Included · "+data.included.join(", ")+". Omitted · "+(data.omitted.join(", ")||"none"));
      if(format==="summary"){setSummary(data.content);return;}
      download("regexile-"+snapshotId.slice(0,8)+(format==="build"?".build":format==="pob"?".xml":"-plan.json"),data.content,format==="pob"?"application/xml":"application/json");
    } catch(e){setMessage(errorText(e));}
  }
  return <div className="tool-form export-tools">
    <div className="tool-row">
      {planId ? <button className="action" onClick={()=>get("plan")}>Export plan</button>
        : <button className="action" onClick={()=>get("build")}>Export .build</button>}
      <button className="action" onClick={()=>get("pob")}>{planId?"PoB2 with swaps":"PoB2 XML"}</button>
      <button className="action" onClick={()=>get("summary")}>Chat summary</button>
    </div>
    {!planId && <p>The official .build file contains the supported planner fields only. For a full copy use Backup.</p>}
    {message && <p role="status">{message}</p>}
    {summary && <label>Review before sharing<textarea rows={6} readOnly value={summary} onFocus={e=>e.target.select()}/></label>}
  </div>;
}
