import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { createLocalJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import { AssistantError, type Credentials, type Profile, type Save, type Vault } from "./assistant-vault";
import { authURL, getJson, issuer, planScope, RemoteError, type Requester, resource, timed, tokenURL } from "./assistant-api";

const dynamic = "dynamic_agent_client";
const callbackPath = "/auth/callback";
const random = () => randomBytes(32).toString("base64url");
const allScopes = "openid profile email offline_access resource.invoke " + planScope;

export type Browser = (url: string) => Promise<void>;

type AuthCode = { code: string; client: string; verifier: string; nonce: string; redirect: string };

async function authorize(browser: Browser, host: string, existing?: Profile): Promise<AuthCode> {
  const state = random(), nonce = random(), verifier = random();
  const server = createServer();
  server.maxConnections = 8;
  server.setTimeout(5000, socket => socket.destroy());
  server.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new AssistantError("Retorno local indisponível.");
    const origin = "http://127.0.0.1:" + address.port;
    const redirect = origin + callbackPath;
    const query = new URLSearchParams({
      client_id: existing?.client ?? dynamic,
      ...(existing ? {} : {agent_name_hint: "Regexile Companion"}),
      ...(existing?.tokens && !existing.tokens.scopes.includes(planScope) ? {prompt:"consent"} : {}),
      ext_agent_host_id: "urn:uuid:" + host,
      response_type:"code", redirect_uri:redirect, scope:allScopes, resource, state, nonce,
      code_challenge_method:"S256", code_challenge:createHash("sha256").update(verifier).digest("base64url")
    });
    return await new Promise<AuthCode>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new AssistantError("O tempo de entrada expirou. Tente novamente.")), 180_000);
      server.once("close", () => clearTimeout(timeout));
      server.once("error", reject);
      let used = false;
      server.on("request", (request,response) => {
        response.setHeader("Content-Type","text/plain; charset=utf-8");
        response.setHeader("Cache-Control","no-store");
        response.setHeader("Referrer-Policy","no-referrer");
        response.setHeader("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'");
        response.setHeader("Connection","close");
        if (used || request.method !== "GET" || request.headers.host !== origin.slice(7)
          || !request.url?.startsWith(callbackPath + "?")) {
          response.writeHead(404).end();
          return;
        }
        const params = new URLSearchParams(request.url.slice(callbackPath.length + 1));
        if (params.getAll("state").length !== 1 || params.get("state") !== state) {
          response.writeHead(400).end();
          return;
        }
        used = true;
        const client = params.get("client_id") ?? existing?.client;
        const code = params.get("code");
        if (params.has("error") || !code || !client || client === dynamic || params.getAll("code").length !== 1
          || params.getAll("client_id").length > 1 || (existing && client !== existing.client)) {
          response.writeHead(400).end("Entrada cancelada ou inválida. Volte ao Regexile.");
          reject(new AssistantError("Entrada cancelada ou inválida. A conta anterior foi preservada."));
          return;
        }
        response.writeHead(200).end("Retorno recebido. Confira o resultado no Regexile Companion e feche esta aba.");
        resolve({code,client,verifier,nonce,redirect});
      });
      browser(authURL + "?" + query).catch(reject);
    });
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

const oidc = z.object({
  issuer:z.literal(issuer),
  jwks_uri:z.literal(issuer + "/.well-known/jwks.json"),
  revocation_endpoint:z.string().optional(),
});

const tokens = z.object({
  access_token:z.string().min(1),
  refresh_token:z.string().min(1).optional(),
  token_type:z.string().regex(/^bearer$/i),
  expires_in:z.number().positive().finite(),
  id_token:z.string().min(1).optional(),
  scope:z.string().optional()
});

function exchange(send: Requester, signal: AbortSignal, fields: Record<string,string>) {
  return getJson(send,tokenURL,{method:"POST",signal:timed(signal),body:new URLSearchParams({...fields,resource})},tokens);
}

async function metadata(send: Requester, signal: AbortSignal) {
  return getJson(send, issuer + "/.well-known/openid-configuration", {signal:timed(signal,5500)},oidc);
}

function credentials(data: z.infer<typeof tokens>, previous?: Credentials): Credentials {
  return {
    access:data.access_token, refresh:data.refresh_token ?? previous?.refresh,
    expires:Date.now() + data.expires_in * 1000,
    scopes:data.scope?.split(/\s+/) ?? previous?.scopes ?? []
  };
}

async function identity(send: Requester, signal: AbortSignal, idToken: string | undefined, flow: AuthCode) {
  const error = new AssistantError("A identidade do ChatGPT não pôde ser confirmada.");
  if (!idToken) throw error;
  const conf = await metadata(send,signal);
  const jwks = await getJson(send,conf.jwks_uri,{signal:timed(signal)},z.object({
    keys:z.array(z.object({kty:z.string()}).passthrough())
  }));
  try {
    const {payload} = await jwtVerify(idToken, createLocalJWKSet(jwks), {
      issuer, audience: flow.client, algorithms:["RS256","ES256"],
      requiredClaims:["exp","sub","iat","nonce"]
    });
    if (!payload.sub || payload.nonce !== flow.nonce || (payload.azp && payload.azp !== flow.client)
      || (Array.isArray(payload.aud) && payload.aud.length > 1 && !payload.azp)) throw error;
    return payload.sub;
  } catch {
    throw error;
  }
}

export async function login(send: Requester, browser: Browser, data: Vault, save: Save, existing?: Profile) {
  await save(data); // The stable opaque host id must exist before the browser opens.
  const flow = await authorize(browser,data.host,existing);
  const signal = AbortSignal.timeout(35_000);
  const grant = await exchange(send,signal,{
    grant_type:"authorization_code",client_id:flow.client,code:flow.code,
    code_verifier:flow.verifier,redirect_uri:flow.redirect
  });
  const subject = await identity(send,signal,grant.id_token,flow);
  const known = data.profiles.find(p => p.client === flow.client);
  if ((known && known.subject !== subject) || (existing && existing !== known)) {
    throw new AssistantError("A identidade não corresponde à conta selecionada.");
  }
  // No identity token or hint is needed after validation. Keep browser URLs free of tokens.
  const next = {id:known?.id ?? randomUUID(),client:flow.client,subject,tokens:credentials(grant)};
  const profiles = known ? data.profiles.map(p => p === known ? next : p) : [...data.profiles,next];
  const updated = { ...data, profiles, active:next.id };
  await save(updated);
  Object.assign(data,updated);
}

const invalidRefresh = new Set(["invalid_grant","invalid_refresh_token","token_expired","refresh_token_expired",
  "refresh_token_invalidated","refresh_token_reused"]);

export async function access(send: Requester, signal: AbortSignal, data: Vault, save: Save, profile?: Profile) {
  if (!profile?.tokens) throw new AssistantError("Entre com o ChatGPT primeiro.");
  if (profile.tokens.expires < Date.now() + 60_000) {
    try {
      if (!profile.tokens.refresh) throw new RemoteError(401,"token_expired");
      const grant = await exchange(send,signal,{
        grant_type:"refresh_token",client_id:profile.client,refresh_token:profile.tokens.refresh
      });
      profile.tokens = credentials(grant,profile.tokens);
      await save(data);
    } catch (error) {
      if (!(error instanceof RemoteError && invalidRefresh.has(error.reason ?? ""))) throw error;
      delete profile.tokens;
      await save(data);
      throw new AssistantError("A sessão expirou. Entre novamente com a conta salva.");
    }
  }
  if (!profile.tokens.scopes.includes(planScope)) {
    throw new AssistantError("Conectado sem permissão para usar o plano. Entre novamente para autorizar.");
  }
  return profile.tokens.access;
}

export async function revoke(send: Requester, profile: Profile) {
  if (!profile.tokens?.refresh) return true;
  const signal = AbortSignal.timeout(15_000);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (attempt) await delay(500);
      const {revocation_endpoint:url} = await metadata(send,signal);
      if (!url || new URL(url).origin !== issuer) return false;
      const response = await send(url,{
        method:"POST", signal:timed(signal,4500), body:new URLSearchParams({
          client_id:profile.client,token:profile.tokens.refresh,token_type_hint:"refresh_token"
        })
      });
      await response.body?.cancel();
      if (response.status < 500) return response.status === 200;
    } catch {
      if (signal.aborted) break;
    }
  }
  return false;
}
