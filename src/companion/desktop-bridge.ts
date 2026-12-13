import { CharacterError, characterCommand } from "./character-state";
import { join } from "node:path";
import { z } from "zod";
import { PobLinkError, refreshFromPob } from "./pob-link";
import { installPobLink } from "./pob-install";

const limit = 12 * 1024 * 1024;

async function main() {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes > limit) throw new Error("Request size");
    chunks.push(chunk);
  }
  const input=JSON.parse(Buffer.concat(chunks).toString("utf8")) as {action?:string};
  if(input?.action==="pobInstall") {
    const {exe}=z.strictObject({action:z.literal("pobInstall"),exe:z.string().min(1).max(2048)}).parse(input);
    await installPobLink(exe,join(__dirname,"pob","regexile-link.lua"));
    return {...await characterCommand({action:"characterState"}),pobNotice:"Ponte instalada. Reabra o PoB2 para ativá-la."};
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
