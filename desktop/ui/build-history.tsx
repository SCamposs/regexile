import { useEffect, useRef, useState } from "react";
import { Button } from "@base-ui/react/button";
import { Bookmark, Check } from "lucide-react";
import { request, type BuildAnalysis, type Character, type BuildComparison } from "./protocol";
import type { HistoryData } from "../../src/companion/history";
import { ChoiceSelect } from "./controls";
import { timeLabel } from "./fields";
import { slotLabel } from "./equipped-gear";
import "./history.css";

const message=(error:unknown)=>error instanceof Error?error.message:"Não foi possível concluir.";
export function SaveUpgrade({analysis,slot,raw}:{analysis:BuildAnalysis;slot:string;raw:string}) {
  const [saved,setSaved]=useState("");
  const [error,setError]=useState("");
  const [pending,setPending]=useState(false);
  const key=JSON.stringify([analysis.profileId,analysis.skillKey,slot,raw]);
  async function save(){
    setPending(true); setError("");
    try {
      const {profileId,effectiveRevision,skillKey,skill}=analysis;
      await request("history.save",{profileId,effectiveRevision,skillKey,skill,slot,raw});
      setSaved(key);
    }catch(e){setError(message(e));}finally{setPending(false);}
  }
  return <><Button type="button" className="action" disabled={pending||key===saved||!analysis.skillKey} onClick={save}>
    {key===saved?<Check size={15}/>:<Bookmark size={15}/>}{key===saved?"Salvo no histórico":"Salvar para depois"}
  </Button>{error&&<span role="alert">{error}</span>}</>;
}

type Compare=Pick<BuildComparison,"before"|"after">&{partial?:boolean};
const labels:Record<string,string>={AverageHit:"Acerto médio",TotalDPS:"DPS",Life:"Vida",EnergyShield:"Escudo de energia",TotalEHP:"Vida efetiva",FireResist:"Fogo",ColdResist:"Gelo",LightningResist:"Raio",ChaosResist:"Caos",Spirit:"Espírito"};
const number=new Intl.NumberFormat("pt-BR",{maximumFractionDigits:1});
function Changes({value}:{value:Compare}){
  const rows=Object.keys(labels).filter(k=>Number.isFinite(value.before[k])&&Number.isFinite(value.after[k])&&value.before[k]!==value.after[k]);
  return <div className="timeline-results" role="status">{rows.length?rows.map(k=>{
    const delta=value.after[k]-value.before[k];
    return <div key={k}><span>{labels[k]}</span><div>{number.format(value.before[k])} → {number.format(value.after[k])}</div>
      <strong className={delta>0?"gain":"loss"}>{delta>0?"+":""}{number.format(delta)}{k.endsWith("Resist")?" p.p.":""}</strong></div>;
  }):<span>Sem mudanças nas métricas comparáveis.</span>}{value.partial&&<small>Estimativa parcial · há modificadores não calculados.</small>}</div>;
}

type Props={analysis:BuildAnalysis|null;active:Character;disabled:boolean};
export function BuildHistory(props:Props){
  return <Timeline key={[props.active.id,props.active.effectiveRevision,props.analysis?.skillKey].join("/")} {...props}/>;
}
function Timeline({analysis,active,disabled}:Props){
  const [data,setData]=useState<HistoryData>();
  const [reload,setReload]=useState(0);
  const [error,setError]=useState("");
  const [pending,setPending]=useState("");
  const [result,setResult]=useState<{id:string;value:Compare}>();
  const [confirm,setConfirm]=useState("");
  const mounted=useRef(false);
  const {id:profileId,effectiveRevision}=active;
  const scope={profileId,effectiveRevision};
  useEffect(()=>{
    mounted.current=true;
    let ignore=false;
    request<HistoryData>("build.history",{profileId,effectiveRevision}).then(r=>{if(!ignore)setData(r);})
      .catch(e=>{if(!ignore)setError(message(e));});
    return ()=>{ignore=true;mounted.current=false;};
  },[profileId,effectiveRevision,reload]);
  const busy=disabled||!!pending;
  async function execute(id:string,action:string,extra:object={}){
    setPending(id);setError("");setResult(undefined);setConfirm("");
    try{
      const params={...scope,...extra};
      if(action==="build.compare"){
        const value=await request<BuildComparison&{unmodelledSlots?:string[]}>(action,params);
        setResult({id,value:{...value,partial:!!value.unmodelledSlots?.length}});
      }else if(action==="build.history"){
        const {comparison}=await request<{comparison:Compare}>(action,params);
        setResult({id,value:comparison});
      }else {
        await request(action,params);
        if(mounted.current)setReload(n=>n+1);
      }
    }catch(e){setError(message(e));}finally{setPending("");}
  }
  function remove(id:string,action:string,label:string,extra:object={}){
    return confirm===id?<><Button className="action" onClick={()=>setConfirm("")}>Cancelar</Button>
      <Button className="action" disabled={busy} onClick={()=>execute(id,action,extra)}>Confirmar exclusão</Button></>:
      <Button className="action" disabled={busy} onClick={()=>setConfirm(id)}>{label}</Button>;
  }
  return <section className="build-timeline">
    {error&&<div role="alert">{error}</div>}
    {!data&&!error&&<span role="status">Lendo histórico…</span>}
    {data&&<>
      <header><h3>Evolução de {active.label}</h3>
        <ChoiceSelect label="Revisões anteriores" disabled={busy} value={String(data.retention)}
          items={[0,1,3,5,10].map(n=>({label:n?"Guardar até "+n:"Não guardar",value:String(n)}))}
          onChange={n=>{if(Number(n)<data.entries.length)setConfirm("limit"+n);else void execute("limit","history.retention",{count:Number(n)});}}/>
        {data.entries.length>0&&remove("clear","history.clear","Limpar revisões")}</header>
      {confirm.startsWith("limit")&&<div className="timeline-row">Apagar as revisões além do novo limite?
        <Button className="action" onClick={()=>setConfirm("")}>Cancelar</Button>
        <Button className="action" onClick={()=>execute("limit","history.retention",{count:Number(confirm.slice(5))})}>Aplicar limite</Button></div>}
      {data.milestones.length>0&&<div className="timeline-goals">{data.milestones.map(m=><span key={m.stage}>
        Referência · nível {m.stage} · <b>{m.total-m.missing}/{m.total}</b> nós em comum</span>)}</div>}
      {!data.entries.length&&<p>{data.retention?"A próxima importação guardará a revisão atual para comparação.":"Histórico desativado. A build atual continua disponível."}</p>}
      {data.entries.map(e=><article key={e.id}>
        <div className="timeline-row"><div><b>{timeLabel(e.at)} · nível {e.level??"?"}</b>
          <p>Equipamento {e.gear.length} · Árvore {e.tree} · Habilidades {e.skills}</p>
          {e.gear.length>0&&<small>{e.gear.map(g=>g.split(" · ").pop()).join(" · ")}</small>}</div>
          {e.differentConfig?<span>Configuração diferente</span>:<Button className="action" disabled={busy||!analysis?.skillKey}
            onClick={()=>execute(e.id,"build.history",{id:e.id,skillKey:analysis?.skillKey})}>{pending===e.id?"Calculando…":"Comparar com atual"}</Button>}</div>
        {result?.id===e.id&&<Changes value={result.value}/>}</article>)}
      <h3>Itens salvos</h3>
      {!data.upgrades.length&&<p>Salve um item após comparar para recalcular a troca em outra revisão.</p>}
      {data.upgrades.map(u=><article key={u.id}><div className="timeline-row">
        <div><b>{u.label} · {slotLabel(u.slot)}</b><p>{u.skill} · build de {timeLabel(u.importedAt)}</p></div>
        <Button className="action" disabled={busy} onClick={()=>execute(u.id,"build.compare",{raw:u.raw,slot:u.slot,skillKey:u.skillKey})}>
          {pending===u.id?"Calculando…":"Recalcular troca"}</Button>{remove(u.id,"history.remove","Remover",{id:u.id})}</div>
        {result?.id===u.id&&<Changes value={result.value}/>}</article>)}
    </>}
  </section>;
}
