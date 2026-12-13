import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { lstat, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { POB_INPUT_BYTES } from "../domain/pob/xml";

export const pobName = z.string().trim().regex(/^[a-zA-Z0-9_]{1,48}$/);
const key = z.string().regex(/^[a-f0-9]{64}$/);
const rendezvous = z.strictObject({version:z.literal(1),port:z.number().int().min(1024).max(65535),
  key,expires:z.number().int()});
const messages = {
  "unsupported-name":"Confira o nome exato do personagem no jogo.",
  "sign-in":"Entre com sua conta no PoB2 e tente novamente.",
  "lookup-failed":"O PoB2 não conseguiu buscar o personagem. Confira o nome, a conta e a conexão.",
  "wrong-character":"O PoB2 retornou outro personagem. A referência anterior foi preservada.",
  "export-failed":"O PoB2 não conseguiu montar a build. Confira a versão da ponte.",
} as const;
const incoming = z.union([
  z.strictObject({error:z.enum(["unsupported-name","sign-in","lookup-failed","wrong-character","export-failed"])}),
  z.strictObject({name:pobName,league:z.string().min(1).max(100),code:z.string().min(1)
    .max(POB_INPUT_BYTES).regex(/^[A-Za-z0-9_-]+={0,2}$/)}),
]);

export class PobLinkError extends Error {}

async function findDirectory() {
  const local=process.env.LOCALAPPDATA;
  if (!local || !isAbsolute(local) || /^[\\/]{2}/.test(local)) throw new PobLinkError("Perfil Windows indisponível.");
  const app=join(local,"Regexile");
  const folder=join(app,"Companion");
  for (const directory of [app,folder]) {
    await mkdir(directory,{mode:0o700}).catch((error:NodeJS.ErrnoException)=>{
      if(error.code!=="EEXIST") throw error;
    });
    if (!(await lstat(directory)).isDirectory()) throw new PobLinkError("Pasta do Companion indisponível.");
  }
  return folder;
}

async function parseReply(request:IncomingMessage) {
  let size=0;
  const chunks:Buffer[]=[];
  for await (const chunk of request) {
    size+=chunk.length;
    if (size>POB_INPUT_BYTES+512) throw new PobLinkError("A build do PoB2 excede o limite local.");
    chunks.push(chunk);
  }
  return incoming.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
}

type Snapshot = { name:string; league:string; code:string };
export async function refreshFromPob(name:string, timeoutMs=30_000):Promise<Snapshot> {
  const character=pobName.parse(name);
  const directory=await findDirectory();
  const ticket=join(directory,"pob-request.json");
  const secret=randomBytes(32).toString("hex");
  let fail:(error:unknown)=>void=()=>{};
  let finish:(value:Snapshot)=>void=()=>{};
  const answer=new Promise<Snapshot>((resolve,reject)=>{ finish=resolve; fail=reject; });
  void answer.catch(()=>{}); // The server can fail before the rendezvous is published.
  let host="", claimed=false, replied=false;
  const server=createServer((request:IncomingMessage,response:ServerResponse)=>{
    response.setHeader("Cache-Control","no-store");
    if(request.headers.host!==host || request.headers.origin || request.headers.authorization!=="Bearer "+secret) {
      response.writeHead(403).end();
      return;
    }
    if(request.method==="GET" && request.url==="/request" && !claimed) {
      claimed=true;
      response.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({version:1,name:character}));
      return;
    }
    if(request.method!=="POST" || request.url!=="/reply" || !claimed || replied) {
      response.writeHead(404).end();
      return;
    }
    replied=true;
    void parseReply(request).then(result=>{
      response.writeHead(204).end();
      if("error" in result) fail(new PobLinkError(messages[result.error]));
      else if(result.name!==character) fail(new PobLinkError(messages["wrong-character"]));
      else finish(result);
    }).catch(error=>{
      if(!response.destroyed) response.writeHead(400).end();
      fail(error instanceof PobLinkError ? error : new PobLinkError("A ponte retornou uma build inválida."));
    });
  });
  server.maxConnections=4;
  server.headersTimeout=4000;
  server.requestTimeout=8000;
  server.on("error",()=>fail(new PobLinkError("A conexão local com o PoB2 falhou.")));
  let timer:ReturnType<typeof setTimeout>|undefined;
  let published=false;
  try {
    await new Promise<void>((resolve,reject)=>{
      server.once("error",reject);
      server.listen(0,"127.0.0.1",resolve);
    });
    const address=server.address();
    if(!address || typeof address==="string") throw new Error("Missing loopback address");
    host="127.0.0.1:"+address.port;
    const record=rendezvous.parse({version:1,port:address.port,key:secret,expires:Math.ceil((Date.now()+timeoutMs)/1000)});
    // An abruptly closed process can leave an expired ticket. Inspect only
    // small regular files from the same installation before replacing one.
    const previous=await lstat(ticket).catch((e:NodeJS.ErrnoException)=>{if(e.code!=="ENOENT") throw e;});
    if(previous?.isFile() && previous.nlink===1 && previous.size<=512) {
      const parsed=rendezvous.safeParse(JSON.parse(await readFile(ticket,"utf8")));
      if(parsed.success && parsed.data.expires < Date.now()/1000) await unlink(ticket);
    }
    await writeFile(ticket,JSON.stringify(record),{flag:"wx",mode:0o600}).catch((error:NodeJS.ErrnoException)=>{
      if(error.code==="EEXIST") throw new PobLinkError("Já existe uma atualização do PoB2 em andamento.");
      throw error;
    });
    published=true;
    timer=setTimeout(()=>fail(new PobLinkError(claimed ?
      "O PoB2 demorou para concluir. A referência anterior foi preservada." :
      "Abra o PoB2 com a ponte instalada e tente novamente.")),timeoutMs);
    return await answer;
  } finally {
    if(timer) clearTimeout(timer);
    server.close();
    server.closeAllConnections();
    if(published) {
      const current=await readFile(ticket,"utf8").catch(()=>null);
      if(current?.includes(secret)) await unlink(ticket).catch(()=>{});
    }
  }
}
