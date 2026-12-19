import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, rename, rmdir, unlink } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { itemFacts, multipleItems } from "../domain/items";
import { equippedItems, parsePob, POB_INPUT_BYTES } from "../domain/pob";
import { buildSnapshotCode } from "../domain/pob/export-pob";
import { checkSecrets } from "../domain/pob/xml";
import { prepareSheet } from "./sheet";
import { gameName, isGearSlot, itemSummary } from "./sheet-items";
import { readSession } from "./session";
import { pobName } from "./pob-link";
import { recommendationRecord, recommendationSubmission } from "./recommendations";


import { buildFocus, parseBuildFocus } from "./build-focus";

const uuid = z.uuid();
const at = z.iso.datetime();
const maxCandidates = 12;
const maxBytes = 15 * 1024 * 1024;
const profileNameSchema = z.string().trim().min(1).max(48).regex(/^[\p{L}\p{N}_][\p{L}\p{N}_ -]*$/u);
const identityKey = (name:string) => name.normalize("NFKC").toLowerCase();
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
  id:uuid, label:profileNameSchema,
  reference:reference.nullable(), candidates:z.array(item).max(maxCandidates), session:z.array(signal).max(2),
  pobCharacter:pobName.optional(),
  buildInput:z.string().min(1).max(POB_INPUT_BYTES).optional(),
  recommendations:recommendationRecord.optional(),
  focus:buildFocus.optional(),
});
const stateSchema = z.strictObject({
  version:z.literal(2), accessEnabled:z.boolean(), activeId:uuid.nullable(), profiles:z.array(profile).max(12),
  analysisRevision:uuid.optional(),
}).superRefine((state,ctx)=>{
  const ids = new Set(state.profiles.map(p=>p.id));
  const labels = new Set(state.profiles.map(p=>identityKey(p.label)));
  if(ids.size!==state.profiles.length || labels.size!==state.profiles.length ||
    (state.activeId && !ids.has(state.activeId)) ||
    (state.accessEnabled && !state.activeId) || (state.analysisRevision && !state.accessEnabled))
    ctx.addIssue({code:"custom",message:"Invalid profile selection"});
});
type State = z.infer<typeof stateSchema>;

// Older profiles can hold panel data. Drop those fields without dropping the profile.
const storedProfile = profile.extend({observedName:z.unknown().optional(),observations:z.unknown().optional(),lastCaptureAt:z.unknown().optional()});
const storedState = stateSchema.safeExtend({profiles:z.array(storedProfile).max(12)}).transform(state=>({
  ...state, profiles:state.profiles.map(entry=>profile.parse(Object.fromEntries(
    Object.entries(entry).filter(([key])=>Object.hasOwn(profile.shape,key))))),
}));

const inputSchema = z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("characterState")}),
  z.strictObject({action:z.literal("characterCreate"),label:profileNameSchema}),
  z.strictObject({action:z.literal("characterSelect"),id:uuid}),
  z.strictObject({action:z.literal("characterDelete"),id:uuid}),
  z.strictObject({action:z.literal("characterAccess"),enabled:z.boolean()}),
  z.strictObject({action:z.literal("characterImport"),profileId:uuid,text:z.string().min(1).max(POB_INPUT_BYTES)}),
  z.strictObject({action:z.literal("characterSetFocus"),profileId:uuid,text:z.string().min(1).max(POB_INPUT_BYTES),label:z.string().max(160).optional()}),
  z.strictObject({action:z.literal("characterClearFocus"),profileId:uuid}),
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
    const state=storedState.parse(JSON.parse(data.subarray(0,stat.size).toString("utf8")));
    // A grant saved by the read-only desktop must be renewed before the new tools are enabled.
    if (state.accessEnabled && !state.analysisRevision) state.accessEnabled=false;
    return state;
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

const publicShape=z.strictObject({label:profileNameSchema,reference:reference.nullable(),candidates:z.array(item).max(maxCandidates),
  session:z.array(signal).max(2),focus:buildFocus.optional()});
const frontendShape=publicShape.extend({id:uuid,pobCharacter:pobName.optional()});

export const characterOutputSchema=z.strictObject({
  game:z.literal("PoE2"), access:z.enum(["granted","disabled","unavailable"]),
  character:publicShape.nullable(),
});

function view({label,reference,candidates,session,focus}:z.infer<typeof profile>) {
  return {label,reference,candidates,session,focus};
}

function ui(state:State, extra:{notice?:string}={}) {
  const active=activeProfile(state);
  return {
    ok:true as const,
    activeId:state.activeId, accessEnabled:state.accessEnabled,
    analysisEnabled:!!state.analysisRevision,
    profiles:state.profiles.map(({id,label})=>({id,label})),
    active:active ? frontendShape.parse({ ...view(active), id:active.id, pobCharacter:active.pobCharacter }) : null,
    ...extra,
  };
}
export type CharacterReply = ReturnType<typeof ui>;

export async function currentRecommendation() {
  const state=await currentState();
  const active=activeProfile(state);
  const report=active?.recommendations;
  return {profileId:active?.id??null,report:report?.importedAt===active?.reference?.capturedAt ? report??null : null};
}

export async function analysisAccess(remoteProfile?: string) {
  const state=await currentState();
  const active=activeProfile(state);
  const granted=remoteProfile ? remoteProfile===active?.id : !!state.analysisRevision;
  if (!granted || !active?.reference || !active.buildInput)
    throw new CharacterError("Ative o MCP no Companion e importe a build antes de analisar.");
  return { revision:state.analysisRevision, profileId:active.id, importedAt:active.reference.capturedAt, focus:active.focus };
}

export async function publishRecommendations(input:unknown) {
  const { revision, ...report }=recommendationSubmission.parse(input);
  for (const text of [report.summary, ...report.passives.flatMap(item=>[item.name,item.reason]),
    ...report.gear.flatMap(item=>[item.slot,item.upgrade,item.reason])]) {
    try { checkSecrets(text); }
    catch { throw new CharacterError("Remova as credenciais antes de enviar sugestões."); }
  }
  return change(state=>{
    const active=activeProfile(state);
    if (state.analysisRevision!==revision || !active?.reference || !active.buildInput)
      throw new CharacterError("A build ou a autorização mudou. Consulte o Companion novamente.");
    const tree=parsePob(active.buildInput).trees.find(tree=>tree.version==="1_0");
    if (report.passives.some(item=>tree?.nodes.includes(item.nodeId)))
      throw new CharacterError("A análise inclui passivas que já estão alocadas.");
    active.recommendations={...report,importedAt:active.reference.capturedAt,createdAt:new Date().toISOString()};
    return { result:active.recommendations,save:true };
  });
}

function putImport(active:z.infer<typeof profile>, input:string, now:string) {
  try {
    if(Buffer.byteLength(input)>POB_INPUT_BYTES) throw new Error();
    const build=parsePob(input);
    const equipment=equippedItems(build).filter(x=>isGearSlot(x.slot)).slice(0,30)
      .map(x=>({slot:x.slot,description:itemSummary(x.raw).slice(0,2400)}));
    active.reference={source:"pob",capturedAt:now,sheet:prepareSheet(build,{importedAt:now}).markdown,equipment};
    active.buildInput=buildSnapshotCode(build);
    active.recommendations=undefined;
  } catch {
    throw new CharacterError("Use um arquivo XML ou código do PoB2 de até 1 MiB, sem credenciais.");
  }
}

// Desktop calculation only. The raw snapshot is deliberately absent from UI and MCP views.
export async function readBuildSnapshot(profileId:string, importedAt?:string) {
  const active=activeProfile(await currentState());
  if(!active || active.id!==profileId) throw new CharacterError("Selecione o personagem antes de analisar a build.");
  if(!active.buildInput || !active.reference)
    throw new CharacterError("Atualize pelo PoB2 ou importe a build novamente para ativar a análise.");
  if(importedAt && importedAt!==active.reference.capturedAt)
    throw new CharacterError("A build foi atualizada. Reavalie a referência antes de comparar.");
  return { input:active.buildInput, importedAt:active.reference.capturedAt };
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
    switch(input.action) {
      case "characterCreate": {
        try { checkSecrets(input.label); }
        catch { throw new CharacterError("Escolha um nome de perfil sem dados privados."); }
        if(state.profiles.length>=12) throw new CharacterError("Máximo de 12 personagens locais.");
        if(state.profiles.some(p=>identityKey(p.label)===identityKey(input.label)))
          throw new CharacterError("Já existe um perfil com esse nome.");
        const id=randomUUID();
        state.profiles.push({id,label:input.label,reference:null,candidates:[],session:[]});
        state.activeId=id;
        state.accessEnabled=false;
        state.analysisRevision=undefined;
        break;
      }
      case "characterSelect":
        if(!state.profiles.some(p=>p.id===input.id)) throw new CharacterError("Perfil não encontrado.");
        if(state.activeId!==input.id) {
          state.accessEnabled=false;
          state.analysisRevision=undefined;
        }
        state.activeId=input.id;
        break;
      case "characterDelete": {
        const index=state.profiles.findIndex(p=>p.id===input.id);
        if(index<0) return {result:ui(state),save:false};
        state.profiles.splice(index,1);
        if(state.activeId===input.id) {
          state.activeId=state.profiles[0]?.id??null;
          state.accessEnabled=false;
          state.analysisRevision=undefined;
        }
        return {result:ui(state,{notice:"Perfil excluído do Companion."}),save:true};
      }
      case "characterAccess":
        if(input.enabled && !state.activeId) throw new CharacterError("Selecione um personagem antes de liberar acesso.");
        state.accessEnabled=input.enabled;
        state.analysisRevision=input.enabled ? randomUUID() : undefined;
        break;
      default: {
        const active=activeProfile(state);
        if(!active || active.id!==input.profileId) throw new CharacterError("Selecione o personagem correto antes de atualizar a ficha.");
        switch(input.action) {
          case "characterSetFocus":
            try { active.focus=parseBuildFocus(input.text,input.label); }
            catch { throw new CharacterError("Use um arquivo .build compatível ou um código ou XML do PoB2 válido, sem credenciais."); }
            active.recommendations=undefined;
            break;
          case "characterClearFocus":
            active.focus=undefined;
            active.recommendations=undefined;
            break;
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
    if ((input.action==="characterPobImport" || input.action==="characterImport" ||
      input.action==="characterSetFocus" || input.action==="characterClearFocus") && state.analysisRevision)
      state.analysisRevision=randomUUID();
    return {result:ui(state),save:true};
  });
}

export async function readCharacterForMcp(remoteProfile?:string):Promise<z.infer<typeof characterOutputSchema>> {
  try {
    const state=await currentState();
    const active=activeProfile(state);
    const granted=remoteProfile ? remoteProfile===active?.id : state.accessEnabled;
    if(!granted) return { game:"PoE2",access:"disabled",character:null };
    return { game:"PoE2",access:"granted",character:active ? view(active) : null };
  } catch {
    return { game:"PoE2",access:"unavailable",character:null };
  }
}
