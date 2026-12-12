import { useEffect, useRef, useState } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import type { BuildView, SnapshotInfo } from "@/src/server/projections";
import { stats, itemFacts, type compareItems } from "@/src/domain/items";
import type { Plan } from "@/src/server/storage";
import type { simulate } from "@/src/server/worker";
import { errorText, request, type Run, type Workspace } from "../private-client";
import { equipped, Exports, ItemDetail } from "./details";
import { CopyButton } from "../copy-button";

type Comparison = ReturnType<typeof compareItems>;
type Simulation = Awaited<ReturnType<typeof simulate>>;
export type Draft = {
  swaps:Plan["swaps"]; constraints:NonNullable<Plan["constraints"]>;
  unit:string; amount:string; title:string; reason:string; deps:string;
  status:Plan["status"]; editing?:Plan;
};
export const blankDraft:Draft={
  swaps:[{slot:"",itemId:""}],constraints:[],unit:"Exalted Orb",amount:"",
  title:"",reason:"",deps:"",status:"proposed"
};
type Props = {workspace:Workspace;run:Run;build:BuildView;snapshot:SnapshotInfo;
  draft:Draft; patch:(fields:Partial<Draft>)=>void};
const statusText={met:"Met",unmet:"Unmet",unknown:"Unknown"};

export function Collection({workspace,run}:{workspace:Workspace;run:Run}){
  const [raw,setRaw]=useState("");
  const [amount,setAmount]=useState("");
  const [unit,setUnit]=useState("Exalted Orb");
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const facts=itemFacts(raw);
  const [limit,setLimit]=useState(20);
  async function submit(){
    setError(""); setSaving(true);
    try {
      await run("saveItem",{revision:workspace.revision,raw,price:amount?{amount:Number(amount),unit}:undefined});
      setRaw("");setAmount("");
    } catch(e){setError(errorText(e));}
    finally {setSaving(false);}
  }
  return <section className="tool-form">
    <h2>Candidate items</h2>
    <label>Copied item text<textarea disabled={saving} rows={5} spellCheck={false} value={raw} maxLength={8192} onChange={e=>setRaw(e.target.value)} placeholder="Paste one English item, including its Rarity line…"/></label>
    {raw.trim() && <div className="tool-row"><ItemDetail raw={raw}/><span>Item level {facts.itemLevel??"unknown"} · {facts.unknown.length} unparsed lines</span></div>}
    <div className="tool-grid">
      <label>Price paid or quoted<input disabled={saving} type="number" min={0} step="any" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Unknown"/></label>
      <label>Currency<input disabled={saving} value={unit} onChange={e=>setUnit(e.target.value)} maxLength={100}/></label>
    </div>
    <div className="tool-row"><button className="action primary" disabled={saving||!workspace.canWrite||!raw.trim()||Number(amount)<0} onClick={submit}>Save item</button>
      {error && <span className="tool-error" role="alert">{error}</span>}</div>
    {!!workspace.items.length && <details><summary>Saved items ({workspace.items.length})</summary>
      {workspace.items.slice(0,limit).map(c=><div className="fact-row" key={c.id}><ItemDetail raw={c.raw} label={c.name}/><span>{c.price?c.price.amount+" "+c.price.unit:"No price"}</span></div>)}
      {workspace.items.length>limit && <button className="action" onClick={()=>setLimit(n=>n+20)}>More items</button>}
    </details>}
  </section>;
}

const labels:Record<string,string>={
  EnergyShield:"Energy shield",FireResist:"Fire resistance",ColdResist:"Cold resistance",
  LightningResist:"Lightning resistance",ChaosResist:"Chaos resistance",
  AverageHit:"Average hit",TotalDPS:"Total DPS",Str:"Strength",Dex:"Dexterity",Int:"Intelligence",
};
const direction=(n?:number)=>n==null||!n?"":n>0?"gain":"loss";
function EngineResult({data}:{data:Simulation}) {
  if(data.status==="unavailable") return <p role="status">{data.reason}</p>;
  const {baseline, candidate}=data;
  const metrics=[...new Set([...Object.keys(baseline.metrics),...Object.keys(candidate.metrics)])];
  const format=(n?:number)=>n==null?"Unknown":n.toLocaleString("en",{maximumFractionDigits:3});
  return <div className="tool-form">
    <h3>{baseline.skill} · PoB2 {data.engine.version}</h3>
    <p>Weapon {baseline.weaponSet} · Skill group {baseline.mainSkillId} · Configuration {baseline.configSetId}</p>
    <div className="table-scroll" role="region" aria-label="Calculated changes" tabIndex={0}><table className="numeric">
      <thead><tr><th>PoB2</th><th>Before</th><th>After</th><th aria-label="Change">Δ</th></tr></thead>
      <tbody>{metrics.map(k=>{
        const a=baseline.metrics[k], b=candidate.metrics[k];
        const delta=a==null || b==null ? undefined : b-a;
        return <tr key={k}><th>{labels[k]??k}</th><td>{format(a)}</td><td>{format(b)}</td>
          <td className={direction(delta)}>{delta!=null && delta>0?"+":""}{format(delta)}</td></tr>;
      })}</tbody>
    </table></div>
    <p>{data.limitations}</p>
  </div>;
}

export function Compare({workspace,run,build,snapshot,draft,patch}:Props) {
  const slots=equipped(build);
  const {swaps,constraints,unit,amount,title,reason,deps,editing,status}=draft;
  const [result,setResult]=useState<Comparison>();
  const [engine,setEngine]=useState<Simulation>();
  const [error,setError]=useState("");
  const [pending,setPending]=useState("");
  const latest=editing && workspace.plans.find(p=>p.id===editing.id);
  const conflict=!!editing && JSON.stringify(latest)!==JSON.stringify(editing);
  const editor=useRef<HTMLHeadingElement>(null);
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  function resetResult(){
    controller.current?.abort(); setEngine(undefined);setResult(undefined);setError("");
  }
  const scenario={snapshotId:snapshot.id,swaps,budget:amount?{amount:Number(amount),unit}:undefined,constraints};
  const ready=swaps.every(s=>s.itemId&&s.slot) && !pending;
  async function act(action:"compare"|"simulate"|"savePlan"){
    setPending(action);setError("");
    try {
      if(action==="savePlan"){
        if(conflict) throw new Error("A newer version exists. Review your draft before saving.");
        await run(action,{...scenario,revision:workspace.revision,planId:editing?.id,title,reason,
          dependencies:deps.split("\n").map(s=>s.trim()).filter(Boolean),status});
        patch({editing:undefined,title:"",reason:"",deps:"",status:"proposed"});
      } else {
        const c = new AbortController(); controller.current=c;
        if (action==="simulate") setEngine(await request<Simulation>(action,scenario,c.signal));
        else setResult(await request<Comparison>(action,scenario,c.signal));
      }
    } catch(e){setError(e instanceof Error && e.name==="AbortError"?"Calculation cancelled.":errorText(e));}
    finally{setPending("");}
  }
  function load(plan:Plan,duplicate:boolean) {
    resetResult();
    patch({swaps:plan.swaps,constraints:plan.constraints??[],
      unit:plan.budget?.unit??"Exalted Orb",amount:plan.budget?String(plan.budget.amount):"",
      title:duplicate?plan.title.slice(0,93)+" · copy":plan.title,reason:plan.reason,
      deps:plan.dependencies?.join("\n")??"",status:duplicate?"proposed":plan.status,editing:duplicate?undefined:plan});
    editor.current?.focus();
  }
  return <>
    <section className="tool-form">
      <h2 ref={editor} tabIndex={-1}>Compare swaps</h2>
      {editing && <p>Editing · {editing.title}</p>}
      {!result && (title||reason) && <p role="status">Draft kept for this snapshot. Compare items to review your plan.</p>}
      {conflict && <div className="tool-form">
        <p className="tool-error" role="alert">This plan changed elsewhere. Your draft is still here. Review the latest plan below or keep your version separately.</p>
        <div className="tool-row">
          <button className="action" onClick={()=>{patch({editing:undefined,status:"proposed"});setError("");}}>Keep as new proposal</button>
          {latest && <button className="action" onClick={()=>load(latest,false)}>Discard draft and load latest</button>}
        </div>
      </div>}
      <fieldset disabled={pending==="savePlan"} className="tool-form swap-inputs">
      <p>Replace equipped items together on {snapshot.name}. The source snapshot stays unchanged.</p>
      {!slots.length && <p>No equipped slots in this selection. Save a snapshot with an active item set.</p>}
      {swaps.map((swap,i)=><div className="swap-row" key={i}>
        <label>Equipped slot {i+1}<select value={swap.slot} onChange={e=>{resetResult();patch({swaps:swaps.map((s,j)=>j!==i?s:{...s,slot:e.target.value})});}}>
          <option value="">Choose slot…</option>{slots.map(s=><option disabled={swaps.some((x,j)=>j!==i&&x.slot===s.slot)} key={s.slot} value={s.slot}>{s.slot} · {itemFacts(s.raw).name}</option>)}
        </select></label>
        <label>Candidate {i+1}<select value={swap.itemId} onChange={e=>{resetResult();patch({swaps:swaps.map((s,j)=>j!==i?s:{...s,itemId:e.target.value,owned:false})});}}>
          <option value="">Choose saved item…</option>{workspace.items.map(c=><option disabled={swaps.some((x,j)=>j!==i&&x.itemId===c.id)} key={c.id} value={c.id}>{c.name} · {c.id.slice(0,5)}</option>)}
        </select></label>
        <button className="action" aria-label={"Remove swap "+(i+1)} disabled={swaps.length===1} onClick={()=>{resetResult();patch({swaps:swaps.filter((_,j)=>j!==i)});}}><Trash2 size={15}/></button>
        {swap.itemId && <label className="owned"><input type="checkbox" checked={!!swap.owned} onChange={e=>{
          resetResult();patch({swaps:swaps.map((s,j)=>j!==i?s:{...s,owned:e.target.checked})});
        }}/> Already have candidate {i+1} · exclude from shopping cost</label>}
      </div>)}
      <div className="tool-row">
        <button className="action" disabled={swaps.length>=slots.length} onClick={()=>{resetResult();patch({swaps:[...swaps,{slot:"",itemId:""}]});}}><Plus size={15}/> Add swap</button>
        <button className="action" disabled={constraints.length>=32} onClick={()=>{resetResult();patch({constraints:[...constraints,{stat:stats[0],minimum:0,required:true}]});}}>Add constraint</button>
      </div>
      {constraints.length>0 && <p>Enter a current uncapped value in the same units as the item lines. Projections include only known additive contributions.</p>}
      {constraints.map((c,i)=>{
        const update=(changes:Partial<typeof c>)=>{resetResult();patch({constraints:constraints.map((v,j)=>i===j?{...v,...changes}:v)});};
        return <div className="tool-grid" key={i}>
          <label>Stat<select value={c.stat} onChange={e=>update({stat:e.target.value})}>{stats.map(s=><option key={s}>{s}</option>)}</select></label>
          <label>Current value<input type="number" placeholder="Unknown" value={c.current??""} onChange={e=>update({current:e.target.value===""?undefined:Number(e.target.value)})}/></label>
          <label>Minimum<input type="number" value={c.minimum} onChange={e=>update({minimum:Number(e.target.value)})}/></label>
          <label>Priority<select value={String(c.required)} onChange={e=>update({required:e.target.value==="true"})}><option value="true">Required</option><option value="false">Preferred</option></select></label>
          <button className="action" onClick={()=>{resetResult();patch({constraints:constraints.filter((_,j)=>i!==j)});}}>Remove constraint</button>
        </div>;
      })}
      <div className="tool-grid">
        <label>Budget<input type="number" min={0} step="any" placeholder="Optional" value={amount} onChange={e=>{resetResult();patch({amount:e.target.value});}}/></label>
        <label>Budget currency<input value={unit} onChange={e=>{resetResult();patch({unit:e.target.value});}}/></label>
      </div>
      </fieldset>
      <div className="tool-row">
        <button className="action primary" disabled={!ready} onClick={()=>act("compare")}>Compare items</button>
        {result && <button className="action" disabled={!ready} onClick={()=>act("simulate")}>Calculate with PoB2</button>}
        {pending==="simulate" && <button className="action" onClick={()=>controller.current?.abort()}>Cancel</button>}
        {pending && <span role="status">{pending==="simulate"?"Calculating both contexts…":"Working…"}</span>}
      </div>
      {error && <p className="tool-error" role="alert">{error}</p>}
      {result && <>
        <h3>Direct item changes</h3>
        {result.changes.map(c=><div className="fact-row" key={c.slot}><strong>{c.slot}</strong><ItemDetail raw={c.before.raw}/><span>→</span><ItemDetail raw={c.after.raw}/></div>)}
        {result.changes.map(c=><p key={c.slot}>
          {c.slot} · Requires level {c.after.requiredLevel??"unknown"} · Character level {build.level??"unknown"}
          {c.after.requiredLevel!=null && build.level!=null && c.after.requiredLevel>build.level && <strong className="tool-error"> · Level unmet</strong>}
          {!c.recognized && " · Unrecognized equipment base. Supply a complete English item before saving a plan."}
        </p>)}
        <div className="table-scroll" role="region" aria-label="Direct contributions" tabIndex={0}><table className="numeric"><thead><tr><th>Item stat</th><th>Removed</th><th>Added</th><th aria-label="Change">Δ</th></tr></thead>
          <tbody>{result.deltas.map(d=><tr key={d.stat}><th>{d.stat}</th><td>{d.removed}</td><td>{d.added}</td><td className={direction(d.delta)}>{d.delta>0?"+":""}{d.delta}</td></tr>)}</tbody>
        </table></div>
        {result.incomplete && <p>Partial comparison. Inspect missing or unparsed modifiers before relying on totals.</p>}
        {result.checks.map((c,i)=><p className={"check "+c.status} key={i}>{c.required?"Required":"Preferred"} · {c.stat} ≥ {c.minimum} · {c.projected??"?"} · {statusText[c.status as keyof typeof statusText]}</p>)}
        <p>Shopping cost · {result.total?result.total.amount+" "+result.total.unit:result.changes.every(c=>c.owned)?"Nothing to buy":"Unknown or mixed units"} {result.withinBudget===null?"":result.withinBudget?"· Within budget":"· Over budget"}</p>
        <p>{result.limitations}</p>
        {engine && <EngineResult data={engine}/>}
        <fieldset className="tool-form swap-inputs" disabled={pending==="savePlan"}>
        <h3>{editing?"Review plan":"Create a plan"}</h3>
        <div className="tool-grid">
          <label>Plan title<input maxLength={100} value={title} onChange={e=>patch({title:e.target.value})}/></label>
          <label>Plan status<select value={status} onChange={e=>patch({status:e.target.value as Plan["status"]})}>
            <option value="proposed">Proposed</option><option value="accepted">Accepted</option><option value="done">Completed manually</option>
          </select></label>
        </div>
        <label>Why this upgrade?<textarea rows={2} maxLength={2000} value={reason} onChange={e=>patch({reason:e.target.value})}/></label>
        <label>Dependencies · one per line<textarea rows={2} value={deps} onChange={e=>patch({deps:e.target.value})}/></label>
        <div className="tool-row"><button className="action primary" disabled={!ready||!workspace.canWrite||!title.trim()||conflict||result.changes.some(c=>!c.recognized)} onClick={()=>act("savePlan")}><Check size={16}/> {editing?"Update plan":"Save plan"}</button><span>Nothing is purchased or equipped.</span></div>
        </fieldset>
      </>}
    </section>
    <section className="tool-form">
      <h2>Upgrade plans</h2>
      {!workspace.plans.length && <p>Compare your swaps to save the first plan.</p>}
      {workspace.plans.map(p=><article className="tool-form proposal" key={p.id}>
        <div className="tool-row"><h3>{p.title}</h3><span>{p.status} · {workspace.snapshots.find(s=>s.id===p.snapshotId)?.name} {snapshot.id!==p.snapshotId?"· Different snapshot, review before use":""}</span></div>
        <p>{p.reason}</p>
        {p.impact?.version!==2 && <p>Historical plan · Compare again to update the saved impact.</p>}
        {p.impact?.version===2 && <details><summary>Saved impact · {p.impact.total ? p.impact.total.amount+" "+p.impact.total.unit:"Cost unknown"}</summary>
          <p>{p.impact.deltas.map(d=>d.stat+" "+(d.delta>0?"+":"")+d.delta).join(" · ")}</p>
          {p.impact.checks.map((check,i)=><p key={i}>{check.stat} ≥ {check.minimum} · {check.status}</p>)}
          <p>{p.impact.incomplete?"Partial results. ":""}{p.impact.limitations}</p>
        </details>}
        <h4>Preparation list</h4>
        {p.swaps.map(change=>{
          const item=workspace.items.find(i=>i.id===change.itemId);
          if(!item) return null;
          const base=itemFacts(item.raw).base;
          return <div className="fact-row" key={change.slot}><strong>{change.slot}</strong>
            <ItemDetail raw={item.raw} label={item.name}/>
            <span>{change.owned?"Owned":item.price?item.price.amount+" "+item.price.unit:"Check availability"}</span>
            {base && <CopyButton value={base} label="Copy base"/>}
          </div>;
        })}
        {p.dependencies?.map((d,i)=><p key={i}>{d}</p>)}
        <div className="tool-row">
          {p.snapshotId===snapshot.id && <button className="action" disabled={!!pending} onClick={()=>load(p,false)}>Review &amp; edit</button>}
          <button className="action" disabled={!!pending} onClick={()=>load(p,true)}>Duplicate scenario</button>
        </div>
        <Exports key={workspace.revision} snapshotId={p.snapshotId} planId={p.id}/>
      </article>)}
    </section>
  </>;
}
