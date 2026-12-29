import { dataHome } from "./data-home";
import { randomBytes } from "node:crypto";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { lstat, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { POB_INPUT_BYTES } from "../domain/pob/xml";

export const pobName = z.string().trim().regex(/^[a-zA-Z0-9_]{1,48}$/);
const artLimit=96;
const dimension=z.int().min(1).max(4);
const itemId=z.string().regex(/^[\da-fA-F]{64}$/);
// Keep the CDN URL opaque. Never follow URLs from item text, credentials,
// other hosts, traversal paths, or arbitrary query parameters.
export const pobArtItem=z.strictObject({
  id:itemId,parentId:itemId.optional(),socket:z.int().min(0).max(31).optional(),
  socketBase:z.string().max(96).regex(/^[A-Za-z][A-Za-z0-9 '-]+$/).optional(),
  icon:z.string().max(1024).regex(/^https:\/\/web\.poecdn\.com\/(?:gen\/)?image\/(?:[\w./~+'()=!-]|%20|%27)+\.png(?:\?(?:w|h|scale)=\d(?:&(?:w|h|scale)=\d){0,2})?$/)
    .refine(url=>!url.includes("..")&&!url.includes("/./")&&!url.slice(8).includes("//")),
  w:dimension,h:dimension,
}).refine(item=>(item.parentId===undefined)===(item.socket===undefined) && item.parentId!==item.id &&
  (item.socketBase===undefined || item.parentId!==undefined));
export const pobArt=z.array(pobArtItem).max(artLimit);
export type PobArt=z.infer<typeof pobArt>;

export function cleanArt(raw:unknown):PobArt|undefined {
  if(!Array.isArray(raw)||raw.length>artLimit) return;
  const unique=new Map<string,PobArt[number]|null>();
  for(const item of raw) {
    const result=pobArtItem.safeParse(item);
    if(!result.success) continue;
    const {id,icon,w,h,parentId,socket}=result.data;
    const old=unique.get(id);
    if(old===undefined) unique.set(id,result.data);
    else if(old && (old.icon!==icon || old.w!==w || old.h!==h || old.parentId!==parentId || old.socket!==socket ||
      old.socketBase!==result.data.socketBase))
      unique.set(id,null);
  }
  const valid=[...unique.values()].filter(entry=>entry!==null);
  return valid.length ? valid : undefined;
}
const key = z.string().regex(/^[a-f0-9]{64}$/);
const rendezvous = z.strictObject({version:z.literal(1),port:z.number().int().min(1024).max(65535),
  key,expires:z.number().int()});
const messages = {
  "unsupported-name":"Confira o nome exato do personagem no jogo.",
  "sign-in":"O PoB2 não concluiu o login. Tente novamente e autorize a aba mais recente.",
  "login-expired":"A autorização expirou. Tente novamente em até 60 segundos.",
  "login-state":"A autorização corresponde a outra tentativa. Use apenas a aba mais recente.",
  "login-server":"O servidor não confirmou a sessão do PoB2. Tente novamente mais tarde.",
  "lookup-failed":"O PoB2 não conseguiu buscar o personagem. Confira o nome, a conta e a conexão.",
  "wrong-character":"O PoB2 retornou outro personagem. A referência anterior foi preservada.",
  "export-failed":"O PoB2 não conseguiu montar a build. Confira a versão da ponte.",
} as const;
const incoming = z.union([
  z.strictObject({error:z.enum(["unsupported-name","sign-in","login-expired","login-state","login-server","lookup-failed","wrong-character","export-failed"])}),
  z.strictObject({name:pobName,league:z.string().min(1).max(100),code:z.string().min(1)
    .max(POB_INPUT_BYTES).regex(/^[A-Za-z0-9_-]+={0,2}$/),art:z.unknown().optional()}),
]);

export class PobLinkError extends Error {}

export async function pobDirectory() {
  const local=dataHome();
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

async function parseReply(request:IncomingMessage, includeArt:boolean) {
  let size=0;
  const limit=POB_INPUT_BYTES+512+(includeArt ? 128*1024 : 0);
  const chunks:Buffer[]=[];
  for await (const chunk of request) {
    size+=chunk.length;
    if (size>limit) throw new PobLinkError("A build do PoB2 excede o limite local.");
    chunks.push(chunk);
  }
  const result=incoming.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  if("error" in result) return result;
  const {art:raw,...snapshot}=result;
  const art=includeArt ? cleanArt(raw) : undefined;
  return art ? {...snapshot,art} : snapshot;
}

type Snapshot = { name:string; league:string; code:string; art?:PobArt };
type Background = ({linux:true} | {linux?:false; executable:string}) & { helper:string; interactive?:boolean; signal?:AbortSignal; includeArt?:boolean };

async function openAuthorization(helper:string,address:string) {
  const url=new URL(address);
  const redirect=new URL(url.searchParams.get("redirect_uri")??"");
  if (url.origin!=="https://www.pathofexile.com" || url.pathname!=="/oauth/authorize" ||
    url.username || url.password || url.hash || url.searchParams.get("client_id")!=="pob" ||
    url.searchParams.get("response_type")!=="code" || url.searchParams.get("code_challenge_method")!=="S256" ||
    !/^[a-f0-9]{16}$/.test(url.searchParams.get("state")??"") ||
    !/^[A-Za-z0-9_-]{43}$/.test(url.searchParams.get("code_challenge")??"") ||
    !/^http:\/\/localhost:4908[234]\/?$/.test(redirect.href))
    throw new PobLinkError("O endereço de login retornado pelo PoB2 não foi reconhecido.");
  await new Promise<void>((resolve,reject)=>{
    execFile(process.platform==="linux"?"/usr/bin/gio":helper,process.platform==="linux"?["open",url.href]:["--open-authorization",url.href],{windowsHide:true,timeout:10_000},error=>{
      if(error) reject(new PobLinkError("Não foi possível abrir o endereço da GGG. Confira o navegador padrão."));
      else resolve();
    });
  });
}

export async function refreshFromPob(name:string, timeoutMs=30_000, background?:Background):Promise<Snapshot> {
  const character=pobName.parse(name);
  const includeArt=background?.includeArt===true;
  const directory=await pobDirectory();
  const ticket=join(directory,background ? "pob-background-request.json" : "pob-request.json");
  const secret=randomBytes(32).toString("hex");
  let fail:(error:unknown)=>void=()=>{};
  let finish:(value:Snapshot)=>void=()=>{};
  const answer=new Promise<Snapshot>((resolve,reject)=>{ finish=resolve; fail=reject; });
  void answer.catch(()=>{}); // The server can fail before the rendezvous is published.
  let host="", claimed=false, replied=false, authorizationOpened=false;
  const server=createServer((request:IncomingMessage,response:ServerResponse)=>{
    response.setHeader("Cache-Control","no-store");
    if(request.headers.host!==host || request.headers.origin || request.headers.authorization!=="Bearer "+secret) {
      response.writeHead(403).end();
      return;
    }
    if (background && request.method==="POST" && request.url==="/authorize" && claimed && !replied && !authorizationOpened) {
      authorizationOpened=true;
      if(background.interactive===false) {
        response.writeHead(403).end();
        fail(new PobLinkError("O PoB2 precisa entrar na conta. Use Atualizar e reavaliar no Companion e tente novamente pelo MCP."));
        return;
      }
      void readAuthorization(request).then(address=>openAuthorization(background.helper,address)).then(()=>{
        response.writeHead(204).end();
      }).catch(error=>{
        response.writeHead(400).end();
        fail(error instanceof PobLinkError ? error : new PobLinkError("Não foi possível abrir a autorização do PoB2 no navegador."));
      });
      return;
    }
    if(request.method==="GET" && request.url==="/request" && !claimed) {
      claimed=true;
      response.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({version:1,name:character,art:includeArt||undefined}));
      return;
    }
    if(request.method!=="POST" || request.url!=="/reply" || !claimed || replied) {
      response.writeHead(404).end();
      return;
    }
    replied=true;
    void parseReply(request,includeArt).then(result=>{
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
  let worker:ChildProcess|undefined;
  const cancel = () => fail(new PobLinkError("Atualização do PoB2 cancelada."));
  try {
    if(background?.signal?.aborted) throw new PobLinkError("Atualização do PoB2 cancelada.");
    background?.signal?.addEventListener("abort",cancel,{once:true});
    await new Promise<void>((resolve,reject)=>{
      server.once("error",reject);
      server.listen(0,"127.0.0.1",resolve);
    });
    const address=server.address();
    if(!address || typeof address==="string") throw new Error("Missing loopback address");
    host="127.0.0.1:"+address.port;
    const record=rendezvous.parse({version:1,port:address.port,key:secret,expires:Math.ceil((Date.now()+timeoutMs)/1000)});
    if (!background?.linux) {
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
    }
    if (background && !background.signal?.aborted) {
      worker=background.linux ? spawn("/usr/bin/python3",["-I",background.helper],{
        stdio:["pipe","ignore","ignore"],env:{NODE_ENV:"production",HOME:process.env.HOME,XDG_DATA_HOME:dataHome(),XDG_RUNTIME_DIR:process.env.XDG_RUNTIME_DIR,PATH:"/usr/bin:/bin",
          REGEXILE_POB_BACKGROUND:secret,REGEXILE_POB_PORT:String(address.port)},
      }) : spawn(background.helper,[background.executable,String(process.pid)],{
        windowsHide:true,stdio:"ignore",env:{...process.env,REGEXILE_POB_BACKGROUND:secret},
      });
      worker.once("error",()=>fail(new PobLinkError("O PoB2 não pôde iniciar em segundo plano.")));
      worker.once("exit",code=>{
        if(background.linux) {
          fail(new PobLinkError(code===3 ? "Há outra importação do PoB2 em andamento." :
            code===6 ? "Confira as permissões da pasta do PoB2." :
            "O PoB2 encerrou antes de responder. Verifique a instalação do Companion."));
          return;
        }
        if (code===null) return;
        fail(new PobLinkError(code===3 ? "Feche a janela do PoB2 para usar a atualização em segundo plano." : code===7 ?
          "O Windows impediu criar a área de trabalho privada do PoB2." : code===5 ?
          "O Windows impediu iniciar o executável selecionado do PoB2." : code===6 ?
          "O Windows impediu isolar o processo do PoB2." :
          "O PoB2 encerrou antes de responder. Confira se a instalação está atualizada e reconecte em Ajustes → PoB2."));
      });
    }
    timer=setTimeout(()=>fail(new PobLinkError(claimed ?
      "O PoB2 demorou para concluir. A referência anterior foi preservada." : background?.linux ?
      "O PoB2 não respondeu. Tente novamente pelo Companion." : background ?
      "A instalação do PoB2 não respondeu. Selecione o executável novamente em Ajustes → PoB2." :
      "Abra o PoB2 com a ponte instalada e tente novamente.")),timeoutMs);
    return await answer;
  } finally {
    background?.signal?.removeEventListener("abort",cancel);
    if(timer) clearTimeout(timer);
    if(background?.linux) worker?.stdin?.end();
    else worker?.kill();
    server.close();
    server.closeAllConnections();
    if(published) {
      const current=await readFile(ticket,"utf8").catch(()=>null);
      if(current?.includes(secret)) await unlink(ticket).catch(()=>{});
    }
  }
}

async function readAuthorization(request:IncomingMessage) {
  let size=0;
  const chunks:Buffer[]=[];
  for await (const chunk of request) {
    size+=chunk.length;
    if (size>1024) throw new PobLinkError("Endereço de autorização inválido.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
