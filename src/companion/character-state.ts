import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, open, rename, rmdir, unlink } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { itemFacts, multipleItems } from "../domain/items";
import { equippedItems, parsePob, POB_INPUT_BYTES } from "../domain/pob";
import { checkSecrets } from "../domain/pob/xml";
import { prepareSheet } from "./sheet";
import { gameName, isGearSlot, itemSummary } from "./sheet-items";
import { readSession } from "./session";
import { pobName } from "./pob-link";
import { fieldSchema, identityKey, panelFields, panelLinesSchema, parsePanel, profileNameSchema,
  valueSchema, type Field, type PanelValue } from "./panel-ocr";

const uuid = z.uuid();
const at = z.iso.datetime();
const maxCandidates = 12;
const maxBytes = 640 * 1024;
const panelObservation = valueSchema.extend({ source:z.literal("panel"), capturedAt:at });
const item = z.strictObject({
  id:uuid, label:z.string().max(160), description:z.string().max(2400),
  source:z.literal("clipboard"), capturedAt:at,
});
const equipped = z.strictObject({
  slot:z.string().max(80), description:z.string().max(2400),
});
const reference = z.strictObject({
  source:z.literal("pob"), capturedAt:at, sheet:z.string().max(24576),
  equipment:z.array(equipped).max(30),
});
const signal = z.strictObject({
  source:z.literal("log"), capturedAt:at, text:z.string().max(400),
});
const profile = z.strictObject({
  id:uuid, label:profileNameSchema, observedName:z.string().regex(/^[a-f0-9]{64}$/).optional(),
  observations:z.partialRecord(fieldSchema, panelObservation), lastCaptureAt:at.nullable(),
  reference:reference.nullable(), candidates:z.array(item).max(maxCandidates), session:z.array(signal).max(2),
  pobCharacter:pobName.optional(),
});
const stateSchema = z.strictObject({
  version:z.literal(2), accessEnabled:z.boolean(), activeId:uuid.nullable(), profiles:z.array(profile).max(12),
}).superRefine((state,ctx)=>{
  const ids = new Set(state.profiles.map(p=>p.id));
  const labels = new Set(state.profiles.map(p=>identityKey(p.label)));
  const identities = state.profiles.flatMap(p=>p.observedName?[p.observedName]:[]);
  if(ids.size!==state.profiles.length || labels.size!==state.profiles.length ||
    new Set(identities).size!==identities.length || (state.activeId && !ids.has(state.activeId)) ||
    (state.accessEnabled && !state.activeId))
    ctx.addIssue({code:"custom",message:"Invalid profile selection"});
});
type State = z.infer<typeof stateSchema>;

const inputSchema = z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("characterState")}),
  z.strictObject({action:z.literal("characterCreate"),label:profileNameSchema}),
  z.strictObject({action:z.literal("characterSelect"),id:uuid}),
  z.strictObject({action:z.literal("characterCapture"),lines:panelLinesSchema,profileId:uuid.optional(),capturedAt:at.optional()}),
  z.strictObject({action:z.literal("characterAccess"),enabled:z.boolean()}),
  z.strictObject({action:z.literal("characterImport"),profileId:uuid,text:z.string().min(1).max(POB_INPUT_BYTES)}),
  z.strictObject({action:z.literal("characterPobLink"),profileId:uuid,name:pobName}),
  z.strictObject({action:z.literal("characterPobImport"),profileId:uuid,name:pobName,text:z.string().min(1).max(POB_INPUT_BYTES)}),
  z.strictObject({action:z.literal("characterItem"),profileId:uuid,raw:z.string().min(1).max(8192)}),
  z.strictObject({action:z.literal("characterDiscardItem"),profileId:uuid,id:uuid}),
  z.strictObject({action:z.literal("characterSession"),profileId:uuid,path:z.string().min(1).max(2048)}),
  z.strictObject({action:z.literal("characterClearSession"),profileId:uuid}),
]);

export class CharacterError extends Error {}

const unavailable = () => new CharacterError("O estado local do Companion está indisponível.");
const empty = ():State => ({ version:2, accessEnabled:false, activeId:null, profiles:[] });

async function directory(create:boolean) {
  const local=process.env.LOCALAPPDATA;
  if(!local || !isAbsolute(local) || /^[\\/]{2}/.test(local)) throw unavailable();
  const base=join(local,"Regexile"), folder=join(base,"Companion");
  for(const path of [local,base,folder]){
    if(create && path!==local) {
      await mkdir(path,{mode:0o700}).catch((err:NodeJS.ErrnoException)=>{if(err.code!=="EEXIST") throw err;});
    }
    if(!(await lstat(path)).isDirectory()) throw unavailable();
  }
  return folder;
}

async function load(folder:string) {
  const path=join(folder,"characters.json");
  const entry=await lstat(path).catch((err:NodeJS.ErrnoException)=>{
    if(err.code==="ENOENT") return null;
    throw err;
  });
  if(!entry) return empty();
  if(!entry.isFile() || entry.nlink!==1 || entry.size>maxBytes) throw unavailable();
  const handle=await open(path,"r");
  try {
    const stat=await handle.stat();
    if(stat.ino!==entry.ino || stat.dev!==entry.dev || stat.size!==entry.size) throw unavailable();
    const data=Buffer.alloc(stat.size+1);
    if((await handle.read(data,0,data.length,0)).bytesRead!==stat.size) throw unavailable();
    return stateSchema.parse(JSON.parse(data.subarray(0,stat.size).toString("utf8")));
  } finally { await handle.close(); }
}

async function currentState() {
  try { return await load(await directory(false)); }
  catch(error) {
    if((error as NodeJS.ErrnoException).code==="ENOENT") return empty();
    throw unavailable();
  }
}

async function persist(folder:string, state:State) {
  const data=Buffer.from(JSON.stringify(stateSchema.parse(state)));
  if(data.length>maxBytes) throw new CharacterError("O limite de dados locais foi atingido.");
  const temp=join(folder,randomUUID()+".tmp");
  const handle=await open(temp,"wx",0o600);
  try {
    try {
      await handle.writeFile(data);
      await handle.sync();
    } finally { await handle.close(); }
    for(let attempt=0;;attempt++){
      try { await rename(temp,join(folder,"characters.json")); break; }
      catch(error){
        if(attempt>=4 || !["EACCES","EPERM","EBUSY"].includes((error as NodeJS.ErrnoException).code??"")) throw error;
        await delay(40*(attempt+1));
      }
    }
  } finally {
    await unlink(temp).catch((err:NodeJS.ErrnoException)=>{if(err.code!=="ENOENT") throw err;});
  }
}

async function change<T>(operation:(state:State)=>{result:T, save:boolean}|Promise<{result:T,save:boolean}>) {
  try {
    const folder=await directory(true), lock=join(folder,"write.lock");
    for(let attempt=0;;attempt++){
      try {await mkdir(lock,{mode:0o700}); break;}
      catch(error){
        if((error as NodeJS.ErrnoException).code!=="EEXIST") throw error;
        if(attempt>=24) throw new CharacterError("Estado local ocupado. Feche outras instâncias do Companion e tente novamente.");
        await delay(45);
      }
    }
    try {
      const state=await load(folder);
      const {result,save}=await operation(state);
      if(save) await persist(folder,state);
      return result;
    } finally { await rmdir(lock); }
  } catch(error) {
    if(error instanceof CharacterError) throw error;
    throw unavailable();
  }
}

function activeProfile(state:State) {
  return state.profiles.find(p=>p.id===state.activeId);
}

const { id:_id, observedName:_observedName, pobCharacter:_pobCharacter, ...characterShape }=profile.shape;
void _id; void _observedName; void _pobCharacter;

const publicShape=z.strictObject({
  ...characterShape,
  unknownFields:z.array(fieldSchema),
});
const frontendShape=publicShape.extend({id:uuid,pobCharacter:pobName.optional()});

export const characterOutputSchema=z.strictObject({
  game:z.literal("PoE2"), access:z.enum(["granted","disabled","unavailable"]),
  character:publicShape.nullable(),
});

function view(p:z.infer<typeof profile>) {
  const {id,observedName,pobCharacter,...character}=p;
  void id; void observedName; void pobCharacter;
  return { ...character, unknownFields:panelFields.filter(key=>!Object.hasOwn(p.observations,key)) };
}

type Context = {
  notice?:string,
  pendingCapture?:{
    observedLabel:string|null,
    fields:Partial<Record<Field,PanelValue>>,
    conflicts:Field[],
  },
  updatedFields?:Field[],
};
function ui(state:State, extra:Context={}) {
  const active=activeProfile(state);
  return {
    ok:true as const,
    activeId:state.activeId, accessEnabled:state.accessEnabled,
    profiles:state.profiles.map(({id,label})=>({id,label})),
    active:active ? frontendShape.parse({ ...view(active), id:active.id, pobCharacter:active.pobCharacter }) : null,
    ...extra,
  };
}
export type CharacterReply = ReturnType<typeof ui>;

const nameDigest = (value:string) => createHash("sha256").update(identityKey(value)).digest("hex");

function capture(state:State, lines:string[], profileId:string|undefined, capturedAt:string) {
  const time=Date.parse(capturedAt);
  if(!Number.isFinite(time) || time>Date.now()+5_000) throw new CharacterError("O horário da captura é inválido.");
  const read=parsePanel(lines);
  const active=activeProfile(state);
  if(read.identityAmbiguous) return {result:ui(state,{notice:"Mais de um nome apareceu na leitura. Abra somente o painel do personagem e capture novamente."}),save:false};
  if(!read.recognized || !Object.keys(read.fields).length) {
    return {result:ui(state,{notice:"Nenhum campo confiante. Abra o painel do personagem e confira a escala e o idioma."}),save:false};
  }

  const fingerprint=read.name ? nameDigest(read.name) : null;
  const existingOwner=fingerprint ? state.profiles.find(p=>p.observedName===fingerprint) : undefined;
  const mismatch=active?.observedName && fingerprint && active.observedName!==fingerprint;
  if(profileId && (!active || active.id!==profileId)) throw new CharacterError("O perfil ativo mudou. Revise a captura antes de associá-la.");
  if(profileId && (mismatch || (existingOwner && existingOwner.id!==profileId)))
    throw new CharacterError("Outro personagem foi identificado. Selecione o perfil correspondente.");
  const nameMatches=active && fingerprint && (active.observedName===fingerprint ||
    (!active.observedName && !existingOwner && nameDigest(active.label)===fingerprint));
  if(!active || (!profileId && !nameMatches)) {
    return {result:ui(state,{pendingCapture:{
      observedLabel:read.name,fields:read.fields,conflicts:read.conflicts,
    },notice:"Confirme qual personagem está aberto para associar esta leitura."}),save:false};
  }
  if(fingerprint) active.observedName=fingerprint;
  const updatedFields:Field[]=[];
  for(const key of panelFields){
    const value=read.fields[key];
    const previous=active.observations[key];
    if(value && (!previous || time>=Date.parse(previous.capturedAt))) {
      active.observations[key]={...value,source:"panel",capturedAt};
      updatedFields.push(key);
    }
  }
  if(!updatedFields.length) return {result:ui(state,{updatedFields,notice:"Uma leitura mais recente foi preservada."}),save:false};
  if(!active.lastCaptureAt || time>=Date.parse(active.lastCaptureAt)) active.lastCaptureAt=capturedAt;
  return {result:ui(state,{updatedFields,notice:read.conflicts.length?
    "A captura omitiu campos com valores conflitantes. Valores anteriores foram preservados.":
    "Ficha atualizada com os dados do painel."}),save:true};
}

function putImport(active:z.infer<typeof profile>, input:string, now:string) {
  try {
    if(Buffer.byteLength(input)>POB_INPUT_BYTES) throw new Error();
    const build=parsePob(input);
    const equipment=equippedItems(build).filter(x=>isGearSlot(x.slot)).slice(0,30)
      .map(x=>({slot:x.slot,description:itemSummary(x.raw).slice(0,2400)}));
    active.reference={source:"pob",capturedAt:now,sheet:prepareSheet(build,{importedAt:now}).markdown,equipment};
  } catch {
    throw new CharacterError("Use um arquivo XML ou código do PoB2 de até 1 MiB, sem credenciais.");
  }
}

export function buildCandidate(text:string, now:string) {
  const raw=text.trim().replace(/\r\n/g,"\n");
  try { checkSecrets(raw); }
  catch { throw new CharacterError("A cópia contém dados privados. Copie só o item."); }
  if(Buffer.byteLength(raw)>8192 || multipleItems(raw) || /[\p{Cc}\p{Cf}]/u.test(raw.replace(/\n/g,"")) ||
    !/^(?:Item Class: [^\n]+\n)?Rarity: (?:Rare|Normal|Magic|Unique|Relic)\n\S/i.test(raw) ||
    !/^Item Level: \d+$/im.test(raw) || /^Unidentified$/im.test(raw))
    throw new CharacterError("Copie apenas um equipamento identificado em inglês.");
  const facts=itemFacts(raw);
  const label=gameName(facts.name) ?? gameName(facts.base);
  if(!label) throw new CharacterError("A cópia não tem um nome de item reconhecível.");
  return {id:randomUUID(),label,description:itemSummary(raw).slice(0,2400),source:"clipboard" as const,capturedAt:now};
}

export async function characterCommand(request:unknown):Promise<CharacterReply> {
  const parsed=inputSchema.safeParse(request);
  if(!parsed.success) throw new CharacterError("Comando do personagem inválido.");
  const input=parsed.data;
  const now=new Date().toISOString();
  if(input.action==="characterState") return ui(await currentState());
  return change(async state=>{
    if(input.action==="characterCapture") return capture(state,input.lines,input.profileId,input.capturedAt??now);
    switch(input.action) {
      case "characterCreate": {
        try { checkSecrets(input.label); }
        catch { throw new CharacterError("Escolha um nome de perfil sem dados privados."); }
        if(state.profiles.length>=12) throw new CharacterError("Máximo de 12 personagens locais.");
        if(state.profiles.some(p=>identityKey(p.label)===identityKey(input.label)))
          throw new CharacterError("Já existe um perfil com esse nome.");
        const id=randomUUID();
        state.profiles.push({id,label:input.label,observations:{},lastCaptureAt:null,
          reference:null,candidates:[],session:[]});
        state.activeId=id;
        state.accessEnabled=false;
        break;
      }
      case "characterSelect":
        if(!state.profiles.some(p=>p.id===input.id)) throw new CharacterError("Perfil não encontrado.");
        if(state.activeId!==input.id) state.accessEnabled=false;
        state.activeId=input.id;
        break;
      case "characterAccess":
        if(input.enabled && !state.activeId) throw new CharacterError("Selecione um personagem antes de liberar acesso.");
        state.accessEnabled=input.enabled;
        break;
      default: {
        const active=activeProfile(state);
        if(!active || active.id!==input.profileId) throw new CharacterError("Selecione o personagem correto antes de atualizar a ficha.");
        switch(input.action) {
          case "characterImport": putImport(active,input.text,now); break;
          case "characterPobLink":
            active.pobCharacter=input.name;
            break;
          case "characterPobImport":
            if(active.pobCharacter!==input.name) throw new CharacterError("O vínculo com o personagem do PoB2 mudou.");
            putImport(active,input.text,now);
            break;
          case "characterItem": {
            const candidate=buildCandidate(input.raw,now);
            if(active.candidates.some(c=>c.description===candidate.description))
              throw new CharacterError("Este item já está em avaliação.");
            if(active.candidates.length>=maxCandidates)
              throw new CharacterError("Descarte um candidato antes de adicionar outro.");
            active.candidates.push(candidate);
            break;
          }
          case "characterDiscardItem":
            active.candidates=active.candidates.filter(c=>c.id!==input.id);
            break;
          case "characterSession":
            active.session=(await readSession(input.path)).map(text=>({text,source:"log",capturedAt:now}));
            break;
          case "characterClearSession":
            active.session=[];
            break;
        }
      }
    }
    return {result:ui(state),save:true};
  });
}

export async function readCharacterForMcp():Promise<z.infer<typeof characterOutputSchema>> {
  try {
    const state=await currentState();
    if(!state.accessEnabled) return { game:"PoE2",access:"disabled",character:null };
    const active=activeProfile(state);
    return { game:"PoE2",access:"granted",character:active ? view(active) : null };
  } catch {
    return { game:"PoE2",access:"unavailable",character:null };
  }
}
