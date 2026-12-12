import { z } from "zod";
import { compareItems, itemFacts, multipleItems } from "../domain/items";
import { equippedItems, exportPob, parsePob, POB_INPUT_BYTES, type PobBuild, type PobSwap } from "../domain/pob";
import { checkSecrets } from "../domain/pob/xml";
import { simulate } from "../server/worker";
import { prepareSheet } from "./sheet";
import { readSession } from "./session";

// Returned to the parent process, never persisted, logged, or sent to a provider.
const swap = z.strictObject({slot:z.string().min(1).max(80),raw:z.string().min(1).max(8192)});
const memory = z.strictObject({
  source:z.string().max(POB_INPUT_BYTES),
  importedAt:z.iso.datetime(),
  confirmed:z.array(swap).max(20),
  candidates:z.array(swap).max(20),
  hints:z.array(z.string().max(400)).max(2),
  hintsAt:z.iso.datetime().optional(),
});
type State = z.infer<typeof memory>;
const command = z.strictObject({
  action:z.enum(["import","add","remove","confirm","reset","calculate","session","clearSession"]),
  memory:z.string().optional(),
  text:z.string().optional(),
  slot:z.string().max(80).optional(),
  path:z.string().max(2048).optional(),
  recalculate:z.boolean().optional(),
});

export class InputError extends Error {}

function validItem(raw:string) {
  const text = raw.trim().replace(/\r\n/g,"\n");
  try { checkSecrets(text); } catch { throw new InputError("A cópia contém dados privados. Copie só o item."); }
  if (Buffer.byteLength(text)>8192 || multipleItems(text) || /[\p{Cc}\p{Cf}]/u.test(text.replace(/\n/g,"")) ||
    !/^(?:Item Class: [^\n]+\n)?Rarity: (?:Rare|Normal|Magic|Unique|Relic)\n\S/i.test(text) ||
    !/^Item Level: \d+$/im.test(text) || /^Unidentified$/im.test(text))
    throw new InputError("Copie um único equipamento identificado em inglês, com Rarity e Item Level, de até 8 KiB.");
  return text;
}

export function comparison(build:PobBuild, swaps:PobSwap[]) {
  const items = swaps.map(({raw}, i) => ({raw:validItem(raw),id:String(i),updatedAt:""}));
  const result = compareItems(equippedItems(build),items,{
    swaps:swaps.map(({slot},i)=>({slot,itemId:items[i].id})),
  });
  if (result.changes.some(c=>!c.recognized))
    throw new InputError("A base de um dos itens não foi reconhecida. Confira o texto em inglês.");
  return result;
}

function reference(state:State) {
  const original = parsePob(state.source);
  if (!state.confirmed.length) return original;
  comparison(original,state.confirmed);
  // Rebuild from the source on every edit. A confirmed swap must affect subsequent
  // simulations, not just the labels, and shared IDs in other sets must stay intact.
  return { ...parsePob(exportPob(original,state.confirmed)), source:original.source };
}

function merge(swaps:PobSwap[], next:PobSwap) {
  return [...swaps.filter(s=>s.slot!==next.slot),next];
}

function addItem(build:PobBuild, state:State, text:string, chosen?:string) {
  const raw=validItem(text);
  if (state.candidates.some(c=>c.raw===raw))
    throw new InputError("Essa cópia já está em avaliação. Descarte a anterior para repetir.");
  const gear=equippedItems(build);
  const choices=gear.filter(({slot})=>{
    try {
      comparison(build,merge(state.candidates,{slot,raw}));
      return true;
    } catch { return false; }
  });
  if (!choices.length) throw new InputError("Nenhuma peça equipada compatível. Confira a base, o conjunto de armas e os itens em avaliação.");
  if (!chosen && choices.length>1) return choices.map(c=>c.slot);
  const selected=chosen ? choices.find(c=>c.slot===chosen) : choices[0];
  if (!selected) throw new InputError("Escolha um dos espaços compatíveis com esta cópia.");
  if (selected.raw.trim().replace(/\r\n/g,"\n")===raw) throw new InputError("Essa peça já consta como equipada.");
  if (state.candidates.some(c=>c.slot===selected.slot))
    throw new InputError("Já há uma proposta nesse espaço. Descarte a anterior para substituir.");
  if (state.candidates.length>=20) throw new InputError("Compare no máximo 20 peças.");
  state.candidates.push({slot:selected.slot,raw});
  return [];
}

const title=(raw:string)=>{
  const {name,base}=itemFacts(raw);
  return (name===base?name:[name,base].filter(Boolean).join(" · ")).slice(0,144);
};
const signed=(n:number)=>n>0?"+"+n:String(n);

export async function operate(input:unknown) {
  const req=command.parse(input);
  const now=new Date().toISOString();
  if(req.action==="import" && Buffer.byteLength(req.text??"")>POB_INPUT_BYTES)
    throw new InputError("Use um arquivo ou código do PoB2 de até 1 MiB.");
  const state:State=req.action==="import"
    ? { source:req.text??"", importedAt:now, confirmed:[], candidates:[], hints:[] }
    : memory.parse(JSON.parse(req.memory??"null"));
  let build:PobBuild;
  try { build=reference(state); }
  catch { throw new InputError("Não foi possível abrir a build. Use XML ou código local do PoB2 de até 1 MiB, sem credenciais."); }
  let choices:string[]=[];
  switch(req.action) {
    case "add":
      choices=addItem(build,state,req.text??"",req.slot);
      break;
    case "remove":
      state.candidates=state.candidates.filter(c=>c.slot!==req.slot);
      break;
    case "confirm":
      if (!state.candidates.length) throw new InputError("Selecione uma peça primeiro.");
      state.confirmed=state.candidates.reduce(merge,state.confirmed);
      state.candidates=[];
      try { build=reference(memory.parse(state)); }
      catch { throw new InputError("Não foi possível atualizar a referência. Verifique a seleção no PoB2 e reimporte."); }
      break;
    case "reset":
      state.confirmed=[];
      state.candidates=[];
      build=reference(state);
      break;
    case "session":
      state.hints=await readSession(req.path??"");
      state.hintsAt=now;
      break;
    case "clearSession":
      state.hints=[];
      delete state.hintsAt;
      break;
  }
  const impact=comparison(build,state.candidates);
  const calculate=req.action==="calculate" || (req.recalculate && ["session","clearSession"].includes(req.action));
  const simulation=calculate?await simulate(build,state.candidates):undefined;
  const {markdown,truncated}=prepareSheet(build,{
    importedAt:state.importedAt,confirmed:state.confirmed,candidates:state.candidates,simulation,
  });
  const session=state.hints.length ? ["","## Eventos do registro local", "Leitura pontual em "+state.hintsAt+
    ". Podem pertencer a outro personagem. Confira o nível e reimporte se mudou.",...state.hints.map(s=>"- "+s)].join("\n") : "";
  const {active}=build;
  const main=build.skillSets.find(s=>s.id===active.skillSetId)?.groups.find(g=>g.id===active.mainSkillId);
  const gear=equippedItems(build);
  const rows=gear.map(({slot,raw})=>{
    const change=state.candidates.find(s=>s.slot===slot);
    return {slot,before:title(raw),after:change?title(change.raw):"",confirmed:state.confirmed.some(c=>c.slot===slot)};
  });
  const deltas=impact.deltas.map(d=>({stat:d.stat,from:String(d.removed),to:String(d.added),delta:signed(d.delta)}));
  const metrics=simulation?.status==="calculated"?Object.entries(simulation.baseline.metrics).flatMap(([stat,a])=>{
    const b=simulation.candidate.metrics[stat];
    const display=(n:number)=>Number(n.toFixed(2));
    return b===undefined?[]:[{stat,from:String(display(a)),to:String(display(b)),delta:signed(display(b-a))}];
  }):[];
  return {
    ok:true,memory:JSON.stringify(state),sheet:markdown+session,truncated,choices,rows,deltas,metrics,
    importedAt:state.importedAt,
    title:[build.ascendancy || build.className || "PoE2","Nível "+(build.level??"?")].join("  /  "),
    setup:[main?.gems.find(g=>g.enabled)?.name??"Confira a habilidade","Armas "+(active.weaponSet??"?"),
      "Árvore "+(active.treeId??"?"),"Itens "+(active.itemSetId??"?")].join("   ·   "),
    hints:state.hints,partial:impact.incomplete,warnings:build.warnings,
    calculation:simulation?.status==="calculated"?"PoB2 · "+simulation.baseline.skill:
      simulation?.status==="unavailable"?simulation.reason:"",
  };
}
