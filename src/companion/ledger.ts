import { z } from "zod";

export const coin=z.enum(["div","ex","chaos","mirror"]);
export const leagueName=z.string().trim().min(1).max(60).regex(/^[\p{L}\p{N} '-]+$/u);
const amount=z.number().min(0).max(1e7);
export const recordInput=z.strictObject({
  league:leagueName,currency:coin,
  kind:z.enum(["balance","in","out","transferIn","transferOut","farm","goal"]),
  quantity:amount,unitPrice:amount.optional(),expense:amount.optional(),
  farm:leagueName.optional(),minutes:z.number().positive().max(1440).optional(),interrupted:z.boolean().optional(),
});
export const ledgerEntry=recordInput.extend({id:z.uuid(),at:z.iso.datetime()});
export type Entry=z.infer<typeof ledgerEntry>;
export type Account={entries:Entry[];shared:boolean};

export function summarize(entries:Entry[],league:string,currency:string){
  const rows=entries.filter(e=>e.league===league&&e.currency===currency);
  let balance=0,goal=0,transfers=0,unpriced=0;
  const groups=new Map<string,{farm:string;first:string;last:string;sessions:number;minutes:number;net:number;missing:number;interrupted:number}>();
  for(const e of rows){
    if(e.kind==="goal"){goal=e.quantity;continue;}
    if(e.kind==="balance"){balance=e.quantity;unpriced=0;continue;}
    if(e.kind==="transferIn"||e.kind==="transferOut"){
      const moved=e.quantity*(e.kind==="transferIn"?1:-1);
      transfers+=moved;balance+=moved;continue;
    }
    if(e.kind!=="farm"){balance+=e.quantity*(e.kind==="out"?-1:1);continue;}
    if(!e.farm||!e.minutes)continue;
    const g=groups.get(e.farm)??{farm:e.farm,first:e.at,last:e.at,sessions:0,minutes:0,net:0,missing:0,interrupted:0};
    groups.set(e.farm,g);
    g.last=e.at;
    if(e.interrupted)g.interrupted++;
    const missing=e.quantity>0&&e.unitPrice===undefined;
    const net=e.quantity*(e.unitPrice??0)-(e.expense??0);
    balance+=net;
    if(missing){g.missing++;unpriced++;}
    if(e.interrupted||missing)continue;
    g.sessions++;g.minutes+=e.minutes;g.net+=net;
  }
  const remaining=Math.max(0,goal-balance);
  const farms=Array.from(groups.values(),g=>{
    const hourly=g.minutes?g.net*60/g.minutes:null;
    return {...g,hourly,hoursToGoal:goal&&hourly&&hourly>0&&!unpriced?remaining/hourly:null};
  }).sort((a,b)=>(b.hourly??-Infinity)-(a.hourly??-Infinity));
  return {league,currency,balance,goal,remaining,transfers,unpriced,farms};
}
