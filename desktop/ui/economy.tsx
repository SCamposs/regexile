import {useEffect,useState} from "react";
import {Button} from "@base-ui/react/button";
import {Switch} from "@base-ui/react/switch";
import {Disclosure} from "../../src/components/disclosure";
import {summarize,type Account,type Entry} from "../../src/companion/ledger";
import type {Quote} from "../../src/domain/economy/quote";
import type {PlanResult} from "../../src/companion/budget";
import type {CollectedItem} from "../../src/companion/character-state";
import {ChoiceSelect,Input} from "./controls";
import {request,type BuildAnalysis} from "./protocol";
import "./economy.css";

const coins=["div","ex","chaos","mirror"].map(value=>({value,label:value}));
const kinds={balance:"Saldo inicial ou ajuste",in:"Entrada",out:"Saída",transferIn:"Transferência recebida",transferOut:"Transferência enviada",farm:"Sessão de farm",goal:"Meta de compra"};
const options=Object.entries(kinds).map(([value,label])=>({value,label}));
const format=new Intl.NumberFormat("pt-BR",{maximumFractionDigits:4});
const num=(n?:number|null)=>n==null?"—":format.format(n);
const date=(s:string)=>new Date(s).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});
const parse=(s:string)=>/^\d+(?:[.,]\d+)?$/.test(s.trim())?Number(s.replace(",",".")):NaN;
const reason=(e:unknown)=>e instanceof Error?e.message:"Confira os dados.";
function Toggle({label,value,set,disabled}:{label:string;value:boolean;set:(v:boolean)=>void;disabled?:boolean}){
  return <label className="gear-switch"><Switch.Root disabled={disabled} className="mcp-switch" checked={value} onCheckedChange={set}>
    <Switch.Thumb className="mcp-switch-thumb"/></Switch.Root>{label}</label>;
}
function Field({label,value,set,text=false,hint}:{label:string;value:string;set:(v:string)=>void;text?:boolean;hint?:string}){
  return <label>{label}<Input aria-label={label} placeholder={hint} inputMode={text?"text":"decimal"} maxLength={text?60:12}
    value={value} onChange={e=>set(e.target.value)}/></label>;
}
function Rates({league,currency}:{league:string;currency:string}){
  const [from,setFrom]=useState(currency==="div"?"ex":"div");
  const [data,setData]=useState<Quote[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function load(){
    setBusy(true);setError("");setData([]);
    try{setData((await request<{history:Quote[]}>("market.quote",{league,from,to:currency,count:3})).history);}
    catch(e){setError(reason(e));}finally{setBusy(false);}
  }
  return <section className="money-block"><h3>Câmbio · últimas 3 horas completas</h3>
    <div className="toolbar"><ChoiceSelect label="Moeda de origem" value={from} disabled={busy}
      items={coins.filter(i=>i.value!==currency&&i.value!=="mirror")} onChange={v=>{setData([]);setFrom(v);}}/>
      <Button className="action" disabled={busy||!league.trim()||currency==="mirror"} onClick={load}>{busy?"Consultando…":"Consultar em "+currency}</Button>
    </div>
    <small>Currency Exchange · estimativa pelo volume negociado. Sem cotação de mirror.</small>
    {error&&<p role="alert">{error}</p>}
    {data.map(q=><div key={q.asOf} className="money-line"><small>{date(q.asOf)}{q.stale?" · Histórico":""}</small>
      {q.rate?<><b>1 {from} ≈ {num(q.rate)} {currency}</b><small>Volume {num(q.volumeFrom)} {from} / {num(q.volumeTo)} {currency}</small></>:<small>Indisponível · {q.reason}</small>}</div>)}
  </section>;
}

export function Economy({profileId,effectiveRevision}:{profileId:string;effectiveRevision:string}){
  const [account,setAccount]=useState<Account>();
  const [league,setLeague]=useState("Standard");
  const [currency,setCurrency]=useState("div");
  const [kind,setKind]=useState<Entry["kind"]>("balance");
  const [amount,setAmount]=useState("");
  const [farm,setFarm]=useState("");
  const [minutes,setMinutes]=useState("");
  const [price,setPrice]=useState("");
  const [expense,setExpense]=useState("");
  const [paused,setPaused]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [remove,setRemove]=useState("");
  const scope={profileId,effectiveRevision};
  useEffect(()=>{
    let live=true;
    void request<Account>("ledger.list",{profileId,effectiveRevision}).then(a=>{if(live)setAccount(a);},e=>{if(live)setError(reason(e));});
    return ()=>{live=false;};
  },[profileId,effectiveRevision]);
  const entries=account?.entries??[];
  const rows=entries.filter(e=>e.league===league.trim()&&e.currency===currency).reverse();
  const summary=summarize(entries,league.trim(),currency);
  async function change(action:string,input:object){
    setBusy(true);setError("");
    try{
      await request("ledger."+action,{...scope,...input});
      setAccount(await request<Account>("ledger.list",scope));
      if(action==="add"){setAmount("");setPrice("");setExpense("");setMinutes("");setPaused(false);}
      setRemove("");
    }catch(e){setError(reason(e));}finally{setBusy(false);}
  }
  const session=kind==="farm";
  function save(){
    const quantity=parse(amount);
    if(!league.trim()||!Number.isFinite(quantity)||session&&(!farm.trim()||!(parse(minutes)>0)||price&&!Number.isFinite(parse(price))||expense&&!Number.isFinite(parse(expense))))
      return setError("Confira a liga, os valores e a duração.");
    void change("add",{entry:{league:league.trim(),currency,quantity,kind,...session?{farm,minutes:parse(minutes),
      interrupted:paused,unitPrice:price?parse(price):undefined,expense:expense?parse(expense):0}:{}}});
  }
  return <div className="money">
    <div className="money-fields">
      <Field label="Liga" value={league} set={setLeague} text/>
      <ChoiceSelect label="Moeda" value={currency} items={coins} onChange={setCurrency}/>
      {entries.length>0&&<ChoiceSelect label="Saldos registrados" placeholder="Saldos registrados" value={null}
        items={[...new Set(entries.map(e=>e.league+" · "+e.currency))].map(value=>({value,label:value}))}
        onChange={v=>{const [l,c]=v.split(" · ");setLeague(l);setCurrency(c);}}/>}
    </div>
    <div className="money-summary">
      <div>Patrimônio estimado<strong>{account?num(summary.balance):"—"} {currency}</strong></div>
      <div>Meta de compra<strong>{summary.goal?num(summary.goal)+" "+currency:"—"}</strong></div>
      <div>Faltam<strong>{summary.goal?num(summary.remaining)+" "+currency:"—"}</strong></div>
    </div>
    {!!summary.unpriced&&<p role="status">{summary.unpriced} sessão(ões) sem preço. Saldo parcial.</p>}
    {error&&<p role="alert" className="build-error">{error}</p>}
    <div className="money-columns"><div>
      <section className="money-block"><h3>Novo lançamento</h3>
        <div className="money-fields">
          <ChoiceSelect label="Lançamento" value={kind} items={options} onChange={v=>setKind(v as Entry["kind"])}/>
          <Field label={session?"Quantidade de loot":"Valor em "+currency} value={amount} set={setAmount}/>
          {session&&<>
            <Field label="Farm" value={farm} set={setFarm} text/>
            <Field label="Minutos ativos" value={minutes} set={setMinutes}/>
            <Field label={"Preço unitário em "+currency} value={price} set={setPrice} hint="Sem preço"/>
            <Field label={"Despesas em "+currency} value={expense} set={setExpense} hint="0"/>
          </>}
        </div>
        {session&&<><Toggle label="Sessão interrompida" value={paused} set={setPaused}/>
          <small>Para loot variado, use quantidade 1 e o valor total. O resultado entra no saldo uma vez.</small></>}
        {kind==="balance"&&<small>Substitui o saldo desta liga e moeda. Mantém o histórico.</small>}
        <Button className="action primary" disabled={!account||busy} onClick={save}>Registrar</Button>
      </section>
      <Rates key={league+":"+currency} league={league} currency={currency}/>
    </div><div>
      <section className="money-block"><h3>Rendimento por farm</h3>
        <small>Sessões interrompidas e sem preço ficam fora da média. Transferências só afetam o saldo.</small>
        {summary.farms.map(g=><div className="money-line" key={g.farm}>
          <b>{g.farm}</b><strong>{num(g.hourly)} {currency}/h</strong>
          <small>{g.sessions} {g.sessions===1?"completa":"completas"} · {num(g.minutes)} min · {num(g.net)} {currency} líquidos · {g.missing} sem preço · {g.interrupted} interrompidas</small>
          <small>{date(g.first)} – {date(g.last)}{g.hoursToGoal!==null?" · ≈ "+num(g.hoursToGoal)+" h até a meta":""}</small>
        </div>)}
      </section>
      <section className="money-block"><h3>Histórico · {rows.length}</h3>
        <Toggle label="Permitir resumos de todas as ligas deste perfil via MCP" value={!!account?.shared} disabled={!account||busy}
          set={enabled=>void change("share",{enabled})}/>
        <div className="money-log">{rows.map(e=><div key={e.id} className="money-line">
          <span>{e.farm??kinds[e.kind]} · {num(e.quantity)}{e.farm?" × "+num(e.unitPrice)+" − "+num(e.expense):""}</span>
          <small>{date(e.at)}{e.interrupted?" · Interrompida":""}</small>
          {remove===e.id?<><Button className="action" disabled={busy} onClick={()=>change("remove",{id:e.id})}>Confirmar remoção</Button>
            <Button className="action" onClick={()=>setRemove("")}>Cancelar</Button></>:<Button className="action" onClick={()=>setRemove(e.id)}>Remover</Button>}
        </div>)}</div>
      </section>
    </div></div>
  </div>;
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
        <Field label="Liga de câmbio" value={league} set={setLeague} text/>
        <Field label="Orçamento" value={budget} set={setBudget}/>
        <ChoiceSelect label="Moeda do orçamento" items={coins} value={currency} onChange={setCurrency}/>
        <ChoiceSelect label="Objetivo" items={goals} value={objective} onChange={setObjective}/>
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
