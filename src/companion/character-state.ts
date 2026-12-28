import {ledgerEntry,recordInput} from "./ledger";
import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, rename, rmdir, unlink } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { compatibleItem, itemFacts, multipleItems } from "../domain/items";
import { equippedItems, parsePob, POB_INPUT_BYTES } from "../domain/pob";
import { buildSnapshotCode } from "../domain/pob/export-pob";
import { checkSecrets } from "../domain/pob/xml";
import { prepareSheet } from "./sheet";
import { gameName, isGearSlot, itemSummary } from "./sheet-items";
import { readSession } from "./session";
import { pobName, pobArt, type PobArt } from "./pob-link";
import { previousPobArt } from "./pob-install";
import { recommendationRecord, recommendationSubmission } from "./recommendations";
import { compareGear, gearPlanInput, gearPlanRecord, prioritySlots } from "./gear-plan";
import { applyTransitions, changesInput, changesView, correctionsSchema, emptyCorrections, materializeCorrections,
  planChanges, reconcile, remember, restoreChanges, reverseChanges, targetKey } from "./build-corrections";
import { inspectableItems, installedRunes, itemDetails, itemUniqueId } from "./item-details";

import { buildFocus, focusChoice, parseBuildFocus } from "./build-focus";
import { passivePlanRecord, retainPassivePlan, type PassivePlan } from "./passive-plan";
import { allocations } from "../domain/pob/passive-data";

const uuid = z.uuid();
const at = z.iso.datetime();
const maxCandidates = 12;
const maxBytes = 15 * 1024 * 1024;
const profileNameSchema = z.string().trim().min(1).max(48)
  .refine(value => /^[\p{L}\p{N}_][\p{L}\p{N}_ -]*$/u.test(value));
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
const revisionEntry=z.strictObject({id:uuid,at,level:z.int().nullable(),input:z.string().max(POB_INPUT_BYTES)});
const upgrade=z.strictObject({id:uuid,at,importedAt:at,revision:uuid,skillKey:z.string().max(128),
  skill:z.string().max(160),slot:z.string().max(80),raw:z.string().max(8192),label:z.string().max(160)});
const details={
  price:z.string().regex(/^\d{1,7}(?:[.,]\d{1,3})? (?:div|ex|chaos|mirror)$/).optional(),
  trade:z.string().max(256).regex(/^https:\/\/(?:www\.)?pathofexile\.com\/trade2\/search\/poe2\/[a-zA-Z0-9_%+-]+\/[a-zA-Z0-9_-]+$/).optional(),
};
const collected=z.strictObject({id:uuid,at,slot:z.string().min(1).max(80),raw:z.string().max(8192),
  label:z.string().max(160),favorite:z.boolean(),...details});
export type CollectedItem=z.infer<typeof collected>;
const profile = z.strictObject({
  artwork:pobArt.optional(),
  imagesEnabled:z.boolean().optional(),
  retention:z.int().min(0).max(10).optional(),
  history:z.array(revisionEntry).max(10).optional(),
  ledger:z.array(ledgerEntry).max(500).optional(),
  shareLedger:z.boolean().optional(),
  collection:z.array(collected).max(24).optional(),
  upgrades:z.array(upgrade).max(12).optional(),
  id:uuid, label:profileNameSchema,
  reference:reference.nullable(), candidates:z.array(item).max(maxCandidates), session:z.array(signal).max(2),
  pobCharacter:pobName.optional(),
  buildInput:z.string().min(1).max(POB_INPUT_BYTES).optional(),
  recommendations:recommendationRecord.optional(),
  gearPlan:gearPlanRecord.optional(),
  focus:buildFocus.optional(),
  passivePlan:passivePlanRecord.optional(),
  corrections:correctionsSchema.optional(),
});
const stateSchema = z.strictObject({
  version:z.literal(2), accessEnabled:z.boolean(), activeId:uuid.nullable(), profiles:z.array(profile).max(12),
  analysisRevision:uuid.optional(),
  editingGrant:uuid.optional(),
  refreshGrant:uuid.optional(),
  passivePlanEnabled:z.boolean().optional(),
  gearGrant:uuid.optional(),
}).superRefine((state,ctx)=>{
  const ids = new Set(state.profiles.map(p=>p.id));
  const labels = new Set(state.profiles.map(p=>identityKey(p.label)));
  if(ids.size!==state.profiles.length || labels.size!==state.profiles.length ||
    (state.activeId && !ids.has(state.activeId)) ||
    (state.accessEnabled && !state.activeId) || (state.analysisRevision && !state.accessEnabled) ||
    (state.editingGrant && !state.analysisRevision) || (state.refreshGrant && !state.activeId))
    ctx.addIssue({code:"custom",message:"Invalid profile selection"});
});
type State = z.infer<typeof stateSchema>;

// Older profiles can hold panel data. Drop those fields without dropping the profile.
const storedProfile = profile.extend({observedName:z.unknown().optional(),observations:z.unknown().optional(),lastCaptureAt:z.unknown().optional()});
const storedState = stateSchema.safeExtend({profiles:z.array(storedProfile).max(12)}).transform(state=>({
  ...state, profiles:state.profiles.map(entry=>profile.parse(Object.fromEntries(
    Object.entries(entry).filter(([key])=>Object.hasOwn(profile.shape,key))))),
}));

const historyScope={profileId:uuid,effectiveRevision:uuid};
const inputSchema = z.discriminatedUnion("action",[
  z.strictObject({action:z.literal("build.artPreference"),...historyScope,enabled:z.boolean()}),
  z.strictObject({action:z.literal("characterState")}),
  z.strictObject({action:z.literal("ledger.add"),...historyScope,entry:recordInput}),
  z.strictObject({action:z.literal("ledger.share"),...historyScope,enabled:z.boolean()}),
  z.strictObject({action:z.literal("ledger.remove"),...historyScope,id:uuid}),
  z.strictObject({action:z.literal("collection.add"),...historyScope,slot:z.string().min(1).max(80),raw:z.string().max(8192),...details}),
  z.strictObject({action:z.literal("collection.price"),...historyScope,id:uuid,price:details.price.unwrap()}),
  z.strictObject({action:z.literal("collection.favorite"),...historyScope,id:uuid,favorite:z.boolean()}),
  z.strictObject({action:z.literal("collection.remove"),...historyScope,id:uuid}),
  z.strictObject({action:z.literal("history.clear"),...historyScope}),
  z.strictObject({action:z.literal("history.retention"),...historyScope,count:z.int().min(0).max(10)}),
  z.strictObject({action:z.literal("history.remove"),...historyScope,id:uuid}),
  z.strictObject({action:z.literal("history.save"),...historyScope,skillKey:z.string().min(1).max(128),
    skill:z.string().max(160),slot:z.string().min(1).max(80),raw:z.string().max(8192)}),
  z.strictObject({action:z.literal("characterCreate"),label:profileNameSchema}),
  z.strictObject({action:z.literal("characterSelect"),id:uuid}),
  z.strictObject({action:z.literal("characterDelete"),id:uuid}),
  z.strictObject({action:z.literal("characterAccess"),enabled:z.boolean()}),
  z.strictObject({action:z.literal("characterEditsAccess"),enabled:z.boolean()}),
  z.strictObject({action:z.literal("characterRefreshAccess"),enabled:z.boolean()}),
  z.strictObject({action:z.literal("characterPassivePlanAccess"),enabled:z.boolean()}),
  z.strictObject({action:z.literal("characterGearPlanAccess"),profileId:uuid,enabled:z.boolean()}),
  z.strictObject({action:z.literal("characterClearGearPlan"),...historyScope,id:uuid}),
  z.strictObject({action:z.literal("characterClearPassivePlan"),profileId:uuid}),
  z.strictObject({action:z.literal("buildApprove"),profileId:uuid,id:uuid,revision:uuid}),
  z.strictObject({action:z.literal("buildReject"),profileId:uuid,id:uuid,revision:uuid}),
  z.strictObject({action:z.literal("buildUndo"),profileId:uuid,id:uuid,revision:uuid}),
  z.strictObject({action:z.literal("buildRestore"),profileId:uuid,revision:uuid}),
  z.strictObject({action:z.literal("buildReconcile"),profileId:uuid,revision:uuid,target:z.string().min(1).max(100),keep:z.boolean()}),
  z.strictObject({action:z.literal("characterImport"),profileId:uuid,text:z.string().min(1).max(POB_INPUT_BYTES)}),
  z.strictObject({action:z.literal("characterSetFocus"),choice:focusChoice.optional(),profileId:uuid,text:z.string().min(1).max(POB_INPUT_BYTES),label:z.string().max(160).optional()}),
  z.strictObject({action:z.literal("characterClearFocus"),profileId:uuid}),
  z.strictObject({action:z.literal("characterPobLink"),profileId:uuid,name:pobName}),
  z.strictObject({action:z.literal("characterPobImport"),profileId:uuid,expected:uuid.optional(),name:pobName,text:z.string().min(1).max(POB_INPUT_BYTES),art:pobArt.optional()}),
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

type Profile=z.infer<typeof profile>;
function correctionState(active:Profile) {
  return active.corrections??{...emptyCorrections(active.id,active.id),character:identityKey(active.pobCharacter??active.label)};
}
function effectiveBuild(active:Profile) {
  if (!active.buildInput) throw new CharacterError("Importe a build pelo PoB2.");
  try { return materializeCorrections(parsePob(active.buildInput),correctionState(active).active); }
  catch { throw new CharacterError("Não foi possível preparar a build efetiva. Revise as correções e a referência."); }
}

function effectiveEquipment(build:ReturnType<typeof parsePob>) {
  return equippedItems(build).filter(x=>isGearSlot(x.slot)).slice(0,30)
    .map(x=>({slot:x.slot,description:itemSummary(x.raw).slice(0,2400)}));
}

function effectiveView(active:Profile) {
  const original=view(active);
  if (!original.reference || !active.corrections?.active.length) return original;
  const build=effectiveBuild(active);
  const confirmed=active.corrections.active.flatMap(entry=>entry.target.kind==="gear" ?
    [{slot:entry.target.slot,raw:entry.raw??""}] : []);
  return {...original,reference:{...original.reference,equipment:effectiveEquipment(build),
    sheet:prepareSheet(build,{importedAt:original.reference.capturedAt,confirmed,effective:true}).markdown}};
}

function ui(state:State, extra:{notice?:string}={}) {
  const active=activeProfile(state);
  return {
    ok:true as const,
    activeId:state.activeId, accessEnabled:state.accessEnabled,
    analysisEnabled:!!state.analysisRevision,
    editingEnabled:!!state.editingGrant,
    refreshEnabled:!!state.refreshGrant,
    passivePlanEnabled:state.passivePlanEnabled===true,
    gearPlanEnabled:!!active && state.gearGrant===active.id,
    gearPlanId:active?.gearPlan?.id,
    passivePlan:active?.passivePlan?.importedAt===active?.reference?.capturedAt ? active?.passivePlan??null : null,
    profiles:state.profiles.map(({id,label})=>({id,label})),
    active:active ? {...frontendShape.parse({ ...effectiveView(active), id:active.id, pobCharacter:active.pobCharacter }),
      imagesEnabled:active.imagesEnabled!==false,effectiveRevision:correctionState(active).revision} : null,
    ...extra,
  };
}
export type CharacterReply = ReturnType<typeof ui>;

function refreshContext(state:State, remoteProfile?:string) {
  const active=activeProfile(state);
  const grant=state.refreshGrant;
  if (!active || !grant || !(remoteProfile ? remoteProfile===active.id : state.accessEnabled))
    throw new CharacterError("No Companion, autorize Atualização pelo MCP para o personagem selecionado.");
  const name=pobName.safeParse(active.pobCharacter??active.label);
  if (!name.success) throw new CharacterError("Informe o nome exato do personagem na seção PoB2.");
  return {profileId:active.id,name:name.data,grant,effective:correctionState(active).revision,reference:active.reference?.capturedAt};
}

export async function mcpRefreshContext(remoteProfile?:string) {
  return refreshContext(await currentState(),remoteProfile);
}

export async function saveMcpRefresh(expected:ReturnType<typeof refreshContext>, text:string, remoteProfile?:string, signal?:AbortSignal, art?:PobArt) {
  return change(state=>{
    const current=refreshContext(state,remoteProfile);
    if (current.profileId!==expected.profileId || current.name!==expected.name ||
      current.effective!==expected.effective || current.grant!==expected.grant || current.reference!==expected.reference || signal?.aborted)
      throw new CharacterError("O perfil, a build ou o acesso mudou. Atualização descartada.");
    const active=activeProfile(state)!;
    const importedAt=new Date().toISOString();
    putImport(active,text,importedAt,art);
    active.pobCharacter=current.name;
    if (state.analysisRevision) state.analysisRevision=randomUUID();
    return {result:{importedAt,character:active.label},save:true};
  });
}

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
  return { canPublishGear:state.gearGrant===active.id, canPublishPlan:state.passivePlanEnabled===true, revision:state.analysisRevision, profileId:active.id, importedAt:active.reference.capturedAt,
    effectiveRevision:correctionState(active).revision, focus:active.focus, passivePlan:active.passivePlan };
}

export async function savePassivePlan(expected:{profileId:string; importedAt:string; effectiveRevision:string; focus?:z.infer<typeof buildFocus>},
  plan:PassivePlan, remoteProfile?:string) {
  for (const {reason} of [...plan.priorities,...plan.edits??[]]) {
    try { checkSecrets(reason); }
    catch { throw new CharacterError("Remova informações privadas da sugestão."); }
  }
  return change(state=>{
    const active=activeProfile(state);
    if(!state.passivePlanEnabled || !(remoteProfile ? remoteProfile===active?.id : state.analysisRevision))
      throw new CharacterError("Autorize Sugestões na árvore em Ajustes no Companion.");
    if(!active || active.id!==expected.profileId || active.reference?.capturedAt!==expected.importedAt ||
      correctionState(active).revision!==expected.effectiveRevision || JSON.stringify(active.focus)!==JSON.stringify(expected.focus))
      throw new CharacterError("A build ou o foco mudou. Consulte a árvore antes de enviar outro plano.");
    active.passivePlan=passivePlanRecord.parse(plan);
    return {result:active.passivePlan,save:true};
  });
}

export async function readGearPlan(profileId:string,effectiveRevision:string) {
  const active=activeProfile(await currentState());
  if(!active?.reference || active.id!==profileId || correctionState(active).revision!==effectiveRevision)
    throw new CharacterError("A revisão mudou. Consulte o equipamento novamente.");
  return {focus:active.focus,plan:active.gearPlan?.effectiveRevision===effectiveRevision ? active.gearPlan : undefined};
}

export async function saveGearPlan(expected:Awaited<ReturnType<typeof analysisAccess>>,input:unknown,remoteProfile?:string) {
  const {revision,strategy,gear}=gearPlanInput.parse(input);
  if(revision!==expected.revision) throw new CharacterError("A análise mudou. Consulte a build novamente.");
  for(const item of gear) {
    try { checkSecrets(item.upgrade); checkSecrets(item.reason); }
    catch { throw new CharacterError("Remova as credenciais antes de enviar sugestões."); }
  }
  return change(state=>{
    const active=activeProfile(state);
    if(!active || state.gearGrant!==active.id || (remoteProfile ? remoteProfile!==active.id : state.analysisRevision!==revision))
      throw new CharacterError("Autorize Sugestões de equipamento para este perfil em Ajustes.");
    if(active.id!==expected.profileId || active.reference?.capturedAt!==expected.importedAt ||
      correctionState(active).revision!==expected.effectiveRevision || JSON.stringify(active.focus)!==JSON.stringify(expected.focus))
      throw new CharacterError("A build ou a referência mudou. Consulte o equipamento novamente.");
    const build=effectiveBuild(active);
    const targets=compareGear(build,active.focus);
    const allowed=strategy==="focus"?targets.filter(t=>t.status!=="ambiguous").map(t=>t.slot):prioritySlots(build,targets);
    if(!allowed.length || gear.some(({slot})=>!allowed.includes(slot)) || new Set(gear.map(item=>item.slot)).size!==gear.length)
      throw new CharacterError("Use cada espaço uma vez. Para seguir o foco, escolha alvos inequívocos da etapa atual.");
    const id=randomUUID();
    active.gearPlan={id,effectiveRevision:expected.effectiveRevision,strategy,gear};
    return {result:{saved:true,count:gear.length,strategy},save:true};
  });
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
    const build=effectiveBuild(active);
    const tree=build.trees.find(tree=>tree.id===build.active.treeId&&tree.version==="1_0");
    if (report.passives.some(item=>tree?.nodes.includes(item.nodeId)))
      throw new CharacterError("A análise inclui passivas que já estão alocadas.");
    active.recommendations={...report,importedAt:active.reference.capturedAt,createdAt:new Date().toISOString()};
    return { result:active.recommendations,save:true };
  });
}

function putImport(active:z.infer<typeof profile>, input:string, now:string, art?:PobArt) {
  try {
    if(Buffer.byteLength(input)>POB_INPUT_BYTES) throw new Error();
    const build=parsePob(input);
    let passivePlan:PassivePlan|undefined;
    if(active.passivePlan && active.buildInput) {
      const previousBuild=parsePob(active.buildInput);
      const target=build.trees.find(tree=>tree.id===build.active.treeId);
      if(target?.version==="1_0" && previousBuild.className===build.className && previousBuild.ascendancy===build.ascendancy)
        passivePlan=retainPassivePlan(active.passivePlan,allocations(target),now,target);
    }
    const equipment=effectiveEquipment(build);
    const previous=active.corrections;
    const next={...emptyCorrections(randomUUID(),randomUUID()),character:identityKey(active.pobCharacter??active.label)};
    if (previous) reconcile(build,previous,next,now,randomUUID());
    if(previous?.character && previous.character!==next.character) {
      // Do not silently mix another character into the current timeline.
      if(active.ledger?.length || active.history?.length || active.upgrades?.length || active.collection?.length)
        throw new CharacterError("Para outro personagem, crie um perfil separado ou limpe o histórico e os itens salvos.");
    } else if(active.reference && active.buildInput && (active.retention??5)>0) {
      const old=effectiveBuild(active);
      const entry={at:active.reference.capturedAt,id:randomUUID(),level:old.level,input:buildSnapshotCode(old)};
      let bytes=0;
      active.history=[entry,...active.history??[]].filter(row=>(bytes+=row.input.length)<=POB_INPUT_BYTES).slice(0,active.retention??5);
    }
    active.reference={source:"pob",capturedAt:now,sheet:prepareSheet(build,{importedAt:now}).markdown,equipment};
    active.buildInput=buildSnapshotCode(build);
    active.artwork=art;
    active.corrections=next;
    active.recommendations=undefined;
    active.gearPlan=undefined;
    active.passivePlan=passivePlan;
  } catch(error) {
    if(error instanceof CharacterError) throw error;
    throw new CharacterError("Use um arquivo XML ou código do PoB2 de até 1 MiB, sem credenciais.");
  }
}

// Resolved only by the desktop bridge. Never put CDN URLs in MCP results.
export async function readArtwork(profileId:string,revision:string) {
  const active=activeProfile(await currentState());
  if(!active?.reference || active.id!==profileId || correctionState(active).revision!==revision)
    throw new CharacterError("A revisão do equipamento mudou.");
  const enabled=active.imagesEnabled!==false;
  if(!enabled) return {enabled,records:[]};
  if(active.artwork?.length || !active.pobCharacter || !active.buildInput)
    return {enabled,records:active.artwork??[]};
  const ids=new Set<string>();
  for(const {item} of inspectableItems(effectiveBuild(active))) {
    if(!item) continue;
    const id=itemUniqueId(item.raw);
    if(id) ids.add(id);
  }
  return {enabled,records:await previousPobArt(active.pobCharacter,ids)};
}

export async function readLedger(profileId:string,revision:string,viaMcp=false){
  const active=activeProfile(await currentState());
  if(!active?.reference||active.id!==profileId||correctionState(active).revision!==revision)
    throw new CharacterError("A revisão mudou. Reabra a economia.");
  if(viaMcp&&!active.shareLedger)throw new CharacterError("Autorize a leitura dos saldos em Economia.");
  return {entries:active.ledger??[],shared:!!active.shareLedger};
}

export async function readCollection(profileId:string,revision:string) {
  const active=activeProfile(await currentState());
  if(!active?.reference || active.id!==profileId || correctionState(active).revision!==revision)
    throw new CharacterError("A revisão mudou. Abra a coleção novamente.");
  return active.collection??[];
}

export async function readCollectionCommand(value:unknown){
  const scope=z.strictObject({action:z.literal("collection.list"),...historyScope}).parse(value);
  return {ok:true,items:await readCollection(scope.profileId,scope.effectiveRevision)};
}

export async function readHistory(profileId:string,revision:string) {
  const active=activeProfile(await currentState());
  if(!active?.reference || active.id!==profileId || correctionState(active).revision!==revision)
    throw new CharacterError("A revisão mudou. Consulte o histórico novamente.");
  return {retention:active.retention??5,entries:active.history??[],upgrades:active.upgrades??[],focus:active.focus};
}

// Desktop calculation only. The raw snapshot is deliberately absent from UI and MCP views.
export async function readBuildSnapshot(profileId:string, importedAt?:string, effectiveRevision?:string) {
  const active=activeProfile(await currentState());
  if(!active || active.id!==profileId) throw new CharacterError("Selecione o personagem antes de analisar a build.");
  if(!active.buildInput || !active.reference)
    throw new CharacterError("Atualize pelo PoB2 ou importe a build novamente para ativar a análise.");
  const edits=correctionState(active);
  if(importedAt && importedAt!==active.reference.capturedAt || effectiveRevision && effectiveRevision!==edits.revision)
    throw new CharacterError("A build foi atualizada. Reavalie a referência antes de comparar.");
  const build=effectiveBuild(active);
  return { input:build.original, importedAt:active.reference.capturedAt, effectiveRevision:edits.revision,
    extendedCharms:inspectableItems(build).filter(entry=>/^Charm [4-6]$/.test(entry.slot??"")).map(entry=>entry.slot!),
    corrected:edits.active.map(entry=>entry.target) };
}

function authorizedProfile(state:State, remoteProfile?:string) {
  const active=activeProfile(state);
  if (!active || !(remoteProfile ? remoteProfile===active.id : state.analysisRevision) || !active.buildInput)
    throw new CharacterError("Ative o MCP no perfil e importe a build antes de consultar.");
  return active;
}

export async function inspectBuildItems(input:{revision?:string;key?:string;offset?:number}, remoteProfile?:string) {
  const active=authorizedProfile(await currentState(),remoteProfile);
  const {revision,reference,active:edits}=correctionState(active);
  if (input.revision&&input.revision!==revision) throw new CharacterError("A revisão mudou. Consulte os itens novamente.");
  const build=effectiveBuild(active);
  const entries=inspectableItems(build);
  const describe=({item,...entry}:typeof entries[number])=>({
    ...entry,source:edits.some(edit=>targetKey(edit.target)===entry.key) ? "companion_correction" : "pob_snapshot",
    category:entry.nodeId===null ? "gear" : itemFacts(item?.raw??"").base?.endsWith(" Charm") ? "charm" : "jewel",
    name:item ? gameName(itemFacts(item.raw).name) : null,
  });
  if(input.key) {
    const entry=entries.find(entry=>entry.key===input.key);
    if(!entry) throw new CharacterError("Item não disponível no conjunto ativo.");
    const unsupported=/^Charm [4-6]$/.test(entry.slot??"");
    return {revision,reference,entry:describe(entry),runeSlots:installedRunes(build,entry.slot),
      calculationStatus:unsupported?"unmodelled":"unknown",details:entry.item ? itemDetails(entry.item) : null};
  }
  const offset=input.offset??0;
  const page=entries.slice(offset,offset+32);
  const slots=build.itemSets.find(set=>set.id===build.active.itemSetId)?.slots.filter(slot=>
    isGearSlot(slot.name)&&(!slot.weaponSet||slot.weaponSet===build.active.weaponSet))??[];
  const itemIds=new Set(build.items.map(item=>item.id));
  const armour=slots.find(slot=>slot.name==="Body Armour");
  return {revision,reference,context:{itemSetId:build.active.itemSetId,weaponSet:build.active.weaponSet,treeId:build.active.treeId},
    importedAt:active.reference?.capturedAt,total:entries.length,offset,nextOffset:offset+page.length<entries.length?offset+page.length:null,
    items:page.map(describe),emptySlots:slots.filter(slot=>!slot.itemId).map(slot=>slot.name),
    unresolvedSlots:slots.filter(slot=>slot.itemId&&!itemIds.has(slot.itemId)).map(slot=>slot.name),
    bodyArmour:!armour?"not_in_active_snapshot":!armour.itemId?"empty":itemIds.has(armour.itemId)?"equipped":"missing_item"};
}

export async function buildChangesForMcp(remoteProfile?:string) {
  const state=await currentState();
  const edits=correctionState(authorizedProfile(state,remoteProfile));
  const {pending,history,review,...view}=changesView(edits);
  if (remoteProfile) return {reference:view.reference,revision:view.revision,active:view.active,canPropose:false};
  return {...view,canPropose:!remoteProfile&&!!state.editingGrant,
    review:review.slice(0,12).map(entry=>({...entry,description:entry.description.slice(0,180)})),
    pending:pending ? {id:pending.id,at:pending.at,revision:pending.revision,count:pending.changes.length} : null,
    history:history.slice(0,8).map(entry=>({...entry,count:entry.changes.length,
      changes:entry.changes.slice(0,8).map(change=>({...change,before:change.before.slice(0,180),after:change.after.slice(0,180)}))})),
    truncated:review.length>12 || review.some(entry=>entry.description.length>180) || history.length>8 || history.slice(0,8).some(entry=>entry.changes.length>8||
      entry.changes.slice(0,8).some(change=>change.before.length>180||change.after.length>180))};
}

export async function localBuildChanges() {
  const state=await currentState();
  const active=activeProfile(state);
  if (!active?.buildInput) return {ok:true,profileId:active?.id??null,view:null};
  const edits=correctionState(active);
  return {ok:true,profileId:active.id,view:{...changesView(edits,edits.pending?parsePob(active.buildInput):undefined),
    canApprove:!!state.editingGrant&&edits.pending?.grant===state.editingGrant&&edits.pending.revision===edits.revision}};
}

const undoInput=z.strictObject({revision:uuid,requestId:uuid,changeId:uuid});
export async function proposeBuildChange(input:unknown, kind:"edit"|"undo", preview=false) {
  const request=kind==="edit"?changesInput.parse(input):undoInput.parse(input);
  if(Buffer.byteLength(JSON.stringify(request))>48*1024)
    throw new CharacterError("Divida a proposta em lotes menores, de até 48 KiB.");
  return change(state=>{
    const active=authorizedProfile(state);
    if (!state.editingGrant) throw new CharacterError("Habilite as propostas de correção no MCP local.");
    const edits=correctionState(active);
    if (edits.revision!==request.revision) throw new CharacterError("A revisão da build mudou. Consulte o estado novamente.");
    if (edits.pending || edits.history.some(entry=>entry.id===request.requestId))
      throw new CharacterError("Já existe uma proposta pendente ou este envio já foi processado.");
    if ("changes" in request && request.changes.some(change=>edits.review.some(entry=>targetKey(entry.patch.target)===targetKey(change.target))))
      throw new CharacterError("Decida primeiro se quer manter a correção anterior para esse slot ou nó.");
    let changes;
    try {
      const source=parsePob(active.buildInput!);
      changes="changes" in request ? planChanges(source,edits.active,request.changes) : reverseChanges(source,edits,request.changeId);
    } catch(error) { throw new CharacterError(error instanceof Error ? error.message : "Alteração inválida."); }
    if (!preview) {
      edits.pending={id:request.requestId,at:new Date().toISOString(),reference:edits.reference,revision:edits.revision,
        grant:state.editingGrant,kind,related:"changeId" in request?request.changeId:undefined,changes};
      active.corrections=edits;
    }
    return {save:!preview,result:{revision:edits.revision,requestId:request.requestId,status:preview?"preview":"awaiting_local_approval",
      changes:changes.map(({target,beforeLabel,afterLabel})=>({target,before:beforeLabel.slice(0,280),after:afterLabel.slice(0,280)}))}};
  });
}

type CorrectionAction=Extract<z.infer<typeof inputSchema>,{action:"buildApprove"|"buildReject"|"buildUndo"|"buildRestore"|"buildReconcile"}>;
function localCorrection(state:State, active:Profile, input:CorrectionAction, now:string) {
  const edits=correctionState(active);
  if(edits.revision!==input.revision) throw new CharacterError("A build mudou. Confira a revisão antes de continuar.");
  const source=parsePob(active.buildInput??"");
  const prior=edits.revision;
  const pending=edits.pending;
  let update;
  let kind:"edit"|"undo"|"restore"|"reconcile";
  let origin:"local_mcp"|"companion"="companion";
  let status:"approved"|"rejected"="approved";
  let recordId:string=randomUUID();
  let related:string|undefined;
  if(input.action==="buildApprove"||input.action==="buildReject") {
    if(!pending || pending.id!==input.id) throw new CharacterError("Proposta não encontrada.");
    if(input.action==="buildApprove"&&(!state.editingGrant || pending.grant!==state.editingGrant ||
      pending.revision!==edits.revision || pending.reference!==edits.reference))
      throw new CharacterError("A proposta expirou ou a autorização foi revogada. Rejeite e solicite outra.");
    update=pending.changes;
    origin="local_mcp";
    recordId=pending.id;
    kind=pending.kind;
    related=pending.related;
    status=input.action==="buildReject"?"rejected":"approved";
    delete edits.pending;
  } else if(input.action==="buildReconcile") {
    const review=edits.review.find(entry=>targetKey(entry.patch.target)===input.target);
    if(!review || (input.keep && review.status!=="compatible")) throw new CharacterError("Revise o conflito no snapshot atual.");
    update=input.keep ? planChanges(source,edits.active,[review.patch]) : [{
      target:review.patch.target,before:review.patch,after:null,beforeLabel:itemSummary(review.patch.raw??""),afterLabel:"Referência atual",
    }];
    edits.review=edits.review.filter(entry=>entry!==review);
    kind="reconcile";
    status=input.keep?"approved":"rejected";
  } else if(input.action==="buildUndo") {
    update=reverseChanges(source,edits,input.id);
    related=input.id;
    kind="undo";
  } else {
    update=restoreChanges(source,edits);
    if(!update.length) throw new CharacterError("Não há correções ativas para restaurar.");
    kind="restore";
  }
  if (status==="approved") {
    edits.active=applyTransitions(edits.active,update);
    if(edits.active.length+edits.review.length>32) throw new CharacterError("Revise correções antigas antes de adicionar outras.");
    materializeCorrections(source,edits.active);
    edits.revision=randomUUID();
    active.recommendations=undefined;
    active.gearPlan=undefined;
    active.passivePlan=undefined;
    if (state.analysisRevision) state.analysisRevision=randomUUID();
  }
  remember(edits,{id:recordId,at:now,reference:edits.reference,previous:prior,next:edits.revision,origin,status,kind,related,changes:update});
  active.corrections=edits;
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
        state.editingGrant=undefined;
        state.refreshGrant=undefined;
        state.passivePlanEnabled=false;
        state.gearGrant=undefined;
        break;
      }
      case "characterSelect":
        if(!state.profiles.some(p=>p.id===input.id)) throw new CharacterError("Perfil não encontrado.");
        if(state.activeId!==input.id) {
          state.accessEnabled=false;
          state.analysisRevision=undefined;
          state.editingGrant=undefined;
          state.refreshGrant=undefined;
          state.passivePlanEnabled=false;
          state.gearGrant=undefined;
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
          state.editingGrant=undefined;
          state.refreshGrant=undefined;
          state.passivePlanEnabled=false;
          state.gearGrant=undefined;
        }
        return {result:ui(state,{notice:"Perfil excluído do Companion."}),save:true};
      }
      case "characterAccess":
        if(input.enabled && !state.activeId) throw new CharacterError("Selecione um personagem antes de liberar acesso.");
        state.accessEnabled=input.enabled;
        state.analysisRevision=input.enabled ? randomUUID() : undefined;
        if (!input.enabled) {
          state.editingGrant=undefined;
          state.refreshGrant=undefined;
          state.passivePlanEnabled=false;
          state.gearGrant=undefined;
        }
        break;
      case "characterEditsAccess":
        if(input.enabled && !state.analysisRevision) throw new CharacterError("Ative o acesso MCP local primeiro.");
        state.editingGrant=input.enabled ? state.editingGrant??randomUUID() : undefined;
        break;
      case "characterRefreshAccess":
        if(input.enabled && !state.activeId) throw new CharacterError("Selecione um personagem antes de liberar acesso.");
        state.refreshGrant=input.enabled ? state.refreshGrant??randomUUID() : undefined;
        break;
      case "characterPassivePlanAccess":
        if(input.enabled && !state.activeId) throw new CharacterError("Selecione um personagem antes de autorizar sugestões.");
        state.passivePlanEnabled=input.enabled;
        break;
      default: {
        const active=activeProfile(state);
        if(!active || active.id!==input.profileId) throw new CharacterError("Selecione o personagem correto antes de atualizar a ficha.");
        if("effectiveRevision" in input && (!active.reference || input.effectiveRevision!==correctionState(active).revision))
          throw new CharacterError("O perfil ou a revisão mudou.");
        switch(input.action) {
          case "build.artPreference": active.imagesEnabled=input.enabled; break;
          case "characterGearPlanAccess":
            state.gearGrant=input.enabled?active.id:undefined;
            break;
          case "characterClearGearPlan":
            if(active.gearPlan?.id!==input.id) throw new CharacterError("As sugestões mudaram. Confira o equipamento novamente.");
            active.gearPlan=undefined;
            break;
          case "ledger.share":active.shareLedger=input.enabled;break;
          case "ledger.remove":active.ledger=active.ledger?.filter(e=>e.id!==input.id);break;
          case "ledger.add":{
            const entry=input.entry;
            try {checkSecrets(entry.league);checkSecrets(entry.farm??"");}
            catch {throw new CharacterError("Use apenas nomes de liga e farm.");}
            if(entry.kind==="farm"&&(!entry.minutes||!entry.farm))throw new CharacterError("Informe o farm e a duração.");
            if((active.ledger?.length??0)>=500)throw new CharacterError("Limite de 500 registros. Remova um lançamento antigo.");
            active.ledger=[...active.ledger??[],{...entry,id:randomUUID(),at:now}];
            break;
          }
          case "collection.add": {
            const raw=input.raw.trim().replace(/\r\n/g,"\n");
            const {id,label}=buildCandidate(raw,now);
            const {slot,price,trade}=input;
            let valid=false;
            try { valid=isGearSlot(slot)&&compatibleItem(itemFacts(raw),slot); } catch { /* incompatible */ }
            if(!valid) throw new CharacterError("Confira a base do item e escolha um espaço compatível.");
            const list=active.collection??[];
            if(list.some(i=>i.raw===raw&&i.slot===slot)) throw new CharacterError("Esse item já está na coleção para este espaço.");
            if(list.length>=24) throw new CharacterError("Coleção cheia. Remova um dos 24 itens.");
            active.collection=[{id,label,raw,slot,price,trade,at:now,favorite:false},...list];
            break;
          }
          case "collection.price": {
            const item=active.collection?.find(i=>i.id===input.id);
            if(!item) throw new CharacterError("Item removido da coleção.");
            item.price=input.price;
            item.at=now;
            break;
          }
          case "collection.favorite": {
            const item=active.collection?.find(i=>i.id===input.id);
            if(!item) throw new CharacterError("Item removido da coleção.");
            item.favorite=input.favorite;
            break;
          }
          case "collection.remove": active.collection=active.collection?.filter(i=>i.id!==input.id); break;
          case "history.clear": active.history=[]; break;
          case "history.retention":
            active.retention=input.count;
            active.history=active.history?.slice(0,input.count);
            break;
          case "history.remove": active.upgrades=active.upgrades?.filter(entry=>entry.id!==input.id); break;
          case "history.save": {
            const candidate=buildCandidate(input.raw,now);
            if(!isGearSlot(input.slot) || !active.reference) throw new CharacterError("Confira o item e o espaço selecionado.");
            const list=active.upgrades??[];
            if(list.length>=12) throw new CharacterError("Remova um dos 12 itens salvos.");
            if(list.some(entry=>entry.raw===input.raw && entry.slot===input.slot && entry.skillKey===input.skillKey))
              throw new CharacterError("Item já salvo para esta habilidade.");
            active.upgrades=[{at:now,id:candidate.id,label:candidate.label,importedAt:active.reference.capturedAt,
              revision:input.effectiveRevision,skill:input.skill,skillKey:input.skillKey,raw:input.raw,slot:input.slot},...list];
            break;
          }
          case "buildApprove": case "buildReject": case "buildUndo": case "buildRestore": case "buildReconcile":
            try { localCorrection(state,active,input,now); }
            catch(error) { throw new CharacterError(error instanceof Error ? error.message : "Não foi possível concluir a correção."); }
            break;
          case "characterSetFocus":
            try { active.focus=parseBuildFocus(input.text,input.label,input.choice); }
            catch { throw new CharacterError("Use um arquivo .build compatível ou um código ou XML do PoB2 válido, sem credenciais."); }
            active.recommendations=undefined;
            active.gearPlan=undefined;
            active.passivePlan=undefined;
            break;
          case "characterClearFocus":
            active.focus=undefined;
            active.recommendations=undefined;
            active.gearPlan=undefined;
            active.passivePlan=undefined;
            break;
          case "characterClearPassivePlan": active.passivePlan=undefined; break;
          case "characterImport": putImport(active,input.text,now); break;
          case "characterPobLink":
            if(identityKey(active.pobCharacter??active.label)!==identityKey(input.name)) {
              state.gearGrant=undefined;
              active.gearPlan=undefined;
              state.editingGrant=undefined;
              state.refreshGrant=undefined;
              active.passivePlan=undefined;
            }
            active.pobCharacter=input.name;
            break;
          case "characterPobImport":
            if(input.expected && input.expected!==correctionState(active).revision)
              throw new CharacterError("A build mudou durante a importação. Atualização descartada.");
            if(active.pobCharacter!==input.name) throw new CharacterError("O vínculo com o personagem do PoB2 mudou.");
            putImport(active,input.text,now,input.art);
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
    return { game:"PoE2",access:"granted",character:active ? effectiveView(active) : null };
  } catch {
    return { game:"PoE2",access:"unavailable",character:null };
  }
}
