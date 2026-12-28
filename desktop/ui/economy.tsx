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
function LeaguePicker({value,onChange,saved=[],label="Liga"}:{
  value:string;onChange:(v:string)=>void;saved?:string[];label?:string;
}){
  const [leagues,setLeagues]=useState<string[]>();
  const [custom,setCustom]=useState(false);
  useEffect(()=>{
    let live=true;
    void listedLeagues().then(list=>{if(live)setLeagues(list);});
    return ()=>{live=false;};
  },[]);
  const names=new Set([...saved,...leagues??[],"Standard","Hardcore"]);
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
const guidance={
  balance:"Informe quanto você tem agora. Este valor substitui o saldo anterior e preserva o histórico.",
  in:"Soma ao saldo. Use para vendas ou ganhos ainda não registrados em sessões.",
  out:"Desconta do saldo. Não repita despesas já incluídas em um farm.",
  transferIn:"Soma ao saldo sem contar como rendimento de farm.",
  transferOut:"Desconta do saldo sem reduzir o rendimento de farm.",
  goal:"Informe o preço da compra desejada. A meta não altera seu saldo. Use zero para removê-la.",
  farm:"Use o mesmo nome para agrupar sessões. O saldo recebe o valor do loot menos os custos.",
};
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
  if(currency==="mirror")return <small>O câmbio não oferece cotações de Mirror of Kalandra.</small>;
  return <section className="money-block"><h3>Câmbio</h3>
    <div className="money-convert"><Picker label="Converter de" value={from} disabled={busy}
      items={coins.filter(i=>i.value!==currency&&i.value!=="mirror")} onChange={v=>{setData([]);setError("");setFrom(v);}}/>
      <Button className="action" disabled={busy||!league.trim()} onClick={load}>{busy?"Consultando…":"Consultar em "+currency}</Button>
    </div>
    <small>Volume negociado nas últimas 3 horas completas. A consulta não altera o saldo.</small>
    {error&&<p role="alert">{error}</p>}
    {data.map(q=><div key={q.asOf} className="money-line"><small>{date(q.asOf)}{q.stale?" · Histórico":""}</small>
      {q.rate?<><b>1 {from} ≈ {num(q.rate)} {currency}</b><small>Volume {num(q.volumeFrom)} {from} / {num(q.volumeTo)} {currency}</small></>:<small>Sem cotação disponível para este par e horário.</small>}</div>)}
  </section>;
}

export function Economy({profileId,effectiveRevision}:{profileId:string;effectiveRevision:string}){
  const [account,setAccount]=useState<Account>();
  const [league,setLeague]=useState("Standard");
  const [currency,setCurrency]=useState("div");
  const [kind,setKind]=useState<Entry["kind"]>("balance");
  const [amount,setAmount]=useState("");
  const [mode,setMode]=useState("total");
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
    void request<Account>("ledger.list",{profileId,effectiveRevision}).then(a=>{if(live){
      setAccount(a);
      const last=a.entries.at(-1);
      if(last){setLeague(last.league);setCurrency(last.currency);setKind("in");}
    }},e=>{if(live)setError(reason(e));});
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
      if(action==="add"){reset();if(kind==="balance")setKind("in");}
      setRemove("");
    }catch(e){setError(reason(e));}finally{setBusy(false);}
  }
  const session=kind==="farm";
  const total=session&&mode==="total";
  const quantity=total?1:parse(amount);
  const unitPrice=session&&price.trim()?parse(price):undefined;
  const cost=session&&expense.trim()?parse(expense):0;
  const valid=(n:number)=>Number.isFinite(n)&&n>=0&&n<=1e7;
  const named=(s:string)=>/^[\p{L}\p{N} '-]{1,60}$/u.test(s.trim());
  const missing=session&&quantity>0&&unitPrice===undefined;
  const net=quantity*(unitPrice??0)-cost;
  const delta=session?net:["out","transferOut"].includes(kind)?-quantity:quantity;
  const projected=kind==="balance"?quantity:summary.balance+delta;
  const unit=" "+currency;
  const label=kind==="balance"?"Saldo atual":kind==="goal"?"Preço da compra":"Valor";
  const actions={balance:"Definir saldo",in:"Registrar entrada",out:"Registrar saída",transferIn:"Registrar transferência",
    transferOut:"Registrar transferência",goal:quantity===0?"Remover meta":"Definir meta",farm:"Registrar sessão"};
  function reset(){
    setAmount("");setExpense("");setPrice("");setMinutes("");setPaused(false);setError("");setRemove("");
  }
  function save(){
    if(!named(league))return setError("Confira o nome da liga. Use letras, números, espaços, apóstrofo ou hífen.");
    if(!valid(quantity))return setError("Informe "+(session?"a quantidade":"o valor")+" entre 0 e 10 milhões.");
    if(session){
      if(!named(farm))return setError("Informe o nome do farm usando letras, números, espaços, apóstrofo ou hífen.");
      if(!(parse(minutes)>0&&parse(minutes)<=1440))return setError("Informe a duração em minutos, acima de zero e até 1.440.");
      if(unitPrice!==undefined&&!valid(unitPrice)||!valid(cost))return setError("Use valores de 0 a 10 milhões para o loot e as despesas.");
    }
    void change("add",{entry:{league:league.trim(),currency,quantity,kind,...session?{farm,minutes:parse(minutes),
      interrupted:paused,unitPrice,expense:cost}:{}}});
  }
  if(!account)return error?<p role="alert" className="build-error">{error}</p>:<p role="status">Carregando saldos…</p>;
  return <div className="money">
    <div className="money-heading">
      <div><h3>Saldo e metas</h3><p>Registre seus ganhos e gastos por liga e moeda. O saldo não é sincronizado com o jogo.</p></div>
      <div className="money-fields">
        <LeaguePicker value={league} saved={entries.map(e=>e.league)} onChange={v=>{reset();setLeague(v);}}/>
        <Picker label="Moeda" value={currency} items={coins} onChange={v=>{reset();setCurrency(v);}}/>
      </div>
    </div>
    <div className="money-summary">
      <div>Saldo registrado<strong>{rows.length?num(summary.balance)+unit:"—"}</strong></div>
      <div>Meta de compra<strong>{summary.goal?num(summary.goal)+unit:"—"}</strong></div>
      <div>{summary.goal&&!summary.remaining?"Meta atingida":"Faltam"}<strong>{summary.goal?num(summary.remaining)+unit:"—"}</strong></div>
    </div>
    {!!summary.unpriced&&<p role="status">Saldo parcial · {summary.unpriced} {summary.unpriced===1?"sessão sem preço":"sessões sem preço"}.</p>}
    <div className="money-columns"><div>
      <section className="money-block"><h3>Novo registro</h3>
        <Picker label="Lançamento" value={kind} items={options} onChange={v=>{reset();setKind(v as Entry["kind"]);}}/>
        <small>{guidance[kind]}</small>
        {session?<div className="money-fields money-session">
          <Field label="Nome do farm" value={farm} set={setFarm} text hint="Ex. Ritual"/>
          <Field label="Minutos ativos" value={minutes} set={setMinutes} hint="Ex. 30"/>
          <Picker label="Como avaliar o loot" value={mode} items={[{value:"total",label:"Valor total"},{value:"unit",label:"Quantidade × preço"}]}
            onChange={v=>{setMode(v);setAmount("");setPrice("");setError("");}}/>
          {!total&&<Field label="Quantidade de loot" value={amount} set={setAmount} hint="Ex. 3"/>}
          <Field label={(total?"Valor total do loot":"Preço unitário")+" em "+currency} value={price} set={setPrice} hint="Sem preço"/>
          <Field label={"Despesas em "+currency} value={expense} set={setExpense} hint="0"/>
        </div>:<Field label={label+" em "+currency} value={amount} set={setAmount} hint="Ex. 12,5"/>}
        {session&&<Toggle label="Sessão interrompida (fora da média)" value={paused} set={setPaused}/>}
        {valid(quantity)&&valid(cost)&&(unitPrice===undefined||valid(unitPrice))&&<small className="money-preview" role="status">
          {kind==="goal"?(quantity?"Faltam "+num(Math.max(0,quantity-summary.balance))+unit:"A meta será removida."):
          missing?"Sem preço, só as despesas entram no saldo.":<>
            {session&&<>Resultado líquido <b>{num(net)}{unit}</b> · </>}
            Saldo após registro <b>{num(projected)}{unit}</b></>}
        </small>}
        {error&&<p role="alert" className="build-error">{error}</p>}
        <Button className="action primary" disabled={busy||!league.trim()} onClick={save}>{actions[kind]}</Button>
      </section>
      <Rates key={league+":"+currency} league={league.trim()} currency={currency}/>
    </div><div>
      <section className="money-block"><h3>Rendimento por farm</h3>
        <small>{summary.farms.length?"Sessões interrompidas ou sem preço não entram na média.":"Escolha Sessão de farm e informe o valor do loot, os custos e a duração para ver o lucro por hora."}</small>
        {summary.farms.map(g=><div className="money-line" key={g.farm}>
          <b>{g.farm}</b><strong>{num(g.hourly)} {currency}/h</strong>
          <small>{g.sessions} {g.sessions===1?"completa":"completas"} · {num(g.minutes)} min · {num(g.net)} {currency} líquidos{g.missing>0&&` · ${g.missing} sem preço`}{g.interrupted>0&&` · ${g.interrupted} interrompidas`}</small>
          <small>{date(g.first)}{g.last!==g.first&&" – "+date(g.last)}{g.hoursToGoal!==null?" · ≈ "+num(g.hoursToGoal)+" h até a meta":""}</small>
        </div>)}
      </section>
      <section className="money-block"><h3>Histórico · {rows.length}</h3>
        {!rows.length&&<small>Ainda não há registros nesta liga e moeda.</small>}
        <Toggle label="Permitir resumos de todas as ligas deste perfil via MCP" value={!!account?.shared} disabled={!account||busy}
          set={enabled=>void change("share",{enabled})}/>
        <div className="money-log">{rows.map(e=><div key={e.id} className="money-line">
          <div className="money-detail"><span>{e.farm??kinds[e.kind]} · {e.farm?
            (e.unitPrice===undefined&&e.quantity?"Sem preço":num(e.quantity*(e.unitPrice??0)-(e.expense??0))+unit+" líquidos"):
            (["out","transferOut"].includes(e.kind)?"−":"")+num(e.quantity)+unit}</span>
          {e.farm&&<small>{num(e.minutes)} min · {e.quantity===1?"Loot ":num(e.quantity)+" × "}{num(e.unitPrice)}{unit} · Custos {num(e.expense)}{unit}</small>}
          <small>{date(e.at)}{e.interrupted?" · Interrompida":""}</small></div>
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
