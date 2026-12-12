import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { runAssistant, type AssistantIO } from "../../src/companion/assistant";
import { authURL, issuer, planScope, readAnswer, resource, tokenURL } from "../../src/companion/assistant-api";
import { withVault, type Vault, type Profile } from "../../src/companion/assistant-vault";

const sample = {action:"ask",provider:"chatgpt",sheet:"Ficha de teste",question:"Vale a pena?",approved:true};

function fixture(profile: Profile | null = {
  id:randomUUID(), subject:"fixture-user", client:"issued-client", tokens:{
    access:"fixture-access", refresh:"fixture-refresh", expires:Date.now() + 200_000, scopes:[planScope]
  }
}) {
  let saved: Vault = { host:randomUUID(), profiles:profile ? [profile] : [], active:profile?.id };
  const io: AssistantIO = {
    withVault: async transaction => transaction(structuredClone(saved), async next => {saved = structuredClone(next);}),
    browser: async () => {throw new Error("Unexpected browser");},
    send: async () => {throw new Error("Unexpected request");},
    apiKey:"fixture-key"
  };
  return {io,read:() => saved,run:(request:unknown) => runAssistant(request,io)};
}

function stream(...objects: unknown[]) {
  const bytes = Buffer.from(objects.map(o => "event: event\r\ndata: " + JSON.stringify(o) + "\r\n\r\n").join(""));
  return new Response(new ReadableStream({
    start(controller) {
      // Split UTF-8 sequences, event lines and CRLF pairs.
      for (const value of bytes) controller.enqueue(Uint8Array.of(value));
      controller.close();
    }
  }),{headers:{"Content-Type":"text/event-stream; charset=utf-8"}});
}

const delta = {type:"response.output_text.delta",delta:"Opção válida."};
const completed = {type:"response.completed",response:{status:"completed"}};

test("A ficha só sai após aprovação explícita, com limites e conta válida", async () => {
  const {io,run} = fixture();
  let called = false;
  io.send = async () => { called = true; throw new Error("unexpected"); };
  for (const change of [{approved:false}, {approved:1}, {provider:"outro"}, {question:""}, {sheet:"  "},
    {sheet:"á".repeat(16385)}, {question:"a".repeat(2001)}, {account:randomUUID()}]) {
    assert.equal((await run({...sample,...change})).ok, false);
  }
  assert.equal((await run({action:"status"})).planEnabled,true);
  assert.equal(called,false);
});

test("Respostas exigem terminal de sucesso, mesmo depois de deltas completos", async () => {
  assert.equal(await readAnswer(stream(delta,completed)),delta.delta);
  await assert.rejects(readAnswer(stream(delta)),/interrompida/);
  await assert.rejects(readAnswer(stream(delta,{type:"response.incomplete"})),/incompleta/);
  await assert.rejects(readAnswer(stream(delta,{type:"response.failed",response:{error:{
    code:"subscription_sharing_usage_limit_exceeded"}}})),/Gerenciar uso/);
  await assert.rejects(readAnswer(stream(completed)));
  await assert.rejects(readAnswer(stream(delta,{type:"response.completed",response:{status:"failed"}})));
});

test("Plano usa catálogo filtrado da conta, sem persistir, enviar histórico ou segredos no corpo", async () => {
  const {io,run} = fixture();
  const calls: string[] = [];
  io.send = async (url,init) => {
    calls.push(url);
    assert.equal(new Headers(init.headers).get("authorization"),"Bearer fixture-access");
    if (url === resource + "/models") return Response.json({models:[
      {visibility:"hide",slug:"x"},{visibility:"list",slug:"model-a"},{visibility:"list",slug:"model-b"}]});
    const body = JSON.parse(String(init.body));
    assert.equal(body.model,"model-a");
    assert.equal(body.stream,true);
    assert.equal(body.store,false);
    assert.equal(body.input[0].role,"developer");
    assert.deepEqual(JSON.parse(body.input[1].content),{pergunta:sample.question,ficha:sample.sheet});
    assert.doesNotMatch(String(init.body),/fixture-/);
    return stream(delta,completed);
  };
  const result = await run({...sample,sheet:sample.sheet});
  assert.equal(result.answer,delta.delta);
  assert.equal(result.model,"model-a");
  assert.doesNotMatch(JSON.stringify(result),/fixture-|issued-client/);
  assert.deepEqual(calls,[resource + "/models",resource + "/responses"]);
});

test("Sem troca automática para cobrança por API, sem refletir erros remotos e sem repetir envio", async () => {
  const {io,run} = fixture();
  const calls: string[] = [];
  io.send = async (url,init) => {
    calls.push(url);
    if (url.endsWith("/models")) return Response.json({error:{message:"fixture-secret",code:"subscription_sharing_user_not_eligible"}},{status:403});
    assert.equal(new Headers(init.headers).get("authorization"),"Bearer fixture-key");
    assert.equal(JSON.parse(String(init.body)).model,"gpt-5.4-mini");
    return stream(delta,completed);
  };
  const failure = await run(sample);
  assert.equal(failure.ok,false);
  assert.doesNotMatch(JSON.stringify(failure),/fixture-/);
  assert.deepEqual(calls,[resource + "/models"]);
  const answer = await run({...sample,provider:"api"});
  assert.equal(answer.answer,delta.delta);
  assert.deepEqual(calls,[resource + "/models",resource + "/responses"]);
});

test("Rotação é salva antes de usar o plano e uma permissão perdida bloqueia o envio", async () => {
  const {io,read,run} = fixture();
  read().profiles[0].tokens!.expires = 1;
  const calls: string[] = [];
  io.send = async (url,init) => {
    calls.push(url);
    const form = new URLSearchParams(String(init.body));
    assert.equal(form.get("grant_type"),"refresh_token");
    assert.equal(form.get("refresh_token"),"fixture-refresh");
    assert.equal(form.has("scope"),false);
    return Response.json({access_token:"renewed",refresh_token:"rotated",token_type:"Bearer",expires_in:3600,scope:"openid"});
  };
  const result = await run(sample);
  assert.equal(result.ok,false);
  assert.equal(result.signedIn,true);
  assert.equal(result.planEnabled,false);
  assert.deepEqual(calls,[tokenURL]);
  assert.equal(read().profiles[0].tokens?.refresh,"rotated");
  read().profiles[0].tokens!.expires = 1;
  io.send = async () => Response.json({error:"invalid_grant"},{status:400});
  assert.equal((await run(sample)).signedIn,false);
  assert.equal(read().profiles[0].tokens,undefined);
  assert.equal(read().profiles[0].client,"issued-client");
});

const discovery = issuer + "/.well-known/openid-configuration";
const config = {issuer,jwks_uri:issuer + "/.well-known/jwks.json",revocation_endpoint:issuer + "/revoke"};

test("OAuth local exige state e PKCE, valida assinatura/identidade e preserva a conta em falhas", async () => {
  const {io,run,read} = fixture(null);
  const {publicKey,privateKey} = await generateKeyPair("RS256");
  const key = await exportJWK(publicKey);
  const host = read().host;
  let attempt = 0;
  let params = new URLSearchParams();
  const states = new Set<string>();
  const localStatus: number[] = [];
  const client = "issued-for-test";
  const exchanges: number[] = [];
  let callback = Promise.resolve();
  io.browser = async raw => {
    const url = new URL(raw);
    assert.equal(url.origin + url.pathname,authURL);
    params = url.searchParams;
    assert.equal(params.get("client_id"),attempt ? client : "dynamic_agent_client");
    assert.equal(params.has("agent_name_hint"),attempt === 0);
    assert.equal(params.get("ext_agent_host_id"),"urn:uuid:" + host);
    assert.equal(params.get("resource"),resource);
    assert.equal(params.get("code_challenge_method"),"S256");
    const state = params.get("state")!;
    states.add(state);
    const dest = new URL(params.get("redirect_uri")!);
    assert.equal(dest.hostname,"127.0.0.1");
    assert.equal(dest.pathname,"/auth/callback");
    dest.searchParams.set("state","unrelated");
    const bad = await fetch(dest);
    localStatus.push(bad.status);
    await bad.text();
    dest.searchParams.set("state",state);
    dest.searchParams.set("code","demo-code");
    if (!attempt || attempt === 3) dest.searchParams.set("client_id",attempt === 3 ? "wrong-client" : client);
    if (attempt === 4) dest.searchParams.set("error","access_denied");
    const res = await fetch(dest);
    localStatus.push(res.status);
    await res.text();
  };
  const callbackFn = io.browser;
  io.browser = raw => callback = callbackFn(raw);
  io.send = async (url,init) => {
    if (url === discovery) return Response.json(config);
    if (url === config.jwks_uri) return Response.json({keys:[key]});
    assert.equal(url,tokenURL);
    exchanges.push(attempt);
    const form = new URLSearchParams(String(init.body));
    assert.equal(form.get("client_id"),client);
    assert.equal(form.get("redirect_uri"),params.get("redirect_uri"));
    assert.equal(form.get("code"),"demo-code");
    assert.equal(createHash("sha256").update(form.get("code_verifier")!).digest("base64url"),params.get("code_challenge"));
    const nonce = attempt === 1 ? "wrong" : params.get("nonce")!;
    const token = await new SignJWT({nonce}).setProtectedHeader({alg:"RS256"}).setIssuer(issuer)
      .setSubject(attempt === 2 ? "someone-else" : "test-user").setAudience(client)
      .setIssuedAt().setExpirationTime("1m").sign(privateKey);
    return Response.json({id_token:token,token_type:"Bearer",access_token:"fixture-access-"+attempt,
      refresh_token:"fixture-refresh",scope:"openid " + planScope,expires_in:3600});
  };
  for (attempt=0; attempt<5; attempt++) {
    const result = await run({action:"login"});
    await callback;
    assert.equal(result.ok,attempt === 0,result.message);
    assert.equal(result.planEnabled,true);
    assert.doesNotMatch(JSON.stringify(result),/fixture-|issued-for-test|test-user/);
    assert.equal(read().profiles.length,1);
    assert.equal(read().profiles[0].tokens?.access,"fixture-access-0");
  }
  assert.deepEqual(localStatus,[400,200,400,200,400,200,400,400,400,400]);
  assert.equal(states.size,5);
  assert.deepEqual(exchanges,[0,1,2]);
});

test("Revogação usa o cliente escolhido e separa saída de remoção local", async () => {
  const {io,read,run} = fixture();
  const second = {id:randomUUID(),subject:"test-2",client:"client-2"};
  read().profiles.push(second);
  const id = read().active;
  assert.equal((await run({action:"switch",account:second.id})).active,second.id);
  assert.equal((await run({action:"switch",account:id})).active,id);
  let revocations = 0;
  io.send = async (url,init) => {
    if (url === discovery) return Response.json(config);
    assert.equal(url,config.revocation_endpoint);
    const form = new URLSearchParams(String(init.body));
    assert.equal(form.get("client_id"),"issued-client");
    assert.equal(form.get("token"),"fixture-refresh");
    revocations++;
    return new Response(null);
  };
  const out = await run({action:"logout",account:id});
  assert.equal(out.signedIn,false);
  assert.equal(out.active,id);
  assert.equal(revocations,1);
  const removed = await run({action:"forget",account:id});
  assert.equal(removed.active,second.id);
  assert.equal(removed.accounts.length,1);
});

test("DPAPI Windows guarda e substitui apenas ciphertext em diretório temporário isolado",
  {skip:process.platform !== "win32"},async () => {
    const dir = await mkdtemp(join(tmpdir(),"regexile-fixture-dpapi-"));
    try {
      const data = fixture().read();
      await withVault(async (empty,save) => {
        assert.equal(empty.profiles.length,0);
        await save(data);
        data.profiles[0].tokens!.refresh = "fixture-replaced";
        await save(data);
      },dir);
      const ciphertext = await readFile(join(dir,"Regexile","Companion","assistant.dpapi"));
      assert.equal(ciphertext.includes("fixture-"),false);
      await withVault(async saved => assert.deepEqual(saved,data),dir);
    } finally {
      await rm(dir,{recursive:true,force:true});
    }
  });
