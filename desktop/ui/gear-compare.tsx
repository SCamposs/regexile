import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@base-ui/react/button";
import { ClipboardPaste } from "lucide-react";
import { Disclosure } from "../../src/components/disclosure";
import type { EquipmentResponse } from "../../src/companion/inspection";
import { compatibleItem, itemFacts } from "../../src/domain/items";
import { ChoiceSelect, Textarea } from "./controls";
import { request, type BuildAnalysis, type BuildComparison } from "./protocol";
import { EquippedGear, slotLabel, ItemInspector, type Gear } from "./equipped-gear";
import { SaveUpgrade } from "./build-history";
import { recall, remember } from "./session";

const metrics: Record<string, string> = {
  LifeRegenRecovery: "Saldo de recuperação de vida/s",
  ReverieLifePerSecond: "Reverie · vida por segundo",
  TotalDPS: "DPS da habilidade", AverageHit: "Acerto médio",
  Life: "Vida", EnergyShield: "Escudo de energia", Spirit: "Espírito", TotalEHP: "Vida efetiva estimada",
  FireResist: "Resistência a fogo", ColdResist: "Resistência a frio",
  LightningResist: "Resistência a raio", ChaosResist: "Resistência a caos",
  Str: "Força", Dex: "Destreza", Int: "Inteligência",
};
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const signed = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2, signDisplay: "exceptZero" });

function readMetric(metric: string, value?: number, delta = false) {
  if (value === undefined) return "—";
  const unit = metric.endsWith("Resist") ? (delta ? " p.p." : "%") : "";
  return (delta ? signed : number).format(value) + unit;
}

function DeltaTable({ comparison, keys }: { comparison: BuildComparison; keys:string[] }) {
  return <table className="build-deltas">
    <thead><tr><th scope="col">Métrica</th><th scope="col">Antes</th><th scope="col">Depois</th><th scope="col">Variação</th></tr></thead>
    <tbody>{keys.map(metric => {
      const delta = comparison.delta[metric];
      return <tr key={metric}>
        <th scope="row">{metrics[metric] ?? metric}</th>
        <td>{readMetric(metric, comparison.before[metric])}</td><td>{readMetric(metric, comparison.after[metric])}</td>
        <td data-delta={delta === undefined || !delta ? undefined : delta > 0 ? "gain" : "loss"}>{readMetric(metric, delta, true)}</td>
      </tr>;
    })}</tbody>
  </table>;
}

function Result({ comparison, skill }: {comparison:BuildComparison;skill:string|null}) {
  const keys=Object.keys(metrics).filter(key=>key in comparison.before||key in comparison.after);
  const relevant=keys.filter(k=>comparison.delta[k]!==undefined&&comparison.delta[k]!==0);
  const remaining=keys.filter(k=>!relevant.includes(k));
  const missing=keys.some(k=>comparison.delta[k]===undefined);
  return <section className="equipment-result" aria-live="polite">
    <h3>Variação · {skill||"Cenário importado"}</h3>
    {relevant.length?<DeltaTable comparison={comparison} keys={relevant.slice(0,5)}/>:
      <p>{keys.length?"Nenhuma mudança nas métricas comparáveis.":"Sem métricas comparáveis."}</p>}
    {(remaining.length>0||relevant.length>5)&&<Disclosure label="Todas as métricas">
      <DeltaTable comparison={comparison} keys={[...relevant,...remaining]}/>
    </Disclosure>}
    {missing&&<p>— Valor não comparável</p>}
    {comparison.limitations&&<p className="build-footnote">{comparison.limitations}</p>}
  </section>;
}

function suggestSlot(raw:string) {
  if(!raw.trim())return;
  const facts=itemFacts(raw);
  const valid=["Weapon 1","Weapon 2","Helmet","Body Armour","Boots","Gloves","Ring 1","Ring 2","Belt","Amulet","Flask 1","Flask 2","Charm 1","Charm 2"]
    .filter(slot=>{try{return compatibleItem(facts,slot);}catch{return false;}});
  return valid.length===1?valid[0]:undefined;
}

type GearProps={
  analysis:BuildAnalysis;disabled:boolean;slotRequest?:{slot:string;visit:number};
};

export function GearCompare(props:GearProps) {
  return <EquipmentView key={props.slotRequest?.visit} {...props}/>;
}

function EquipmentView({analysis,disabled,slotRequest}:GearProps) {
  const {profileId,importedAt,effectiveRevision}=analysis;
  const [selection,setSelection]=useState<string|undefined>(()=>
    slotRequest?.slot??recall(profileId,"slot",(value):value is string=>typeof value==="string"));
  const [preview,setPreview]=useState<string>();
  const [source,setSource]=useState<EquipmentResponse>();
  const [unavailable,setUnavailable]=useState(false);
  const [raw,setRaw]=useState("");
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [comparison,setComparison]=useState<BuildComparison>();
  const serial=useRef(0);
  const slots=analysis.gear.map(item=>({value:item.slot,label:slotLabel(item.slot)}));
  const gear:Gear[]=analysis.gear.map(g=>({...g,item:source?.items.find(i=>i.slot===g.slot)}));
  for(const item of source?.items??[]) {
    if(!gear.some(g=>g.slot===item.slot)) gear.push({slot:item.slot,description:item.name??"",corrected:item.corrected,item});
  }
  const selected=gear.find(g=>g.slot===selection)??gear[0];
  const shown=gear.find(g=>g.slot===preview)??selected;
  const slot=selected?.slot;
  const comparable=slots.some(s=>s.value===slot);
  const candidate=raw.trim()&&/^Rarity: /im.test(raw)?raw.trim():undefined;
  useEffect(()=>{
    if(!preview)return;
    const close=(event:KeyboardEvent)=>{if(event.key==="Escape")setPreview(undefined);};
    document.addEventListener("keydown",close);
    return ()=>document.removeEventListener("keydown",close);
  },[preview]);

  useEffect(()=>{
    let live=true;
    void request<EquipmentResponse>("build.equipment",{profileId,importedAt,effectiveRevision}).then(data=>{
      if(live) setSource(data);
    },()=>{if(live)setUnavailable(true);});
    return ()=>{live=false;};
  },[profileId,importedAt,effectiveRevision]);

  useEffect(()=>{
    if(selection)remember(profileId,"slot",selection);
  },[selection,profileId]);

  function resetResult(){
    serial.current++;
    setComparison(undefined);
    setError("");
    setLoading(false);
    setPreview(undefined);
  }
  function select(value:string){
    if(value!==slot) resetResult();
    setSelection(value);
  }
  function updateRaw(value:string) {
    setRaw(value);
    resetResult();
    const suggested=suggestSlot(value);
    if(!suggested)return;
    const target=slots.find(s=>s.value===suggested||s.value.startsWith(suggested+" "));
    if(target)select(target.value);
  }

  const locked=disabled||loading||!analysis.engineAvailable;
  async function submit(event:FormEvent) {
    event.preventDefault();
    if(locked||!slot||!comparable||!raw.trim())return;
    const attempt=++serial.current;
    setLoading(true);
    setError("");
    setComparison(undefined);
    try {
      const result=await request<BuildComparison>("build.compare",{
        profileId,importedAt,effectiveRevision,slot,raw:raw.trim(),skillKey:analysis.skillKey??undefined,
      });
      if(serial.current===attempt)setComparison(result);
    } catch(error) {
      if(serial.current===attempt)setError(error instanceof Error ? error.message : "Não foi possível simular a troca.");
    } finally { if(serial.current===attempt)setLoading(false); }
  }
  return <div className="equipment-workbench">
    <div className="equipment-columns">
      <EquippedGear gear={gear} emptySlots={source?.emptySlots??[]} weaponSet={analysis.weaponSet}
        selected={slot} onSlot={select} onPreview={setPreview}/>
      <div className="equipment-pane">
        <section className="equipment-actions" aria-labelledby="compare-gear">
          <form onSubmit={event=>void submit(event)}>
            <div className="section-heading">
              <h2 id="compare-gear">Comparar equipamento</h2>
              <ChoiceSelect label="Slot da troca" disabled={disabled||!slots.length}
                value={comparable?slot??null:null} items={slots} onChange={select} placeholder="Escolha um slot"/>
            </div>
            {comparable&&<>
              <label><span className="sr-only">Item proposto</span>
                <Textarea rows={2} value={raw} onChange={event=>updateRaw(event.target.value)}
                  placeholder="Cole aqui o texto de um item identificado em inglês" maxLength={8192} required/>
              </label>
              <div className="equipment-buttons">
                <Button type="submit" className="action primary" disabled={locked||!raw.trim()}><ClipboardPaste size={15} aria-hidden/>
                  {loading?"Calculando troca…":"Comparar com o equipado"}
                </Button>
                {comparison&&slot&&<SaveUpgrade analysis={analysis} slot={slot} raw={raw.trim()}/>}
                {raw&&<Button type="button" className="action" onClick={()=>updateRaw("")}>Limpar</Button>}
              </div>
            </>}
          </form>
          {!comparable&&<p>Escolha uma peça equipada para simular uma troca.</p>}
          {!analysis.engineAvailable&&<p className="build-footnote">O motor local do PoB2 está indisponível.</p>}
          {error&&<p className="build-error" role="alert">{error}</p>}
          {unavailable&&<p role="status">Detalhes indisponíveis. Exibindo o resumo importado.</p>}
        </section>
        {comparison&&shown===selected&&<Result comparison={comparison} skill={analysis.skill}/>}
        {shown&&<div className="equipment-pair">
          <ItemInspector gear={shown} key={shown.slot} caption={shown===selected?"Atual":"Prévia"}
            partial={analysis.unmodelledSlots?.includes(shown.slot)}/>
          {candidate&&slot&&comparable&&shown===selected&&<ItemInspector gear={{slot,description:candidate}} caption="Proposta"/>}
        </div>}
      </div>
    </div>
  </div>;
}
