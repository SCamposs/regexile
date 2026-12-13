import { useState, type FormEvent } from "react";
import { Button } from "@base-ui/react/button";
import { Select } from "@base-ui/react/select";
import { Check, ChevronDown, ClipboardPaste, FolderOpen, Gamepad2, Terminal, Radio, UserRoundPlus, Link2Off } from "lucide-react";
import { CopyButton } from "../../src/components/copy-button";
import { Disclosure } from "../../src/components/disclosure";
import { attributes, fieldLabel, formatValue, resistances, timeLabel } from "./fields";
import type { Character, CharacterState, Hotkey, PendingCapture, Profile } from "./protocol";

export const shortcuts: Record<Hotkey, string[]> = {
  off: [], "alt-shift-c": ["Alt", "Shift", "C"], "alt-shift-i": ["Alt", "Shift", "I"], "ctrl-shift-j": ["Ctrl", "Shift", "J"],
};

export function Keys({ hotkey }: { hotkey: Hotkey }) {
  return <span className="keys">{shortcuts[hotkey].map(key => <kbd key={key}>{key}</kbd>)}</span>;
}

export type Act = (action: string, payload?: object) => Promise<boolean>;

type Choice = { value: string; label: string };
function ChoiceSelect({ label, value, items, disabled, onChange }: {
  label: string; value: string | null; items: Choice[]; disabled: boolean; onChange(value: string): void;
}) {
  return <Select.Root items={items} value={value} disabled={disabled} onValueChange={next => {
    if (next !== null && next !== value) onChange(next);
  }}>
    <Select.Trigger className="select-trigger" aria-label={label}>
      <Select.Value placeholder="Selecione" />
      <Select.Icon><ChevronDown size={15} aria-hidden /></Select.Icon>
    </Select.Trigger>
    <Select.Portal>
      <Select.Positioner sideOffset={5} alignItemWithTrigger={false} className="select-positioner">
        <Select.Popup className="select-popup">
          <Select.List>
            {items.map(item => <Select.Item value={item.value} key={item.value} className="select-option">
              <Select.ItemText>{item.label}</Select.ItemText>
              <Select.ItemIndicator><Check size={14} aria-hidden /></Select.ItemIndicator>
            </Select.Item>)}
          </Select.List>
        </Select.Popup>
      </Select.Positioner>
    </Select.Portal>
  </Select.Root>;
}

export function ProfilePicker({ profiles, activeId, busy, act }: {
  profiles: Profile[]; activeId: string | null; busy: boolean; act: Act;
}) {
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (label.trim() && await act("characterCreate", { label: label.trim() })) {
      setCreating(false);
      setLabel("");
    }
  }
  return <section className="profile-picker" aria-label="Personagem observado">
    <div className="toolbar">
      {profiles.length > 0 && <div className="profile-select">
        <span>Personagem</span>
        <ChoiceSelect label="Personagem" value={activeId} disabled={busy}
          items={profiles.map(profile => ({ value: profile.id, label: profile.label }))}
          onChange={id => void act("characterSelect", { id })} />
      </div>}
      {!creating && <Button className="action" disabled={busy} onClick={() => setCreating(true)}>
        <UserRoundPlus size={16} aria-hidden /> Novo personagem
      </Button>}
    </div>
    {creating && <form className="profile-form" onSubmit={event => void save(event)}>
      <label className="grow">Nome do personagem
        <input value={label} maxLength={48} onChange={event => setLabel(event.target.value)} required />
      </label>
      <Button type="submit" className="action primary" disabled={busy || !label.trim()}>Criar perfil</Button>
      <Button className="action" onClick={() => setCreating(false)} disabled={busy}>Cancelar</Button>
    </form>}
  </section>;
}

export function CaptureGuide({ hotkey, onSettings }: { hotkey: Hotkey; onSettings(): void }) {
  return <section className="capture-guide" aria-labelledby="capture-title">
    <div className="guide-mark"><Gamepad2 size={22} aria-hidden /></div>
    <div>
      <h2 id="capture-title">Capture o painel do PoE2</h2>
      <p>Deixe o painel do personagem visível, com o jogo em primeiro plano.
        Cada acionamento lê uma imagem localmente.</p>
      {hotkey === "off" ? <Button className="action primary" onClick={onSettings}>Configurar atalho</Button>
        : <div className="guide-shortcut"><Keys hotkey={hotkey} /><span>para capturar</span></div>}
    </div>
  </section>;
}

export function Pending({ capture, active, busy, act, discard }: {
  capture: PendingCapture; active: Character | null; busy: boolean; act: Act; discard(): void;
}) {
  return <section className="pending-capture" aria-labelledby="associate-title">
    <h2 id="associate-title">Associe esta captura</h2>
    <p>{capture.observedLabel ? "Nome lido · " + capture.observedLabel : "O nome do personagem ficou ilegível."}
      {" "}Confira os valores antes de salvar.</p>
    <dl className="review-fields">{Object.entries(capture.fields).map(([key, field]) =>
      <div key={key}><dt>{fieldLabel(key)}</dt><dd>{formatValue(field)}</dd></div>)}</dl>
    {!!capture.conflicts.length && <p>Leituras conflitantes foram ignoradas. {capture.conflicts.map(fieldLabel).join(", ")}.</p>}
    <div className="toolbar">
      <Button className="action primary" disabled={busy || !active} onClick={() => {
        if (active) void act("capture.confirm", { profileId: active.id });
      }}>{active ? "Salvar em " + active.label : "Selecione ou crie um personagem"}</Button>
      <Button className="action" disabled={busy} onClick={discard}>Descartar</Button>
    </div>
  </section>;
}

type Field = readonly [string, string];

function FieldTable({ list, active }: { list: readonly Field[]; active: Character }) {
  return <dl className="field-list">{list.map(([key, label]) => {
    const field = active.observations[key];
    return <div className="field-row" key={key}>
      <dt>{label}</dt>
      <dd className="field-value">{field ? formatValue(field) : <span className="unknown">Desconhecido</span>}</dd>
      {field && <dd className="field-source" title={timeLabel(field.capturedAt)}>
        {field.source === "panel" ? "Painel" : field.source === "pob" ? "PoB2" : field.source} · {timeLabel(field.capturedAt)}
      </dd>}
    </div>;
  })}</dl>;
}

export function CharacterDetails({ active }: { active: Character }) {
  const primary = [...attributes, ...resistances] as readonly Field[];
  const visible = (list: readonly Field[]) => list.filter(([key]) => Boolean(active.observations[key]));
  const known = new Set(primary.map(([key]) => key));
  const extra = Object.keys(active.observations).filter(key => !known.has(key)).map(key => [key, fieldLabel(key)] as const);
  const missing = active.unknownFields.map(key => [key, fieldLabel(key)] as const);
  return <>
    {!!visible(attributes).length && <section className="data-section" aria-labelledby="attributes-title">
      <h2 id="attributes-title">Atributos e defesas</h2>
      <FieldTable active={active} list={visible(attributes)} />
    </section>}
    {!!visible(resistances).length && <section className="data-section" aria-labelledby="resistances-title">
      <h2 id="resistances-title">Resistências</h2>
      <FieldTable active={active} list={visible(resistances)} />
    </section>}
    {extra.length > 0 && <section className="data-section" aria-labelledby="other-title">
      <h2 id="other-title">Dados adicionais</h2>
      <FieldTable active={active} list={extra} />
    </section>}
    {!!missing.length && <Disclosure label={"Campos sem leitura (" + missing.length + ")"} className="unknown-disclosure">
      <FieldTable active={active} list={missing} />
    </Disclosure>}
  </>;
}

export function Equipment({ active, busy, act, reloadAvailable, pobNotice }: {
  active: Character | null; busy: boolean; act: Act; reloadAvailable: boolean; pobNotice?:string;
}) {
  const [text, setText] = useState("");
  if (!active) return <p className="empty-note">Crie ou selecione um personagem para guardar uma referência e itens.</p>;
  return <div className="detail-stack">
    <section aria-labelledby="equipment-title">
      <h2 id="equipment-title">Referência do PoB2</h2>
      <PobLink key={active.id} active={active} busy={busy} act={act} notice={pobNotice} />
      <p>Você também pode importar um arquivo ou usar Generate → Copy no PoB2 e colar o código.</p>
      <div className="toolbar">
        <Button className="action primary" disabled={busy} onClick={() => void act("build.paste", { profileId: active.id })}>
          <ClipboardPaste size={16} aria-hidden /> Colar código do PoB2
        </Button>
        {reloadAvailable && <Button className="action" disabled={busy}
          onClick={() => void act("build.reload", { profileId: active.id })}>Recarregar arquivo salvo</Button>}
        <Button className="action" disabled={busy} onClick={() => void act("build.import", { profileId: active.id })}>
          <FolderOpen size={16} aria-hidden /> {active.reference ? "Escolher arquivo" : "Importar build"}
        </Button>
      </div>
      {reloadAvailable && <p className="secondary">Salve no PoB2 e recarregue aqui. O arquivo fica associado ao perfil até fechar o Companion.</p>}
      {active.reference && <div className="reference">
        <p role="status">Referência importada em {timeLabel(active.reference.capturedAt)}</p>
        <ul className="candidate-list">
          {active.reference.equipment.map(item => <li key={item.slot}>
            <strong>{item.slot}</strong><p>{item.description}</p>
          </li>)}
        </ul>
        <Disclosure label="Ver referência do PoB2"><pre>{active.reference.sheet}</pre></Disclosure>
      </div>}
    </section>
    <section aria-labelledby="candidate-title">
      <h2 id="candidate-title">Itens em avaliação</h2>
      <p>Copie um item no jogo com Ctrl+C e cole o texto para registrar seus modificadores.</p>
      <form className="item-form" onSubmit={async event => {
        event.preventDefault();
        if (await act("item.add", { profileId: active.id, text })) setText("");
      }}>
        <label>Texto do item
          <textarea rows={3} value={text} onChange={event => setText(event.target.value)} maxLength={8193} required />
        </label>
        <Button type="submit" className="action" disabled={busy || !text.trim() || text.length > 8192}>
          <ClipboardPaste size={16} aria-hidden /> Registrar item
        </Button>
      </form>
      {!!active.candidates.length && <ul className="candidate-list">
        {active.candidates.map(item => <li key={item.id}>
          <Disclosure label={item.label}><p>{item.description}</p></Disclosure>
          <div className="toolbar">
            <span>{timeLabel(item.capturedAt)}</span>
            <Button className="action" disabled={busy} onClick={() => void act("characterDiscardItem", { profileId: active.id, id: item.id })}>
              Remover item
            </Button>
          </div>
        </li>)}
      </ul>}
    </section>
  </div>;
}

function PobLink({active,busy,act,notice}:{active:Character;busy:boolean;act:Act;notice?:string}) {
  const [name,setName]=useState(active.pobCharacter??active.label);
  const linked=active.pobCharacter;
  return <div className="setup-section">
    {linked && <div className="toolbar">
      <Button className="action primary" disabled={busy}
        onClick={()=>void act("build.refreshPob",{profileId:active.id})}>Atualizar do PoB2</Button>
      <span className="secondary">Vinculado a {linked}</span>
    </div>}
    <Disclosure label={linked?"Configurar ponte do PoB2":"Vincular personagem do PoB2"}>
      <p>Instale a ponte na sua instalação do PoB2 0.25.0 e reabra o PoB2. Deixe o PoB2 aberto e autorizado durante a atualização.</p>
      <form className="item-form" onSubmit={event=>{
        event.preventDefault();
        void act("characterPobLink",{profileId:active.id,name:name.trim()});
      }}>
        <label>Nome exato do personagem no jogo
          <input value={name} maxLength={48} onChange={event=>setName(event.target.value)} />
        </label>
        <div className="toolbar">
          <Button type="submit" className="action" disabled={busy || !/^[A-Za-z0-9_]{1,48}$/.test(name.trim())}>
            Vincular personagem
          </Button>
          <Button type="button" className="action" disabled={busy}
            onClick={()=>void act("pob.install")}>Instalar ponte no PoB2</Button>
        </div>
      </form>
    </Disclosure>
    {notice && <p role="status">{notice}</p>}
  </div>;
}

export function Setup({ state, hotkey, act, busy }: {
  state: CharacterState; hotkey: Hotkey; act: Act; busy: boolean;
}) {
  return <div className="detail-stack">
    <section className="setup-section" aria-labelledby="shortcut-title">
      <h2 id="shortcut-title">Atalho de captura</h2>
      <p>O atalho lê uma imagem do PoE2 em primeiro plano. A leitura acontece no computador.</p>
      <div className="shortcut-select"><span>Combinação</span>
        <ChoiceSelect label="Combinação" value={hotkey} disabled={busy}
          items={Object.entries(shortcuts).map(([value, parts]) => ({ value, label: parts.length ? parts.join(" + ") : "Desativado" }))}
          onChange={key => void act("capture.hotkey", { key })} />
      </div>
      {hotkey !== "off" && <p className="secondary">O atalho fica ativo até fechar o Companion.</p>}
    </section>
    <section className="setup-section" aria-labelledby="mcp-title">
      <div className="section-heading">
        <h2 id="mcp-title">Codex local</h2>
        <span className="access-state" data-enabled={state.accessEnabled}>
          <Radio size={16} aria-hidden /> {state.accessEnabled ? "Leitura liberada" : "Leitura bloqueada"}
        </span>
      </div>
      <p>O MCP consulta o estado do personagem selecionado após você liberar a leitura. Ao mudar de perfil, o acesso fica bloqueado.</p>
      <div className="toolbar">
        <Button className={state.accessEnabled ? "action" : "action primary"}
          disabled={busy || (!state.active && !state.accessEnabled)}
          onClick={() => void act("characterAccess", { enabled: !state.accessEnabled })}>
          {state.accessEnabled ? <Link2Off size={16} aria-hidden /> : <Terminal size={16} aria-hidden />}
          {state.accessEnabled ? "Retirar acesso" : "Liberar leitura"}
        </Button>
      </div>
      {!state.active && !state.accessEnabled && <p className="secondary">Selecione um personagem para liberar a leitura.</p>}
      {state.mcpCommand && <Disclosure label="Configurar no Codex" className="mcp-command">
        <p>Em Settings → MCP servers, adicione um servidor STDIO com os caminhos abaixo. Você também pode colar o bloco no config.toml.</p>
        <pre><code>{state.mcpCommand}</code></pre>
        <CopyButton value={state.mcpCommand} label="Copiar configuração" privateText />
      </Disclosure>}
      <Disclosure label="Configurar no ChatGPT web" className="mcp-command">
        <p>O ChatGPT web precisa de um workspace elegível e de um endpoint MCP remoto. A configuração STDIO acima é para o Codex local.</p>
        <CopyButton value={webMcpPrompt} label="Copiar pedido de configuração web" privateText />
      </Disclosure>
    </section>
    {state.active && <Session active={state.active} act={act} busy={busy} />}
  </div>;
}

const webMcpPrompt = [
  "Quero consultar meu personagem de Path of Exile 2 no ChatGPT web via MCP.",
  "O Regexile Companion já tem um servidor local STDIO somente leitura com a ferramenta get_current_character.",
  "Confira a disponibilidade de MCP personalizado e minhas permissões neste workspace.",
  "Se houver suporte, explique como conectar um endpoint remoto HTTPS autenticado ou um túnel oficial compatível.",
  "Preserve a revogação de acesso do Companion e limite a conexão à ferramenta de leitura.",
  "Não publique nada nem peça tokens, arquivos de configuração locais ou credenciais nesta conversa.",
].join("\n");

function Session({ active, act, busy }: { active: Character; act: Act; busy: boolean }) {
  const profileId = active.id;
  return <section className="setup-section" aria-labelledby="session-title">
    <h2 id="session-title">Registro da sessão</h2>
    <p>Abra o Client.txt para acrescentar eventos de área ou nível reconhecidos. Confira a qual personagem o evento se refere.</p>
    <div className="toolbar">
      <Button className="action" disabled={busy} onClick={() => void act("session.open", { profileId })}>Abrir Client.txt</Button>
      {!!active.session.length && <Button className="action" disabled={busy} onClick={() => void act("characterClearSession", { profileId })}>
        Remover eventos
      </Button>}
    </div>
    {!!active.session.length && <ul className="candidate-list">
      {active.session.map(signal => <li key={signal.text + signal.capturedAt}><p>{signal.text}</p></li>)}
    </ul>}
  </section>;
}
