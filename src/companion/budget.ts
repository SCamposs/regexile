import {z} from "zod";
import {getQuote} from "../domain/economy/exchange";
import type {Quote} from "../domain/economy/quote";
import {coin,leagueName} from "./ledger";
import {CharacterError,readBuildSnapshot,readCollection,type CollectedItem} from "./character-state";
import {selectSkill} from "./build-analysis";
import {evaluateScenario,metric} from "./scenarios";
import {itemFacts} from "../domain/items";

export const marketFields={league:leagueName,from:coin,to:coin};
export const costFields={league:leagueName,currency:coin,ids:z.array(z.uuid()).min(1).max(4)};
const limits=z.strictObject({FireResist:z.number(),ColdResist:z.number(),LightningResist:z.number(),ChaosResist:z.number(),
  SpiritUnreserved:z.number().nonnegative(),Str:z.number().nonnegative(),Dex:z.number().nonnegative(),Int:z.number().nonnegative()}).partial();
export const planFields={...costFields,budget:z.number().positive().max(1e9),objective:z.enum(["maps","boss","custom"]),
  metric:metric.optional(),minimum:limits.optional()};
export const planSchema=z.strictObject(planFields);
type Plan=z.infer<typeof planSchema>;
type Scope={profileId:string;effectiveRevision:string};
export async function quotes(league:string,from:string,to:string,count:number,hour?:number){
  const start=hour??Math.floor(Date.now()/3600000)*3600-3600;
  const history:Quote[]=[];
  for(let i=0;i<count;i++){
    if(i)await new Promise(resolve=>setTimeout(resolve,2050));
    const q=await getQuote({league,from,to,hour:start-3600*i});
    history.push(q);
    if(q.reason?.includes("paused")||q.reason?.includes("429"))break;
  }
  return history;
}

export async function costs(items:CollectedItem[],league:string,currency:string,lookup=getQuote){
  const hour=Math.floor(Date.now()/3600000)*3600-3600;
  return Promise.all(items.map(async item=>{
    const {id,slot,label,price,at}=item;
    const base={id,slot,label,price,at};
    if(!price)return {...base,cost:null,reason:"Preço ausente."};
    if(Math.abs(Date.now()-Date.parse(at))>86400000)return {...base,cost:null,reason:"Reconfirme o preço após 24 h."};
    const [amount,from]=price.split(" ");
    const value=Number(amount.replace(",","."));
    if(from===currency)return {...base,cost:value};
    const quote=await lookup({from,to:currency,league,hour});
    if(quote.stale||!quote.rate||quote.status!=="available"||quote.league!==league)
      return {...base,quote,cost:null,reason:"Câmbio ausente ou desatualizado."};
    return {...base,quote,cost:value*quote.rate};
  }));
}

export async function selectedItems(s:Scope,ids:string[]){
  const collection=await readCollection(s.profileId,s.effectiveRevision);
  if(new Set(ids).size!==ids.length)throw new CharacterError("Escolha itens distintos.");
  return ids.map(id=>{
    const item=collection.find(i=>i.id===id);
    if(!item)throw new CharacterError("Reabra a coleção e selecione os itens.");
    return item;
  });
}
type Result=Awaited<ReturnType<typeof evaluateScenario>>;
export async function optimize(items:CollectedItem[],input:Plan,measure:(items:CollectedItem[])=>Promise<Result>,
  signal:AbortSignal,level:number|null,transition=false,lookup=getQuote){
  const prices=transition?items.map(({id,label,slot,at,price})=>({id,label,slot,at,price,cost:0})):await costs(items,input.league,input.currency,lookup);
  const key=input.objective==="maps"?"AverageHit":input.objective==="boss"?"TotalDPS":input.metric;
  if(!key)throw new CharacterError("Escolha a métrica do plano.");
  const feasible=new Map<number,string[]>();
  feasible.set(0,[]);
  const options=[],excluded=[];
  let incomplete=false;
  for(let mask=1;mask<1<<items.length;mask++){
    const group=items.filter((_,i)=>mask&(1<<i));
    const ids=group.map(i=>i.id);
    if(new Set(group.map(i=>i.slot)).size!==group.length){excluded.push({ids,reason:"Mesmo espaço."});continue;}
    const amounts=prices.filter((_,i)=>mask&(1<<i)).map(p=>p.cost);
    if(amounts.includes(null)){excluded.push({ids,reason:"Sem custo confirmado."});continue;}
    const cost=amounts.reduce<number>((sum,n)=>sum+(n??0),0);
    if(cost>input.budget+1e-10){excluded.push({ids,reason:"Acima do orçamento."});continue;}
    if(group.some(i=>(itemFacts(i.raw).requiredLevel??0)>(level??0))){excluded.push({ids,reason:"Nível insuficiente."});continue;}
    if(signal.aborted){incomplete=true;break;}
    try{
      const r=await measure(group);
      if(signal.aborted){incomplete=true;break;}
      const min:Record<string,number>={SpiritUnreserved:0,...input.minimum};
      for(const attr of ["Str","Int","Dex"])min[attr]=Math.max(min[attr]??0,r.after["Req"+attr]??0);
      for(const res of ["FireResist","ColdResist","LightningResist","ChaosResist"])
        min[res]??=Math.min(75,r.before[res]??0);
      const failed=Object.keys(min).filter(k=>!Number.isFinite(r.after[k])||r.after[k]<min[k]);
      if(failed.length){excluded.push({ids,reason:"Requisitos ou mínimos não atendidos",failed});continue;}
      let sequence:string[]|undefined;
      for(const [i,item] of items.entries()){
        const prev=feasible.get(mask^(1<<i));
        if((mask&(1<<i))&&prev){sequence=[...prev,item.id];break;}
      }
      if(sequence)feasible.set(mask,sequence);
      const gain=r.delta[key];
      if(!Number.isFinite(gain)&&!transition){excluded.push({ids,reason:"Métrica indisponível."});continue;}
      options.push({ids,sequence,cost:transition?null:cost,gain:gain??null,costPerGain:!transition&&gain>0?cost/gain:null,
        before:r.before,after:r.after,changes:r.delta,partialSlots:r.partialSlots,skill:r.skill});
    }catch(e){
      if(signal.aborted){incomplete=true;break;}
      excluded.push({ids,reason:e instanceof CharacterError?e.message:"Cálculo indisponível."});
    }
  }
  const ranked=options.sort((a,b)=>transition?b.ids.length-a.ids.length:(b.gain??0)-(a.gain??0)||(a.cost??0)-(b.cost??0));
  const best=ranked.find(o=>o.sequence&&(transition||(o.gain??0)>0));
  return {metric:key,prices:transition?undefined:prices,ranked,excluded,incomplete,recommended:incomplete?null:best?.sequence??null,
    reason:incomplete?"Cálculo parcial. Reduza a seleção.":!best?"Nenhuma sequência elegível.":transition?
    "Maior sequência viável entre as peças selecionadas.":"Maior ganho com etapas viáveis. Desempate pelo menor custo.",
    assumptions:"Configuração atual do PoB2. Preços informados, câmbio por volume horário. Confira modificadores parciais."};
}
export type PlanResult=Awaited<ReturnType<typeof optimize>>;
export async function plan(s:Scope,input:Plan,skillKey:string|undefined,signal:AbortSignal,transition=false){
  const snapshot=await readBuildSnapshot(s.profileId,undefined,s.effectiveRevision);
  if(snapshot.extendedCharms.length)throw new CharacterError("Espaços extras de amuleto não simuláveis.");
  const selection=selectSkill(snapshot.input,skillKey);
  const items=await selectedItems(s,input.ids);
  const result=await optimize(items,input,group=>evaluateScenario(selection,signal,group.map(({slot,raw})=>({slot,raw}))),
    signal,selection.build.level,transition);
  const fresh=await selectedItems(s,input.ids);
  if(!transition&&fresh.some((p,i)=>p.at!==items[i].at))throw new CharacterError("O preço mudou. Calcule novamente.");
  return result;
}
