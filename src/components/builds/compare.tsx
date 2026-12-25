import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { useEffect, useRef, useState } from "react";
import { CheckboxField, NumericField, SelectField, Textarea } from "../form-controls";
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
  const [amount,setAmount]=useState<number|null>(null);
  const [unit,setUnit]=useState("Exalted Orb");
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const facts=itemFacts(raw);
  const [limit,setLimit]=useState(20);
  async function submit(){
    setError(""); setSaving(true);
    try {
      await run("saveItem",{revision:workspace.revision,raw,price:amount===null?undefined:{amount,unit}});
      setRaw("");setAmount(null);
    } catch(e){setError(errorText(e));}
    finally {setSaving(false);}
  }
  return <section className="tool-form">
    <h2>Candidate items</h2>
    <label>Copied item text<Textarea disabled={saving} rows={5} spellCheck={false} value={raw} maxLength={8192} onChange={e=>setRaw(e.target.value)} placeholder="Paste one English item, including its Rarity line…"/></label>
    {raw.trim() && <div className="tool-row"><ItemDetail raw={raw}/><span>{facts.itemLevel!=null && "Item level "+facts.itemLevel+" · "}{facts.unknown.length} unparsed lines</span></div>}
    <div className="tool-grid">
      <NumericField label="Price paid or quoted" disabled={saving} min={0} step="any" value={amount} onChange={setAmount} placeholder="Unknown"/>
      <label>Currency<Input disabled={saving} value={unit} onChange={e=>setUnit(e.target.value)} maxLength={100}/></label>
    </div>
    <div className="tool-row"><Button className="action primary" disabled={saving||!workspace.canWrite||!raw.trim()||(amount??0)<0} onClick={submit}>Save item</Button>
      {error && <span className="tool-error" role="alert">{error}</span>}</div>
    {!!workspace.items.length && <details><summary>Saved items ({workspace.items.length})</summary>
      {workspace.items.slice(0,limit).map(c=><div className="fact-row" key={c.id}><ItemDetail raw={c.raw} label={c.name}/><span>{c.price?c.price.amount+" "+c.price.unit:"No price"}</span></div>)}
      {workspace.items.length>limit && <Button className="action" onClick={()=>setLimit(n=>n+20)}>More items</Button>}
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
          <Button className="action" onClick={()=>{patch({editing:undefined,status:"proposed"});setError("");}}>Keep as new proposal</Button>
          {latest && <Button className="action" onClick={()=>load(latest,false)}>Discard draft and load latest</Button>}
        </div>
      </div>}
      <fieldset disabled={pending==="savePlan"} className="tool-form swap-inputs">
      <p>Replace equipped items together on {snapshot.name}. The source snapshot stays unchanged.</p>
      {!slots.length && <p>No equipped slots in this selection. Save a snapshot with an active item set.</p>}
      {swaps.map((swap,i)=><div className="swap-row" key={i}>
        <SelectField label={`Equipped slot ${i+1}`} value={swap.slot}
          onChange={slot=>{resetResult();patch({swaps:swaps.map((s,j)=>j!==i?s:{...s,slot})});}}
          options={[{ value: "", label: "Choose slot…" }, ...slots.map(s=>({
            value: s.slot, label: `${s.slot} · ${itemFacts(s.raw).name}`, disabled: swaps.some((x,j)=>j!==i&&x.slot===s.slot),
          }))]} />
        <SelectField label={`Candidate ${i+1}`} value={swap.itemId}
          onChange={itemId=>{resetResult();patch({swaps:swaps.map((s,j)=>j!==i?s:{...s,itemId,owned:false})});}}
          options={[{ value: "", label: "Choose saved item…" }, ...workspace.items.map(c=>({
            value: c.id, label: `${c.name} · ${c.id.slice(0,5)}`, disabled: swaps.some((x,j)=>j!==i&&x.itemId===c.id),
          }))]} />
        <Button className="action" aria-label={"Remove swap "+(i+1)} disabled={swaps.length===1} onClick={()=>{resetResult();patch({swaps:swaps.filter((_,j)=>j!==i)});}}><Trash2 size={15}/></Button>
        {swap.itemId && <CheckboxField className="owned" checked={!!swap.owned} onChange={owned=>{
          resetResult();patch({swaps:swaps.map((s,j)=>j!==i?s:{...s,owned})});
        }}>Already have candidate {i+1} · exclude from shopping cost</CheckboxField>}
      </div>)}
      <div className="tool-row">
        <Button className="action" disabled={swaps.length>=slots.length} onClick={()=>{resetResult();patch({swaps:[...swaps,{slot:"",itemId:""}]});}}><Plus size={15}/> Add swap</Button>
        <Button className="action" disabled={constraints.length>=32} onClick={()=>{resetResult();patch({constraints:[...constraints,{stat:stats[0],minimum:0,required:true}]});}}>Add constraint</Button>
      </div>
      {constraints.length>0 && <p>Enter a current uncapped value in the same units as the item lines. Projections include only known additive contributions.</p>}
      {constraints.map((c,i)=>{
        const update=(changes:Partial<typeof c>)=>{resetResult();patch({constraints:constraints.map((v,j)=>i===j?{...v,...changes}:v)});};
        return <div className="tool-grid" key={i}>
          <SelectField label="Stat" value={c.stat} onChange={stat=>update({stat})} options={stats.map(stat=>({ value: stat, label: stat }))} />
          <NumericField label="Current value" placeholder="Unknown" value={c.current??null} onChange={value=>update({current:value??undefined})}/>
          <NumericField label="Minimum" value={c.minimum} onChange={value=>update({minimum:value??0})}/>
          <SelectField label="Priority" value={String(c.required)} onChange={value=>update({required:value==="true"})}
            options={[{ value: "true", label: "Required" }, { value: "false", label: "Preferred" }]} />
          <Button className="action" onClick={()=>{resetResult();patch({constraints:constraints.filter((_,j)=>i!==j)});}}>Remove constraint</Button>
        </div>;
      })}
      <div className="tool-grid">
        <NumericField label="Budget" min={0} step="any" placeholder="Optional" value={amount===""?null:Number(amount)} onChange={value=>{resetResult();patch({amount:value===null?"":String(value)});}}/>
        <label>Budget currency<Input value={unit} onChange={e=>{resetResult();patch({unit:e.target.value});}}/></label>
      </div>
      </fieldset>
      <div className="tool-row">
        <Button className="action primary" disabled={!ready} onClick={()=>act("compare")}>Compare items</Button>
        {result && workspace.canCalculate && <Button className="action" disabled={!ready} onClick={()=>act("simulate")}>Calculate with PoB2</Button>}
        {pending==="simulate" && <Button className="action" onClick={()=>controller.current?.abort()}>Cancel</Button>}
        {pending && <span role="status">{pending==="simulate"?"Calculating both contexts…":"Working…"}</span>}
      </div>
      {error && <p className="tool-error" role="alert">{error}</p>}
      {result && <>
        <h3>Direct item changes</h3>
        {result.changes.map(c=><div className="fact-row" key={c.slot}><strong>{c.slot}</strong><ItemDetail raw={c.before.raw}/><span>→</span><ItemDetail raw={c.after.raw}/></div>)}
        {result.changes.map(({slot,after,recognized})=>{
          const level=after.requiredLevel;
          if((level==null || level===0) && recognized) return null;
          return <p key={slot}>{slot}
            {level!=null && level>0 && <> · Requires level {level}
              {build.level==null ? " · Character level unavailable" : " · Character level "+build.level}
              {build.level!=null && level>build.level && <strong className="tool-error"> · Level unmet</strong>}
            </>}
            {!recognized && " · Unrecognized equipment base. Supply a complete English item before saving a plan."}
          </p>;
        })}
        {result.changes.some(c=>c.after.requiredLevel==null) &&
          <p>Level requirement unverified for {result.changes.filter(c=>c.after.requiredLevel==null).map(c=>c.slot).join(", ")}.</p>}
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
          <label>Plan title<Input maxLength={100} value={title} onChange={e=>patch({title:e.target.value})}/></label>
          <SelectField label="Plan status" value={status} onChange={value=>patch({status:value as Plan["status"]})}
            options={[{ value: "proposed", label: "Proposed" }, { value: "accepted", label: "Accepted" }, { value: "done", label: "Completed manually" }]} />
        </div>
        <label>Why this upgrade?<Textarea rows={2} maxLength={2000} value={reason} onChange={e=>patch({reason:e.target.value})}/></label>
        <label>Dependencies · one per line<Textarea rows={2} value={deps} onChange={e=>patch({deps:e.target.value})}/></label>
        <div className="tool-row"><Button className="action primary" disabled={!ready||!workspace.canWrite||!title.trim()||conflict||result.changes.some(c=>!c.recognized)} onClick={()=>act("savePlan")}><Check size={16}/> {editing?"Update plan":"Save plan"}</Button><span>Nothing is purchased or equipped.</span></div>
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
          {p.snapshotId===snapshot.id && <Button className="action" disabled={!!pending} onClick={()=>load(p,false)}>Review &amp; edit</Button>}
          <Button className="action" disabled={!!pending} onClick={()=>load(p,true)}>Duplicate scenario</Button>
        </div>
        <Exports key={workspace.revision} snapshotId={p.snapshotId} planId={p.id}/>
      </article>)}
    </section>
  </>;
}
