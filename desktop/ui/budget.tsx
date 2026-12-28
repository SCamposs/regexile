import {useEffect,useState} from "react";
import {Button} from "@base-ui/react/button";
import {Disclosure} from "../../src/components/disclosure";
import type {PlanResult} from "../../src/companion/budget";
import type {CollectedItem} from "../../src/companion/character-state";
import {ChoiceSelect,Input} from "./controls";
import {request,type BuildAnalysis} from "./protocol";
import "./budget.css";

const coins=[
  {value:"div",label:"Divine Orb (div)"},{value:"ex",label:"Exalted Orb (ex)"},
  {value:"chaos",label:"Chaos Orb"},{value:"mirror",label:"Mirror of Kalandra"},
];
type PickerProps={label:string;value:string;items:{value:string;label:string}[];onChange:(value:string)=>void;disabled?:boolean};
function Picker(props:PickerProps){
  return <div className="money-picker"><span>{props.label}</span><ChoiceSelect {...props}/></div>;
}

let marketList:{until:number;promise:Promise<string[]>}|undefined;
function listedLeagues(){
  if(!marketList||Date.now()>=marketList.until){
    const promise=request<{leagues:string[]}>("market.leagues").then(r=>r.leagues).catch(()=>[]);
    marketList={until:Date.now()+60_000,promise};
  }
  return marketList.promise;
}
function LeaguePicker({value,onChange,label="Liga"}:{
  value:string;onChange:(v:string)=>void;label?:string;
}){
  const [leagues,setLeagues]=useState<string[]>();
  const [custom,setCustom]=useState(false);
  useEffect(()=>{
    let live=true;
    void listedLeagues().then(list=>{if(live)setLeagues(list);});
    return ()=>{live=false;};
  },[]);
  const names=new Set([...leagues??[],"Standard","Hardcore"]);
  if(!custom&&value)names.add(value);
  return <>
    <div className="money-league">
      <Picker label={label} value={custom?"_other":value}
        items={[...Array.from(names,name=>({value:name,label:name})),{value:"_other",label:"Outra liga…"}]}
        onChange={v=>{setCustom(v==="_other");onChange(v==="_other"?"":v);}}/>
      {leagues?.length===0&&<small role="status">Lista online indisponível. Use Outra liga para digitar o nome.</small>}
    </div>
    {custom&&<Field label="Nome da liga" value={value} set={onChange} text hint="Como aparece no jogo"/>}
  </>;
}
const format=new Intl.NumberFormat("pt-BR",{maximumFractionDigits:4});
const num=(n?:number|null)=>n==null?"—":format.format(n);
const date=(s:string)=>new Date(s).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});
const parse=(s:string)=>/^\d+(?:[.,]\d+)?$/.test(s.trim())?Number(s.replace(",",".")):NaN;
const reason=(e:unknown)=>e instanceof Error?e.message:"Confira os dados.";
function Field({label,value,set,text=false,hint}:{label:string;value:string;set:(v:string)=>void;text?:boolean;hint?:string}){
  return <label>{label}<Input aria-label={label} placeholder={hint} inputMode={text?"text":"decimal"} maxLength={text?60:12}
    value={value} onChange={e=>set(e.target.value)}/></label>;
}
const metricNames:Record<string,string>={Life:"Vida",EnergyShield:"Escudo",AverageHit:"Acerto médio",TotalDPS:"DPS",Spirit:"Espírito",TotalEHP:"Vida efetiva",SpiritUnreserved:"Espírito livre",FireResist:"Fogo",ColdResist:"Gelo",LightningResist:"Raio",ChaosResist:"Caos",Str:"Força",Int:"Inteligência",Dex:"Destreza"};
const goals=[{value:"maps",label:"Mapas · acerto médio"},{value:"boss",label:"Chefes · DPS"},{value:"custom",label:"Métrica selecionada"}];
export function Budget({analysis,ids,items,metric,disabled}:{analysis:BuildAnalysis;ids:string[];items:CollectedItem[];metric:string;disabled:boolean}){
  const [league,setLeague]=useState("Standard");
  const [currency,setCurrency]=useState("div");
  const [budget,setBudget]=useState("");
  const [objective,setObjective]=useState("custom");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [result,setResult]=useState<{key:string;data:PlanResult}>();
  const key=JSON.stringify([ids,items.map(i=>i.at),league,currency,budget,objective,metric,analysis.effectiveRevision,analysis.skillKey]);
  const data=result?.key===key?result.data:undefined;
  const name=(id:string)=>items.find(i=>i.id===id)?.label??"—";
  async function run(){
    setBusy(true);setError("");setResult(undefined);
    try{
      const {profileId,effectiveRevision,skillKey}=analysis;
      const data=await request<PlanResult>("budget.plan",{profileId,effectiveRevision,skillKey:skillKey??undefined,
        plan:{league,currency,ids,budget:parse(budget),objective,metric}});
      setResult({key,data});
    }catch(e){setError(reason(e));}finally{setBusy(false);}
  }
  return <Disclosure label="Planejar compras">
    <div className="money-block">
      <div className="money-fields">
        <LeaguePicker label="Liga de câmbio" value={league} onChange={setLeague}/>
        <Field label="Orçamento" value={budget} set={setBudget}/>
        <Picker label="Moeda do orçamento" items={coins} value={currency} onChange={setCurrency}/>
        <Picker label="Objetivo" items={goals} value={objective} onChange={setObjective}/>
      </div>
      <small>Até 4 itens com preço. Usa o cenário atual do PoB2, preserva resistências até 75% e confere atributos e Espírito. Confirme os preços na liga escolhida. Após 24 h, atualize em Preço.</small>
      <Button className="action primary" disabled={busy||disabled||!ids.length||!(parse(budget)>0)||!league.trim()} onClick={run}>
        {busy?"Simulando combinações…":"Calcular plano"}</Button>
      {error&&<p role="alert">{error}</p>}
      {data&&<div role="status">
        {data.recommended&&<strong>{data.recommended.map(name).join(" → ")}</strong>}
        <p>{data.reason}</p>
        {data.prices?.map(p=><small key={p.id} className="money-line">{p.label} · {p.price??"Sem preço"} · {date(p.at)}
          {"reason" in p&&p.reason}{"quote" in p&&p.quote&&(" · "+date(p.quote.asOf)+" · Volume "+num(p.quote.volumeFrom)+" "+p.quote.from)}
        </small>)}
        {data.ranked.map(r=><div className="money-line" key={r.ids.join()}>
          <b>{r.ids.map(name).join(" + ")}</b><strong>{num(r.cost)} {currency}</strong>
          <small>{metricNames[data.metric]??data.metric} Δ {num(r.gain)} · {num(r.costPerGain)} {currency} por ponto ganho
            {r.partialSlots.length?" · Parcial":""}{!r.sequence?" · Sem etapa intermediária viável":""}</small>
          <small>Δ Vida {num(r.changes.Life)} · DPS {num(r.changes.TotalDPS)} · Escudo {num(r.changes.EnergyShield)}</small>
        </div>)}
        {data.excluded.map(e=><div className="money-line" key={e.ids.join()}>{e.ids.map(name).join(" + ")} · {e.reason} {e.failed?.map(k=>metricNames[k]??k).join(", ")}</div>)}
      </div>}
    </div>
  </Disclosure>;
}
