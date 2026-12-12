// Desktop CLI only. Never import this module into a browser, a Next route or the MCP service.
import { z } from "zod";
import { access, login, revoke, type Browser } from "./assistant-auth";
import { ask, planScope, request, type Requester } from "./assistant-api";
import { AssistantError, openLogin, type Vault, withVault } from "./assistant-vault";

const account = z.uuid().optional();
const schema = z.discriminatedUnion("action", [
  z.object({action:z.literal("status")}),
  z.object({action:z.literal("login"),account:z.union([z.uuid(),z.literal("new")]).optional()}),
  z.object({action:z.literal("switch"),account:z.uuid()}),
  z.object({action:z.literal("logout"),account}),
  z.object({action:z.literal("forget"),account}),
  z.object({
    action:z.literal("ask"), provider:z.enum(["chatgpt","api"]), account, approved:z.literal(true),
    sheet:z.string().refine(s => !!s.trim() && Buffer.byteLength(s) <= 32768),
    question:z.string().max(2000).refine(s => !!s.trim())
  })
]);

export type AssistantRequest = z.infer<typeof schema>;

export type AssistantResult = {
  ok: boolean;
  message: string;
  signedIn: boolean;
  planEnabled: boolean;
  apiAvailable: boolean;
  accounts: { id: string; label: string }[];
  active?: string;
  answer?: string;
  model?: string;
};

export interface AssistantIO {
  browser: Browser;
  send: Requester;
  withVault: typeof withVault;
  apiKey?: string;
  apiModel?: string;
}

function selected(data?: Vault) {
  return data?.profiles.find(p => p.id === data.active);
}

function status(data: Vault | undefined, apiAvailable: boolean) {
  const active = selected(data);
  return {
    active: active?.id, signedIn: !!active?.tokens,
    planEnabled: active?.tokens?.scopes.includes(planScope) ?? false,
    apiAvailable,
    accounts: (data?.profiles ?? []).map(p => ({
      id: p.id, label: "ChatGPT · " + p.id.slice(0, 8) + (p.tokens ? "" : " (saiu)")
    }))
  };
}

function failure(error: unknown) {
  if (error instanceof AssistantError) return error.message;
  if (error instanceof Error && ["TimeoutError","AbortError"].includes(error.name)) {
    return "Tempo de resposta esgotado. Verifique a conexão.";
  }
  return "Não foi possível concluir a solicitação. Confira sua conexão e as permissões.";
}

export async function runAssistant(input: unknown, io: AssistantIO = {
  browser: openLogin, send: request, withVault, apiKey: process.env.OPENAI_API_KEY?.trim(),
  apiModel: process.env.REGEXILE_OPENAI_MODEL?.trim()
}): Promise<AssistantResult> {
  const api = !!io.apiKey;
  let data: Vault | undefined;
  const result = (message: string, ok = true): AssistantResult => ({ok, message, ...status(data,api)});
  try {
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      return result("Revise a ação, o provedor, a aprovação, a ficha (32 KiB) e a pergunta (até 2000 caracteres).",false);
    }
    const action = parsed.data;
    if (action.action === "ask" && action.provider === "api") {
      if (!io.apiKey) throw new AssistantError("Defina OPENAI_API_KEY antes de iniciar o Companion.");
      // API billing never depends on an OAuth login. Preserve the local status if the vault is available.
      await io.withVault(async saved => { data = saved; }).catch(() => {});
      const answer = await ask(io.send,AbortSignal.timeout(90_000),io.apiKey,"api",action.question,action.sheet,io.apiModel);
      return {...result("Resposta pela API da OpenAI, com cobrança separada."),...answer};
    }
    return await io.withVault(async (saved,save) => {
      data = saved;
      const current = selected(saved);
      if (action.action === "status") return result(current?.tokens ? "ChatGPT conectado." : "ChatGPT desconectado.");
      if (action.action === "switch") {
        if (!saved.profiles.some(p => p.id === action.account)) throw new AssistantError("Selecione uma conta salva.");
        const updated = {...saved,active:action.account};
        await save(updated);
        data = updated;
        return result("Conta selecionada.");
      }
      if (action.action === "login") {
        const target = action.account ? saved.profiles.find(p => p.id === action.account) : current;
        if (action.account && action.account !== "new" && !target) throw new AssistantError("Conta salva indisponível.");
        await login(io.send,io.browser,saved,save,target);
        return result(selected(saved)?.tokens?.scopes.includes(planScope)
          ? "ChatGPT conectado. Solicitações elegíveis consomem seu plano ou créditos. Consulte Gerenciar uso."
          : "Identidade confirmada sem permissão para usar o plano. Entre novamente para autorizar.");
      }
      if (action.account && action.account !== current?.id) throw new AssistantError("Conta alterada. Revise antes de continuar.");
      if (action.action === "ask") {
        const signal = AbortSignal.timeout(90_000);
        const key = await access(io.send,signal,saved,save,current);
        const answer = await ask(io.send,signal,key,"chatgpt",action.question,action.sheet);
        return {...result("Resposta com o plano ChatGPT."),...answer};
      }
      if (!current) return result("Nenhuma conta selecionada.");
      const revoked = await revoke(io.send,current);
      delete current.tokens;
      if (action.action === "forget") {
        saved.profiles = saved.profiles.filter(p => p !== current);
        saved.active = saved.profiles[0]?.id;
      }
      await save(saved);
      return result(!revoked
        ? "Saída local concluída. Revogação remota não confirmada. Desconecte o app nos ajustes do ChatGPT."
        : action.action === "forget" ? "Conta removida do computador." : "Sessão encerrada.");
    });
  } catch (error) {
    return result(failure(error), false);
  }
}
