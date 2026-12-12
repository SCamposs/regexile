import { z } from "zod";
import { checkSecrets } from "../domain/pob/xml";
import { InputError, operate } from "./workbench";
import { publishSheet, revokeSheet, readSheet } from "./share";
import { runAssistant } from "./assistant";

const publish=z.strictObject({action:z.literal("publish"),sheet:z.string().min(1).max(32768),approved:z.literal(true)});
const local=z.strictObject({action:z.enum(["revoke","shared"])});

async function run() {
  const chunks:Buffer[]=[];
  let size=0;
  for await(const chunk of process.stdin){
    size+=chunk.length;
    if(size>12*1024*1024) throw new InputError("Solicitação local grande demais.");
    chunks.push(chunk);
  }
  const input=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if(input.action==="publish"){
    const {sheet}=publish.parse(input);
    checkSecrets(sheet);
    try { return { ok:true,path:await publishSheet(sheet),message:"Ficha disponível na pasta compartilhada e no MCP local." }; }
    catch { throw new InputError("Falha ao publicar. Confira a pasta Shared e preserve eventuais arquivos de terceiros."); }
  }
  if(input.action==="revoke" || input.action==="shared"){
    local.parse(input);
    try {
      if(input.action==="revoke") await revokeSheet();
      return {ok:true,shared:!!await readSheet(),message:"Compartilhamento local atualizado."};
    } catch { throw new InputError("Não consegui verificar a ficha publicada. Confira a pasta Shared."); }
  }
  if(["status","login","switch","logout","forget","ask"].includes(input.action)){
    if(input.action==="ask"){
      if(input.approved!==true) throw new InputError("Revise e confirme o envio primeiro.");
      checkSecrets(input.sheet);
      checkSecrets(input.question);
    }
    return runAssistant(input);
  }
  process.env.REGEXILE_ENGINE_TIMEOUT_MS ??= "60000";
  return operate(input);
}

run().then(result=>process.stdout.write(JSON.stringify(result))).catch(error=>{
  // Never echo untrusted files, request bodies, authentication details or paths.
  process.stdout.write(JSON.stringify({ok:false,message:error instanceof InputError ? error.message :
    "Não foi possível validar os dados. Confira a seleção, os limites e remova informações privadas."}));
});
