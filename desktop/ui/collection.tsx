import { useEffect, useRef, useState, type RefObject } from "react";
import {Budget} from "./economy";
import { Button } from "@base-ui/react/button";
import { Check, Plus, Star, Trash2 } from "lucide-react";
import type { CollectedItem } from "../../src/companion/character-state";
import { itemFacts } from "../../src/domain/items";
import { Disclosure } from "../../src/components/disclosure";
import { ChoiceSelect, CopyButton, Input } from "./controls";
import { ItemArt } from "./item-art";
import { slotLabel } from "./equipped-gear";
import { request, type BuildAnalysis, type BuildComparison } from "./protocol";

const metrics={TotalDPS:"DPS",AverageHit:"Acerto médio",Life:"Vida",EnergyShield:"Escudo de energia",
  TotalEHP:"Vida efetiva",Spirit:"Espírito",FireResist:"Fogo",ColdResist:"Gelo",LightningResist:"Raio",ChaosResist:"Caos"};
const choices=Object.entries(metrics).map(([value,label])=>({value,label}));
const signed=new Intl.NumberFormat("pt-BR",{maximumFractionDigits:2,signDisplay:"exceptZero"});
type Estimate={data?:BuildComparison;error?:string};
const reason=(e:unknown)=>e instanceof Error?e.message:"Não foi possível concluir.";
type Props={analysis:BuildAnalysis;slot?:string;raw:string;disabled:boolean;active:boolean;
  collect:RefObject<HTMLButtonElement|null>;clear(saved:string):void;show(item:CollectedItem,data?:BuildComparison):void};

export function Collection({analysis,slot,raw,disabled,active,collect,clear,show}:Props){
  const {profileId,effectiveRevision,skillKey,importedAt}=analysis;
  const [items,setItems]=useState<CollectedItem[]>([]);
  const [ids,setIds]=useState<string[]>([]);
  const [metric,setMetric]=useState(analysis.metrics?.TotalDPS?"TotalDPS":"Life");
  const [estimates,setEstimates]=useState<Record<string,Estimate>>({});
  const [error,setError]=useState("");
  const [pending,setPending]=useState("");
  const [editing,setEditing]=useState("");
  const [newPrice,setNewPrice]=useState("");
  const [confirm,setConfirm]=useState("");
  const [note,setNote]=useState({raw:"",price:"",trade:""});
  const {price,trade}=note.raw===raw?note:{price:"",trade:""};
  const run=useRef(0);
  const refresh=useRef(0);
  const scope={profileId,effectiveRevision};
  const busy=disabled||!!pending;
  useEffect(()=>{
    if(!active)return;
    let live=true;
    const version=++refresh.current;
    void request<{items:CollectedItem[]}>("collection.list",{profileId,effectiveRevision})
      .then(r=>{if(live&&version===refresh.current)setItems(r.items??[]);},e=>{if(live)setError(reason(e));});
    return ()=>{live=false;};
  },[active,profileId,effectiveRevision]);
  useEffect(()=>()=>{run.current++;},[]);
  async function change(action:string,input:object){
    setError("");setPending(action);
    try{
      await request("collection."+action,{...scope,...input});
      refresh.current++;
      const list=await request<{items:CollectedItem[]}>("collection.list",scope);
      setItems(list.items);
      if(action==="price")setEditing("");
      if(action==="add"){
        setNote({raw:"",price:"",trade:""});clear(raw);
        setIds(old=>old.length<4?[...old,list.items[0].id]:old);
        setEstimates({});
      }else if(action==="remove"){
        setIds(old=>old.filter(id=>id!==confirm));setConfirm("");setEstimates({});
      }
    }catch(e){setError(reason(e));}finally{setPending("");}
  }
  function add(){
    if(!slot||!raw.trim()||busy)return;
    if(price.trim()&&!/^\d{1,7}(?:[.,]\d{1,3})? (?:div|ex|chaos|mirror)$/.test(price.trim()))
      return setError("Use valor e moeda, como 2 div, 50 ex, 4 chaos ou 1 mirror.");
    if(trade.trim()&&!/^https:\/\/(?:www\.)?pathofexile\.com\/trade2\/search\/poe2\/[a-zA-Z0-9_%+-]+\/[a-zA-Z0-9_-]+$/.test(trade.trim()))
      return setError("Cole o link da busca oficial de troca do PoE2.");
    void change("add",{raw:raw.trim(),slot,price:price.trim()||undefined,trade:trade.trim()||undefined});
  }
  async function compare(){
    const token=++run.current;
    const results:Record<string,Estimate>={};
    setError("");setEstimates({});setConfirm("");
    for(const [i,id] of ids.entries()){
      const item=items.find(it=>it.id===id);
      if(!item)continue;
      setPending("Calculando "+(i+1)+" de "+ids.length+"…");
      try{
        const data=await request<BuildComparison>("build.compare",{...scope,importedAt,skillKey:skillKey??undefined,slot:item.slot,raw:item.raw});
        results[id]={data};
      }catch(e){results[id]={error:reason(e)};}
      if(token!==run.current)return;
    }
    setEstimates(results);setPending("");
  }
  const delta=(i:CollectedItem)=>estimates[i.id]?.data?.delta[metric];
  const score=(i:CollectedItem)=>delta(i)??-Infinity;
  const sorted=items.slice().sort((a,b)=>score(b)-score(a)||Number(!!estimates[b.id])-Number(!!estimates[a.id])||Number(b.favorite)-Number(a.favorite));
  const ranked=Object.keys(estimates).length>0;
  const available=items.some(item=>delta(item)!==undefined);
  const exists=items.some(i=>i.slot===slot&&i.raw===raw.trim().replace(/\r\n/g,"\n"));
  return <section className="gear-collection" aria-label="Coleção">
    <div className="equipment-buttons">
      <h3>Coleção <small>{items.length}/24</small></h3>
      {raw.trim()&&slot&&<Button className="action" ref={collect} title="Ctrl + Enter no campo do item" disabled={busy||exists} onClick={add}>
        {exists?<Check size={15}/>:<Plus size={15}/>}{exists?"Na coleção":"Adicionar à coleção"}
      </Button>}
    </div>
    {raw.trim()&&!exists&&<Disclosure label="Preço e link de troca">
      <div className="collection-fields">
        <Input value={price} aria-label="Preço" placeholder="2 div" maxLength={20} onChange={e=>setNote({raw,trade,price:e.target.value})}/>
        <Input value={trade} aria-label="Link da troca" placeholder="Link da busca no PoE2" maxLength={256} onChange={e=>setNote({raw,price,trade:e.target.value})}/>
      </div>
    </Disclosure>}
    {!items.length&&!raw.trim()&&<small>Cole um item acima para guardar e comparar opções.</small>}
    {(items.length>0||raw.trim())&&<small>Com o MCP ativo, a IA pode consultar estes itens e preços. Os links ficam aqui.</small>}
    {error&&<p role="alert" className="build-error">{error}</p>}
    {items.length>0&&<>
      <div className="equipment-buttons">
        <ChoiceSelect label="Ordenar por ganho" items={choices} value={metric} onChange={setMetric}/>
        <Button className="action" disabled={busy||ids.length<2||!analysis.engineAvailable} onClick={compare}>
          {pending.startsWith("Calculando")?pending:"Comparar selecionados ("+ids.length+"/4)"}
        </Button>
      </div>
      <small role="status">{ranked?(available?"Maior ganho primeiro":"Sem resultado para esta métrica. Tente outra."):"Selecione de 2 a 4 itens"} · Cada troca parte da build atual · {analysis.skill}</small>
      <Budget analysis={analysis} ids={ids} items={items} metric={metric} disabled={busy||!analysis.engineAvailable}/>
      <div className="collection-list" role="group" aria-label="Itens guardados">
      {sorted.map(item=>{
        const {id,label,favorite}=item;
        const checked=ids.includes(id);
        const estimate=estimates[id],value=delta(item);
        return <div key={id} className="collection-row">
          <Button className="action" aria-label={"Selecionar "+label} aria-pressed={checked}
            disabled={busy||(!checked&&ids.length>=4)} onClick={()=>{
              setEstimates({});setIds(checked?ids.filter(entry=>entry!==id):[...ids,id]);
            }}>{checked?<Check size={15}/>:<Plus size={15}/>}</Button>
          <Button className="collection-item" disabled={busy} onClick={()=>{show(item,estimate?.data);}}>
            <ItemArt slot={item.slot} base={itemFacts(item.raw).base}/>
            <span>{label}<small>{slotLabel(item.slot)}{item.slot.endsWith(" Swap")?" · II":item.slot.endsWith(" Set 3")?" · III":""}{item.price&&" · "+item.price}</small></span>
          </Button>
          {estimate&&<span className="collection-score" data-gain={value===undefined?undefined:value>0?"up":value<0?"down":undefined}>
            {value===undefined?"Sem estimativa":signed.format(value)+(metric.endsWith("Resist")?" p.p.":"")}
            {!!estimate.data?.unmodelledSlots?.length&&<small>Parcial</small>}
          </span>}
          {editing===id?<div className="collection-fields">
            <Input value={newPrice} maxLength={20} placeholder="2 div" aria-label="Novo preço" onChange={e=>setNewPrice(e.target.value)}/>
            <Button className="action" disabled={busy||!/^\d{1,7}(?:[.,]\d{1,3})? (?:div|ex|chaos|mirror)$/.test(newPrice.trim())}
              onClick={()=>void change("price",{id,price:newPrice.trim()})}>Confirmar preço</Button>
            <Button className="action" onClick={()=>setEditing("")}>Cancelar</Button>
          </div>:<Button className="action" disabled={busy} aria-label={"Editar preço de "+label}
            onClick={()=>{setEditing(id);setNewPrice(item.price??"");}}>Preço</Button>}
          {item.trade&&<CopyButton privateText value={item.trade} label="Link"/>}
          <Button className="action" disabled={busy} aria-label={"Favoritar "+label} aria-pressed={favorite}
            onClick={()=>change("favorite",{id,favorite:!favorite})}><Star size={15} fill={favorite?"currentColor":"none"}/></Button>
          {confirm===id?<><Button className="action" disabled={busy} onClick={()=>change("remove",{id})}>Remover</Button>
            <Button className="action" onClick={()=>setConfirm("")}>Cancelar</Button></>:
            <Button className="action" disabled={busy} aria-label={"Remover "+label} onClick={()=>setConfirm(id)}><Trash2 size={15}/></Button>}
          {estimate?.error&&<small className="build-error">{estimate.error}</small>}
        </div>;
      })}
      </div>
    </>}
  </section>;
}
