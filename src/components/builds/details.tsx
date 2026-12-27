import { Tooltip } from "@base-ui/react/tooltip";
import { SlotArt } from "../slot-art";
import { itemDetails } from "@/src/domain/item-inspection";
import { slotView } from "@/src/domain/pob/slot-view";
import { Button } from "@base-ui/react/button";
import { Textarea } from "@/src/components/form-controls";
import { useState } from "react";
import type { BuildView, SnapshotInfo } from "@/src/server/projections";
import { CopyButton } from "../copy-button";
import { itemFacts } from "@/src/domain/items";
import { modifierEvidence, modifierReference } from "@/src/domain/modifiers";
import { Inspector } from "../inspector";
import { request,download,errorText } from "../private-client";

type Slot = ReturnType<typeof slotView>["gear"][number];

export function ItemDetail({raw,label,slot}:{raw:string;label?:string;slot?:Slot}) {
  const details=itemDetails({raw,modRanges:[]});
  const name=label ?? (details.rarity ? details.name : null) ?? "Unidentified item";
  const rarity=details.rarity?.toLowerCase() ?? "unknown";
  const preview=details.modifiers.filter(mod=>!mod.categories.some(tag=>/^(variant|version|disabled|base)\b/i.test(tag))).slice(0,3);
  return <Inspector title={<span className="gear-title" data-rarity={rarity}>
    {slot && <SlotArt slot={slot.name} base={details.base}/>}
    {name}
  </span>} trigger={name} renderTrigger={open=>
    <Tooltip.Root>
      <Tooltip.Trigger type="button" className={slot?"action gear-card":"action inspect"}
        data-rarity={rarity} aria-haspopup="dialog" onClick={open}>
        {slot ? <>
          <SlotArt slot={slot.name} base={details.base}/>
          <span><small>{slot.name} · {rarity}</small><strong>{name}</strong>
            {details.base && details.base!==name && <span>{details.base}</span>}
          </span>
        </> : name}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner className="gear-positioner" sideOffset={6} collisionPadding={12}>
          <Tooltip.Popup className="gear-preview" role="tooltip">
            <strong>{rarity} · {details.base ?? "Unknown base"}{details.itemLevel!=null && " · ilvl "+details.itemLevel}</strong>
            {preview.map((mod,i)=><span key={i}>{mod.categories.some(tag=>/^rune(?:$|:)/i.test(tag)) && "Rune · "}{mod.text}</span>)}
            <small>Open for details and source</small>
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>}>
    <ItemBody raw={raw} runes={slot?.runes}/>
  </Inspector>;
}

function Equipment({build}:{build:BuildView}) {
  const {gear,jewels}=slotView(build);
  const filled=gear.filter(slot=>!slot.empty);
  const empty=gear.filter(slot=>slot.empty);
  function card(slot:Slot) {
    return slot.raw ? <ItemDetail key={slot.name} raw={slot.raw} slot={slot}/> :
      <div key={slot.name} className="gear-missing">{slot.name} · Item unavailable</div>;
  }
  return <section aria-label="Equipment" className="gear">
    <h3>Equipment <small>· Weapon set {build.active.weaponSet ?? "unknown"}</small></h3>
    {filled.length ? <div className="gear-grid">{filled.map(card)}</div> :
      <p>{gear.length ? "All reported slots are empty." : "No slot data for this selection."}</p>}
    {empty.length>0 && <details><summary>Empty slots ({empty.length})</summary>
      <p>{empty.map(slot=>slot.name).join(" · ")}</p></details>}
    {!!jewels.length && <><h3>Passive tree jewels</h3><div className="gear-grid">{jewels.map(card)}</div></>}
    <details><summary>Equipment list</summary>
      {[...gear,...jewels].map(slot=><div className="fact-row" key={slot.name}>
        <span>{slot.name}</span>{slot.raw?<ItemDetail raw={slot.raw}/> : slot.empty?"Empty":"Unknown"}
      </div>)}
      <p>Only slots reported by this selection are shown. Missing slots are unknown.</p>
    </details>
  </section>;
}

function ItemBody({raw,runes}:{raw:string;runes?:string[]}) {
  const item=itemFacts(raw);
  const details=itemDetails({raw,modRanges:[]});
  const groups=new Map<string,typeof details.modifiers>();
  for(const mod of details.modifiers) {
    const category=mod.categories.join(" · ");
    if(!groups.has(category)) groups.set(category,[]);
    groups.get(category)!.push(mod);
  }
  const modifiers=modifierReference(item.base,item.itemLevel);
  const requirements=[
    item.requiredLevel!=null && item.requiredLevel>0 ? "Level "+item.requiredLevel : null,
    ...Object.entries(item.attributes).map(([key,value])=>value!=null && value>0 ? key.slice(0,3)+" "+value : null),
  ].filter(Boolean);
  const properties=details.properties.filter(p=>
    !/^(Item Level|LevelReq|Level|Quality|Sockets|Implicits|Str(?:ength)?|Dex(?:terity)?|Int(?:elligence)?)$/i.test(p.name)
    && !(p.name==="Requirements" && /^Level \d+(?:,? \d+ (?:Str(?:ength)?|Dex(?:terity)?|Int(?:elligence)?))*$/i.test(p.value)));
  return <div className="tool-form">
      <p>{details.rarity ?? "Unknown rarity"} · {details.base ?? "Unknown base"}{item.itemLevel!=null && " · Item level "+item.itemLevel}</p>
      {requirements.length>0 && !properties.some(p=>p.name==="Requirements") &&
        <div className="fact-row"><span>Requirements</span><span>{requirements.join(" · ")}</span></div>}
      {(item.quality!=null || item.sockets || item.corrupted) && <div className="fact-row">
        {item.quality!=null && <span>Quality {item.quality}%</span>}
        {item.sockets && <span>Sockets {item.sockets}</span>}
        {item.corrupted && <span>Corrupted</span>}
      </div>}
      {properties.map((p,i)=>
        <div className="fact-row" key={i}><span>{p.name}</span><strong>{p.value}</strong></div>)}
      {runes?.map(rune=><p key={rune}>{rune}</p>)}
      {groups.size>0 && <p>Modifiers as imported. Variant and conditional effects may be inactive.</p>}
      {Array.from(groups,([group,mods])=><section key={group} className="gear-mods">
        <h3>{group}</h3>{mods.map((mod,i)=><p key={i}>{mod.text}</p>)}
      </section>)}
      {(details.truncated || details.omittedLines>0) && <p>Some lines are only available in the source.</p>}
      <div className="tool-row"><h3>Source text</h3><CopyButton privateText value={raw} label="Copy item"/></div>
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

  return <>
    <p className="build-identity"><strong>{b.className||"Unknown class"} · {b.ascendancy||"No ascendancy"}</strong> · <strong>Level {b.level??"?"}</strong> · {s.shared?"pobb.in · ":""}{b.source.toUpperCase()}</p>
    {s.notes && <p>{s.notes}</p>}
    <div className="context-strip">{[["Loadout",a.loadoutId],["Item set",a.itemSetId],["Skill set",a.skillSetId],["Tree ID",a.treeId],["Weapon set",a.weaponSet],["Config ID",a.configSetId]].map(([k,v])=>
      <div key={k}><span>{k}</span><strong>{v??"—"}</strong></div>)}</div>
    {b.warnings.map((w,i)=><p key={i}>{w}</p>)}
    <Equipment key={s.id} build={b}/>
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
          <p>These cached values may be stale. Check the calculation mode in Items & plans.</p>
          {b.importedStats.map((r,i)=><div className="fact-row" key={i}><span>{r.stat}</span>{r.value}</div>)}
        </details>}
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
