import { CharacterError, characterCommand, currentRecommendation, localBuildChanges } from "./character-state";
import { join } from "node:path";
import { z } from "zod";
import { pobName, PobLinkError, refreshFromPob } from "./pob-link";
import { backgroundExecutable, installBackgroundPob, refreshManagedPob } from "./pob-install";
import { desktopBuildCommand } from "./build-analysis";

const limit = 12 * 1024 * 1024;
const linkAsset=join(__dirname,"pob","regexile-link.lua");

async function main() {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes > limit) throw new Error("Request size");
    chunks.push(chunk);
  }
  const input=JSON.parse(Buffer.concat(chunks).toString("utf8")) as {action?:string};
  if(input?.action==="recommendations.read") return {ok:true,...await currentRecommendation()};
  if(input?.action==="corrections.status") return localBuildChanges();
  if(input?.action==="characterState")
    return {...await characterCommand(input),pobConfigured:!!await backgroundExecutable()};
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
    const result=await refreshManagedPob(name.data,{interactive:true});
    if(!state.active.pobCharacter) {
      const latest=await characterCommand({action:"characterState"});
      if(latest.active?.id!==profileId || (latest.active.pobCharacter && latest.active.pobCharacter!==name.data))
        throw new CharacterError("O vínculo com o personagem do PoB2 mudou.");
      if(!latest.active.pobCharacter) await characterCommand({action:"characterPobLink",profileId,name:name.data});
    }
    return {...await characterCommand({action:"characterPobImport",profileId,name:name.data,text:result.code}),pobConfigured:true};
  }
  if(input?.action==="pobRefresh") {
    const {profileId}=z.strictObject({action:z.literal("pobRefresh"),profileId:z.uuid()}).parse(input);
    const state=await characterCommand({action:"characterState"});
    if(state.active?.id!==profileId || !state.active.pobCharacter)
      throw new CharacterError("Vincule o nome exato do personagem antes de atualizar.");
    const selected=state.active.pobCharacter;
    const result=await refreshFromPob(selected);
    return {...await characterCommand({action:"characterPobImport",profileId,name:selected,text:result.code}),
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
);
