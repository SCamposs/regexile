import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Button } from "@base-ui/react/button";
import { Switch } from "@base-ui/react/switch";
import { CopyButton } from "../../src/components/copy-button";
import { Disclosure } from "../../src/components/disclosure";
import { Input } from "./controls";
import { request, subscribe, type Profile, type RemoteMcpState } from "./protocol";

const labels: Record<RemoteMcpState["phase"], string> = {
  not_configured: "Não configurado",
  disconnected: "Desconectado",
  connecting: "Conectando",
  connected: "Conectado à OpenAI",
  reconnecting: "Reconectando",
  authentication_failed: "Falha de autenticação",
  unavailable: "Conexão indisponível",
  update_required: "Atualização necessária",
};

const integrationName = "Regexile Companion";
const tunnelDescription = "Private MCP tunnel connecting the Regexile Companion to ChatGPT for Path of Exile 2 data analysis.";
const pluginDescription = "Access local Path of Exile 2 data provided by the Regexile Companion.";
const firstPrompt = "Consulte meu personagem no Regexile Companion sem atualizar ou salvar nada. Confirme se search_passive_nodes, preview_passive_plan e publish_passive_plan estão disponíveis nesta conversa.";

function GuideLink({ page, children }: { page: string; children: string }) {
  return <Button className="action" onClick={() => void request("remote.help", { page })}>{children}</Button>;
}

export function RemoteMcp({ active,diagnostics }: {
  active: Profile | null; diagnostics:(remote?:RemoteMcpState)=>ReactNode;
}) {
  const [state, setState] = useState<RemoteMcpState>();
  const [tunnelId, setTunnelId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [removeOpen, setRemoveOpen] = useState(false);
  useEffect(() => {
    let live = true;
    const unsubscribe = subscribe(event => {
      if (event.event === "remote" && live) setState(event.data);
    });
    void request<RemoteMcpState>("remote.status").then(result => {
      if (live) setState(result);
    }).catch(() => { if (live) setFailure("Não foi possível ler a configuração remota."); });
    return () => { live = false; unsubscribe(); };
  }, []);

  async function act(action: string, payload?: object) {
    setBusy(true);
    setFailure("");
    try {
      const next = await request<RemoteMcpState>(action, payload);
      setState(next);
      if (action === "remote.configure" || action === "remote.remove") setTunnelId(undefined);
      return true;
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "A configuração remota não foi concluída.");
      return false;
    } finally { setBusy(false); }
  }

  const id = tunnelId ?? state?.tunnelId ?? "";
  const editedId = id.trim();
  const connected = state?.phase === "connecting" || state?.phase === "connected" || state?.phase === "reconnecting";
  function save(event: FormEvent) {
    event.preventDefault();
    if (editedId && active) void act("remote.configure", { tunnelId: editedId });
  }
  return <>{diagnostics(state)}<section aria-labelledby="remote-mcp-title">
    <div className="section-heading">
      <h2 id="remote-mcp-title">MCP remoto</h2>
      {state && <span className="remote-status" data-phase={state.phase} role="status">{labels[state.phase]}</span>}
    </div>
    <p>Use sua build no ChatGPT web com um túnel privado da OpenAI. Seu workspace precisa permitir MCP personalizado.</p>
    {!state?.available && state && <p role="status">Esta instalação precisa de um pacote do Companion com o runtime oficial do túnel.</p>}
    {state?.error && <p className="build-error" role="status">{state.error}</p>}
    {failure && <p className="build-error" role="alert">{failure}</p>}
    <form className="item-form" onSubmit={save}>
      <label>Tunnel ID
        <Input value={id} onChange={event => setTunnelId(event.target.value)} maxLength={100}
          placeholder="tunnel_…" disabled={busy || !state?.available} required />
      </label>
      <div className="toolbar">
        <Button type="submit" className="action" disabled={busy || !active || !editedId || !state?.available}>
          {state?.tunnelId ? "Substituir chave" : "Cadastrar chave"}
        </Button>
        {state?.tunnelId && <CopyButton value={state.tunnelId} label="Copiar Tunnel ID" privateText />}
      </div>
    </form>
    {state?.tunnelId && <div className="remote-controls">
      <div className="section-heading mcp-setting">
        <div><p id="remote-automatic">Conectar ao abrir o Companion</p></div>
        <Switch.Root className="mcp-switch" aria-labelledby="remote-automatic" checked={state.automatic}
          disabled={busy || !state.available} onCheckedChange={enabled => void act("remote.automatic", { enabled })}>
          <Switch.Thumb className="mcp-switch-thumb" />
        </Switch.Root>
      </div>
      <div className="toolbar">
        {connected ? <Button className="action" disabled={busy} onClick={() => void act("remote.disconnect")}>Desconectar</Button> :
          <Button className="action primary" disabled={busy || !active || !state.available}
            onClick={() => void act("remote.connect")}>{active ? `Conectar ${active.label}` : "Selecione um personagem"}</Button>}
        <AlertDialog.Root open={removeOpen} onOpenChange={setRemoveOpen}>
          <AlertDialog.Trigger className="action" disabled={busy}>Remover credenciais</AlertDialog.Trigger>
          <AlertDialog.Portal>
            <AlertDialog.Backdrop className="confirm-backdrop" />
            <AlertDialog.Popup className="confirm-popup">
              <AlertDialog.Title>Remover conexão remota?</AlertDialog.Title>
              <AlertDialog.Description>A chave salva e a configuração local serão removidas. Você pode revogar a chave na OpenAI.</AlertDialog.Description>
              <div className="toolbar confirm-actions">
                <AlertDialog.Close className="action" disabled={busy}>Cancelar</AlertDialog.Close>
                <Button className="action destructive" disabled={busy}
                  onClick={async () => { if (await act("remote.remove")) setRemoveOpen(false); }}>Remover</Button>
              </div>
            </AlertDialog.Popup>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      </div>
      {state.processRunning && <p>{state.runtimeReady ? "Runtime pronto." : "Runtime iniciando."}{" "}
        {state.polling ? "Comunicação recente com a OpenAI." : "Aguardando resposta da OpenAI."}{" "}
        {state.discovered ? "Catálogo consultado pelo túnel." : "Aguardando consulta das ferramentas."}</p>}
      {state.phase==="connected" && <Disclosure label="Faltam ferramentas na conversa?">
        <p>Atualize o plugin do Regexile no ChatGPT. Selecione o plugin em uma conversa nova e confira as ferramentas antes de pedir o plano.</p>
        <div className="toolbar">
          <GuideLink page="plugins">Abrir Plugins</GuideLink>
          <CopyButton value={firstPrompt} label="Copiar pedido de teste" />
        </div>
      </Disclosure>}
    </div>}
    <Disclosure label="Configurar na OpenAI e no ChatGPT">
      <div className="remote-step">
        <h3>1. Crie um túnel privado</h3>
        <p>Use um túnel seu ou crie um na organização da OpenAI vinculada ao workspace do ChatGPT. Cole o Tunnel ID acima.</p>
        <div className="toolbar">
          <GuideLink page="tunnels">Abrir túneis</GuideLink>
          <CopyButton value={integrationName} label="Copiar nome" />
          <CopyButton value={tunnelDescription} label="Copiar descrição do túnel" />
        </div>
      </div>
      <div className="remote-step">
        <h3>2. Cadastre a chave</h3>
        <p>Cadastre uma Runtime API Key restrita a <strong>Tunnels Read + Use</strong> na janela do Companion. Clique em <strong>Conectar</strong> e aguarde <strong>Conectado à OpenAI</strong>.</p>
        <div className="toolbar">
          <GuideLink page="keys">Abrir chaves da OpenAI</GuideLink>
          <CopyButton value="Regexile Companion Tunnel" label="Copiar nome da chave" />
        </div>
      </div>
      <div className="remote-step">
        <h3>3. Adicione o plugin privado</h3>
        <p>Em Plugins, vá a <strong>Explorar catálogo → Adicionar (+) → Adicionar servidor MCP personalizado</strong>.</p>
        <p>Use o nome <strong>Regexile Companion</strong>, escolha <strong>Túnel</strong> e cole o Tunnel ID. Em <strong>Autenticação</strong>, selecione <strong>Sem autenticação</strong>. A chave cadastrada no Companion autentica o túnel.</p>
        <div className="toolbar">
          <GuideLink page="plugins">Abrir Plugins</GuideLink>
          <CopyButton value={integrationName} label="Copiar nome do plugin" />
          <CopyButton value={pluginDescription} label="Copiar descrição do plugin" />
        </div>
        <p>Confirme a criação, selecione o plugin em uma conversa nova e envie o pedido de teste.</p>
        <div className="toolbar">
          <CopyButton value={firstPrompt} label="Copiar pedido de teste" />
        </div>
      </div>
      <GuideLink page="openai-guide">Guia oficial do túnel</GuideLink>
    </Disclosure>
  </section></>;
}
