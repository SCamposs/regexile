import { useRef, useState, type FormEvent } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Button } from "@base-ui/react/button";
import { Switch } from "@base-ui/react/switch";
import { ChoiceSelect, Input } from "./controls";
import { UserRoundPlus, Trash2 } from "lucide-react";
import { CopyButton } from "../../src/components/copy-button";
import { Disclosure } from "../../src/components/disclosure";
import { RemoteMcp } from "./remote-mcp";
import { request, type Character, type CharacterState, type Profile } from "./protocol";

export type Act = (action: string, payload?: object) => Promise<boolean>;

export function ProfilePicker({ profiles, activeId, busy, act, error }: {
  profiles: Profile[]; activeId: string | null; busy: boolean; act: Act; error: string;
}) {
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState("");
  const [target, setTarget] = useState<Profile | null>(null);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const cancelDelete = useRef<HTMLButtonElement>(null);
  const newProfile = useRef<HTMLButtonElement>(null);
  const active = profiles.find(profile => profile.id === activeId);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (label.trim() && await act("characterCreate", { label: label.trim() })) {
      setCreating(false);
      setLabel("");
    }
  }
  async function deleteProfile() {
    if (!target || busy) return;
    setDeleteFailed(false);
    if (await act("characterDelete", { id: target.id })) setTarget(null);
    else setDeleteFailed(true);
  }
  return <section className="profile-picker" aria-label="Perfis de build">
    <div className="toolbar">
      {profiles.length > 0 && <div className="profile-select">
        <span>Personagem</span>
        <ChoiceSelect label="Personagem" value={activeId} disabled={busy}
          items={profiles.map(profile => ({ value: profile.id, label: profile.label }))}
          onChange={id => void act("characterSelect", { id })} />
      </div>}
      {!creating && <Button ref={newProfile} className="action" disabled={busy} onClick={() => setCreating(true)}>
        <UserRoundPlus size={16} aria-hidden /> Novo personagem
      </Button>}
      <AlertDialog.Root open={target !== null} onOpenChange={open => {
        if (open && active) {
          setDeleteFailed(false);
          setTarget(active);
        } else if (!open && !busy) setTarget(null);
      }}>
        {!creating && active && <AlertDialog.Trigger className="action" disabled={busy}>
          <Trash2 size={16} aria-hidden /> Excluir perfil
        </AlertDialog.Trigger>}
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="confirm-backdrop" />
          <AlertDialog.Popup className="confirm-popup" initialFocus={cancelDelete}
            finalFocus={() => profiles.length ? true : newProfile.current}>
            <AlertDialog.Title>Excluir perfil de {target?.label}?</AlertDialog.Title>
            <AlertDialog.Description>
              A build importada, o foco e os itens em avaliação serão removidos deste Companion.
              Seu personagem no jogo e os arquivos do PoB2 serão preservados.
            </AlertDialog.Description>
            {deleteFailed && <p className="confirm-error" role="alert">{error || "Não foi possível excluir o perfil."}</p>}
            <div className="toolbar confirm-actions">
              <AlertDialog.Close ref={cancelDelete} className="action" disabled={busy}>Cancelar</AlertDialog.Close>
              <Button className="action destructive" onClick={() => void deleteProfile()} disabled={busy}>
                {busy ? "Excluindo…" : "Excluir definitivamente"}
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
    {creating && <form className="profile-form" onSubmit={event => void save(event)}>
      <label className="grow">Nome do personagem
        <Input value={label} maxLength={48} onChange={event => setLabel(event.target.value)} required />
      </label>
      <Button type="submit" className="action primary" disabled={busy || !label.trim()}>Criar perfil</Button>
      <Button className="action" onClick={() => setCreating(false)} disabled={busy}>Cancelar</Button>
    </form>}
  </section>;
}

export function PobLink({active,busy,act,notice,configured}:{active:Character;busy:boolean;act:Act;notice?:string;configured:boolean}) {
  const [name,setName]=useState(active.pobCharacter??active.label);
  return <div className="pob-link">
    {!configured && <div className="build-feedback pob-connection">
      <p>Selecione a instalação do PoB2 uma vez para atualizar o personagem em segundo plano.</p>
      <Button className="action primary" disabled={busy} onClick={()=>void act("pob.install")}>Conectar PoB2</Button>
    </div>}
    <Disclosure label="Configuração do PoB2">
      <p>Use o nome exato do personagem. Se o PoB2 precisar renovar a sessão, o login abre no navegador.</p>
      <form className="item-form" onSubmit={event=>{
        event.preventDefault();
        void act("characterPobLink",{profileId:active.id,name:name.trim()});
      }}>
        <label>Nome exato do personagem no jogo
          <Input value={name} maxLength={48} onChange={event=>setName(event.target.value)} />
        </label>
        <div className="toolbar">
          <Button type="submit" className="action" disabled={busy || !/^[A-Za-z0-9_]{1,48}$/.test(name.trim())}>
            Salvar nome
          </Button>
          {configured && <Button type="button" className="action" disabled={busy}
            onClick={()=>void act("pob.install")}>Reconectar instalação</Button>}
        </div>
      </form>
    </Disclosure>
    {notice && <p role="status">{notice}</p>}
  </div>;
}

export function Setup({ state, act, busy }: {
  state: CharacterState; act: Act; busy: boolean;
}) {
  return <div className="detail-stack">
    <section className="setup-section" aria-labelledby="mcp-refresh-title">
      <div className="section-heading mcp-setting">
        <div>
          <h2 id="mcp-refresh-title">Atualização pelo MCP</h2>
          <p id="mcp-refresh-scope">Clientes conectados podem atualizar a build deste personagem pelo PoB2.</p>
        </div>
        <Switch.Root className="mcp-switch" aria-labelledby="mcp-refresh-title" aria-describedby="mcp-refresh-scope"
          checked={state.refreshEnabled===true} disabled={busy || !state.active}
          onCheckedChange={enabled=>void act("characterRefreshAccess",{enabled})}>
          <Switch.Thumb className="mcp-switch-thumb" />
        </Switch.Root>
      </div>
    </section>
    <section className="setup-section" aria-labelledby="mcp-title">
      <h2 id="mcp-title">MCP local</h2>
      <div className="section-heading mcp-setting">
        <div>
          <p id="mcp-activate">Ativar MCP</p>
          <p id="mcp-scope">Codex e clientes MCP via stdio podem analisar o personagem selecionado e salvar sugestões na aba Build.</p>
        </div>
        <Switch.Root className="mcp-switch" aria-labelledby="mcp-activate" aria-describedby="mcp-scope"
          checked={state.analysisEnabled===true} disabled={busy || !state.active}
          onCheckedChange={enabled=>void act("characterAccess",{enabled})}>
          <Switch.Thumb className="mcp-switch-thumb" />
        </Switch.Root>
      </div>
      <div className="section-heading mcp-setting">
        <div>
          <p id="mcp-corrections">Permitir propostas de correção</p>
          <p id="mcp-corrections-scope">O cliente local envia propostas. As alterações só entram na build após sua aprovação no Companion.</p>
        </div>
        <Switch.Root className="mcp-switch" aria-labelledby="mcp-corrections" aria-describedby="mcp-corrections-scope"
          checked={state.editingEnabled===true} disabled={busy || !state.analysisEnabled}
          onCheckedChange={enabled=>void act("characterEditsAccess",{enabled})}>
          <Switch.Thumb className="mcp-switch-thumb" />
        </Switch.Root>
      </div>
      {state.mcpCommand && <Disclosure label="Configurar no Codex" className="mcp-command">
        <p>Cole no config.toml do Codex. Se já houver uma entrada do Regexile, substitua-a e reinicie o Codex.</p>
        <pre><code>{state.mcpCommand}</code></pre>
        <CopyButton value={state.mcpCommand} label="Copiar configuração" privateText />
        <Button className="action" onClick={() => void request("remote.help", { page: "local-guide" })}>Guia do MCP local</Button>
      </Disclosure>}
    </section>
    <section className="setup-section" aria-labelledby="mcp-plan-title">
      <div className="section-heading mcp-setting">
        <div><h2 id="mcp-plan-title">Sugestões na árvore</h2>
          <p id="mcp-plan-scope">O Codex e o ChatGPT podem conferir caminhos antes de salvar. Ative para exibir o plano na árvore deste personagem sem redistribuir os pontos.</p></div>
        <Switch.Root className="mcp-switch" aria-labelledby="mcp-plan-title" aria-describedby="mcp-plan-scope"
          checked={state.passivePlanEnabled===true} disabled={busy || !state.active}
          onCheckedChange={enabled=>void act("characterPassivePlanAccess",{enabled})}>
          <Switch.Thumb className="mcp-switch-thumb" />
        </Switch.Root>
      </div>
    </section>
    <RemoteMcp active={state.active} />
    <footer className="companion-attribution">
      <p>Regexile Companion é um projeto independente, sem afiliação ou endosso da Grinding Gear Games.</p>
    </footer>
  </div>;
}
