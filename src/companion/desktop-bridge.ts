import {focusChoice,previewFocus} from "./build-focus";
import {plan,planSchema} from "./budget";
import {getMarketLeagues} from "../domain/economy/exchange";
import {leagueName} from "./ledger";
import { equipment, catalog } from "./inspection";
import { artworkRequest } from "./item-art";
import { buildHistory } from "./history";
import { CharacterError, readCollectionCommand, characterCommand, currentRecommendation, localBuildChanges } from "./character-state";
import { join } from "node:path";
import { z } from "zod";
import { pobName, PobLinkError, refreshFromPob } from "./pob-link";
import { backgroundExecutable, installBackgroundPob, refreshManagedPob } from "./pob-install";
import { desktopBuildCommand } from "./build-analysis";
import { linkedBuild } from "./character-state";
import { readLinkedXml } from "./linked-xml";

const limit = 12 * 1024 * 1024;
const linkAsset=join(__dirname,"pob","regexile-link.lua");

// Only a managed import keeps its private input pipe open after the request.
// Closing it aborts this one worker, even if the host exits unexpectedly.
const cancellable=process.argv[2]==="--cancellable";
const cancellation=new AbortController();
if(process.platform==="linux") process.on("SIGTERM",()=>cancellation.abort());
async function request() {
  if(cancellable) return new Promise<string>((resolve,reject)=>{
    let text="";
    const cancel=()=>{
      cancellation.abort();
      reject(new PobLinkError("Atualização do PoB2 cancelada."));
    };
    process.stdin.setEncoding("utf8");
    process.stdin.once("end",cancel).once("error",cancel);
    process.stdin.on("data",(chunk:string)=>{
      text+=chunk;
      if(text.length>4096) return cancel();
      if(text.endsWith("\n")) resolve(text);
    });
  });
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes > limit) throw new Error("Request size");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function main() {
  const input=JSON.parse(await request()) as {action?:string};
  if(cancellable && input.action!=="pobManagedRefresh") throw new Error("Invalid import action");
  if (input.action==="reloadLinkedXml" && process.platform==="linux") {
    const {profileId}=z.strictObject({action:z.literal("reloadLinkedXml"),profileId:z.uuid()}).parse(input);
    const {path,revision}=await linkedBuild(profileId);
    return characterCommand({action:"characterImport",profileId,linkedXml:path,expected:revision,text:await readLinkedXml(path)});
  }
  if(input?.action==="build.equipment") return equipment(input);
  if(input?.action==="build.art" || input?.action==="build.artLookup") return artworkRequest(input);
  if(input?.action==="focus.preview"){
    const s=z.object({text:z.string().max(1024*1024),choice:focusChoice}).parse(input);
    try{return {ok:true,...previewFocus(s.text,s.choice)};}
    catch{throw new CharacterError("Confira o código ou arquivo, a etapa e a versão da árvore (1.0).");}
  }
  if(input?.action==="market.leagues"){
    const leagues=(await getMarketLeagues()).filter(name=>leagueName.safeParse(name).success);
    return {ok:true,leagues};
  }
  if(input?.action==="budget.plan"){
    const s=z.object({profileId:z.uuid(),effectiveRevision:z.uuid(),skillKey:z.string().max(128).optional(),plan:planSchema}).parse(input);
    return {ok:true,...await plan(s,s.plan,s.skillKey,AbortSignal.timeout(148000))};
  }
  if(input?.action==="collection.list") return readCollectionCommand(input);
  if(input?.action==="build.history") return buildHistory(input);
  if(input?.action==="mcp.catalog") return catalog();
  if(input?.action==="recommendations.read") return {ok:true,...await currentRecommendation()};
  if(input?.action==="corrections.status") return localBuildChanges();
  if(input?.action==="characterState")
    return {...await characterCommand(input),pobConfigured:process.platform==="linux" || !!await backgroundExecutable()};
  if(input?.action==="pobInstall") {
    const {exe}=z.strictObject({action:z.literal("pobInstall"),exe:z.string().min(1).max(2048)}).parse(input);
    await installBackgroundPob(exe,linkAsset);
    return {...await characterCommand({action:"characterState"}),pobConfigured:true,pobNotice:"PoB2 conectado. Você já pode atualizar."};
  }
  if(input?.action==="pobManagedRefresh") {
    const {profileId}=z.strictObject({action:z.literal("pobManagedRefresh"),profileId:z.uuid()}).parse(input);
    const state=await characterCommand({action:"characterState"});
    if(state.active?.id!==profileId) throw new CharacterError("Selecione o personagem antes de atualizar.");
    const name=pobName.safeParse(state.active.pobCharacter??state.active.label);
    if(!name.success) throw new CharacterError("Informe o nome exato do personagem na seção PoB2.");
    const result=await refreshManagedPob(name.data,{interactive:true,signal:cancellation.signal});
    if(cancellation.signal.aborted) throw new PobLinkError("Atualização do PoB2 cancelada.");
    if(!state.active.pobCharacter) {
      const latest=await characterCommand({action:"characterState"});
      if(latest.active?.id!==profileId || (latest.active.pobCharacter && latest.active.pobCharacter!==name.data))
        throw new CharacterError("O vínculo com o personagem do PoB2 mudou.");
      if(!latest.active.pobCharacter) await characterCommand({action:"characterPobLink",profileId,name:name.data});
    }
    return {...await characterCommand({action:"characterPobImport",profileId,name:name.data,expected:state.active.effectiveRevision,text:result.code,art:result.art}),pobConfigured:true};
  }
  if(input?.action==="pobRefresh") {
    const {profileId}=z.strictObject({action:z.literal("pobRefresh"),profileId:z.uuid()}).parse(input);
    const state=await characterCommand({action:"characterState"});
    if(state.active?.id!==profileId || !state.active.pobCharacter)
      throw new CharacterError("Vincule o nome exato do personagem antes de atualizar.");
    const selected=state.active.pobCharacter;
    const result=await refreshFromPob(selected);
    return {...await characterCommand({action:"characterPobImport",profileId,name:selected,expected:state.active.effectiveRevision,text:result.code,art:result.art}),
      pobNotice:"Referência atualizada pelo PoB2."};
  }
  if(input?.action==="build.analysis" || input?.action==="build.compare" || input?.action==="build.tree")
    return desktopBuildCommand(input);
  return characterCommand(input);
}

main().then(
  result => process.stdout.write(JSON.stringify(result)),
  error => process.stdout.write(JSON.stringify({
    ok: false,
    message: error instanceof CharacterError || error instanceof PobLinkError ? error.message :
      "Não foi possível abrir o estado local. Confira o perfil e as permissões da pasta.",
  })),
).finally(()=>{ if(cancellable) process.stdin.destroy(); });
