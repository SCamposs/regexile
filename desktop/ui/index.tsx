import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@base-ui/react/button";
import { ScrollArea } from "@base-ui/react/scroll-area";
import { Tabs } from "@base-ui/react/tabs";
import { Activity, ArrowUpRight, Check, CircleAlert, Copy, Expand, Minus, Pin, ScanLine, Settings2, Shield, Square, X } from "lucide-react";
import { request, sendWindowAction, subscribe, type Capture, type CharacterState, type Hotkey, type WindowState } from "./protocol";
import { CaptureGuide, CharacterDetails, Equipment, Keys, Pending, ProfilePicker, Setup, type Act } from "./sections";
import { fieldLabel, timeLabel } from "./fields";
import brand from "../../src/brand.json";
import "./styles.css";

const { lockup, symbol } = brand;

const initialWindow: WindowState = { maximized: false, pinned: false, compact: false };
const initialState: CharacterState = { profiles: [], activeId: null, active: null, accessEnabled: false };

function Titlebar({ state }: { state: WindowState }) {
  return <header className="titlebar">
    <div className="title-drag" onMouseDown={event => {
      if (event.button === 0 && event.detail < 2) sendWindowAction("window.drag");
    }} onDoubleClick={() => sendWindowAction("window.maximize")}>
      <picture>
        <source media="(max-width: 400px)" srcSet={`./${symbol.file}`} width="27" height="27" />
        <img src={`./${lockup.file}`} width={116} height={Math.round(116 * lockup.height / lockup.width)}
          alt="Regexile" draggable={false} />
      </picture>
      <small>Companion</small>
    </div>
    <div className="window-actions" role="group" aria-label="Controles da janela">
      <Button className="window-button pin" aria-label="Fixar janela" aria-pressed={state.pinned}
        title="Fixar janela" onClick={() => sendWindowAction("window.pin", { pinned: !state.pinned })}>
        <Pin size={15} aria-hidden />
      </Button>
      <Button className="window-button" aria-label="Minimizar" title="Minimizar" onClick={() => sendWindowAction("window.minimize")}>
        <Minus size={15} aria-hidden />
      </Button>
      <Button className="window-button" aria-label={state.maximized ? "Restaurar" : "Maximizar"}
        title={state.maximized ? "Restaurar" : "Maximizar"} onClick={() => sendWindowAction("window.maximize")}>
        {state.maximized ? <Copy size={13} aria-hidden /> : <Square size={13} aria-hidden />}
      </Button>
      <Button className="window-button close" aria-label="Fechar" title="Fechar" onClick={() => sendWindowAction("window.close")}>
        <X size={16} aria-hidden />
      </Button>
    </div>
  </header>;
}

function Receipt({ capture, compact }: { capture: Capture; compact: boolean }) {
  const Icon = capture.status === "done" ? Check : capture.status === "error" ? CircleAlert : ScanLine;
  const title = capture.status === "working" ? "Lendo o painel" : capture.status === "error" ? "Captura indisponível" : "Captura processada";
  return <div className="receipt" data-status={capture.status}>
    <div className="receipt-message" role="status"><Icon size={18} aria-hidden />
      <div><strong>{title}</strong>{capture.message && <p>{capture.message}</p>}</div>
    </div>
    {compact && <Button className="action" onClick={() => sendWindowAction("window.compact", { compact: false })}>
      Ver detalhes <ArrowUpRight size={14} aria-hidden />
    </Button>}
  </div>;
}

function App() {
  const [state, setState] = useState(initialState);
  const [windowState, setWindowState] = useState(initialWindow);
  const [hotkey, setHotkey] = useState<Hotkey>("off");
  const [capture, setCapture] = useState<Capture | null>(null);
  const [tab, setTab] = useState("character");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const viewport = useRef<HTMLDivElement>(null);

  function openTab(next: string) {
    setTab(next);
    setError("");
  }

  useEffect(() => { viewport.current?.scrollTo({ top: 0 }); }, [tab]);

  function update(next: CharacterState, keepPending = false) {
    setState(current => ({
      ...next,
      mcpCommand: next.mcpCommand ?? current.mcpCommand,
      pendingCapture: next.pendingCapture ?? (keepPending ? current.pendingCapture : undefined),
    }));
    if (next.hotkey) setHotkey(next.hotkey);
  }

  useEffect(() => {
    let live = true;
    const unsubscribe = subscribe(event => {
      if (event.event === "state") {
        update(event.data);
        if (event.data.pendingCapture) openTab("character");
      } else if (event.event === "window") {
        setWindowState(event.data);
      } else if (event.event === "capture") {
        setCapture(event.data);
      }
    });
    void request<CharacterState>("app.read").then(next => {
      if (live) { update(next); setReady(true); }
    }).catch((failure: unknown) => {
      if (live) setError(failure instanceof Error ? failure.message : "Não foi possível carregar o estado.");
    });
    return () => { live = false; unsubscribe(); };
  }, []);

  const act: Act = async (action, payload) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      if (action === "capture.hotkey") {
        const result = await request<{ key: Hotkey } | undefined>(action, payload);
        const key = result?.key ?? (payload as { key?: Hotkey } | undefined)?.key;
        if (key) setHotkey(key);
      } else {
        const next = await request<CharacterState>(action, payload);
        update(next, !["capture.confirm", "capture.discard"].includes(action));
        if (action === "capture.confirm" && !next.pendingCapture && next.updatedFields?.length) {
          const fields = next.updatedFields?.map(fieldLabel).join(", ");
          setCapture({ status: "done", message: "Atualizados · " + fields });
        }
        if (action === "capture.discard") setCapture(null);
      }
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "A ação não foi concluída.");
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const { active, pendingCapture } = state;
  const hasObservations = active && Object.keys(active.observations).length > 0;
  const interact = busy || capture?.status === "working" || !ready;

  return <div className="frame" data-compact={windowState.compact}>
    <Titlebar state={windowState} />
    {windowState.compact ? <main className="compact-body">
      {capture ? <Receipt capture={capture} compact /> :
        <Button className="action" onClick={() => sendWindowAction("window.compact", { compact: false })}>
          <Expand size={14} aria-hidden /> Voltar ao personagem
        </Button>}
    </main> : <Tabs.Root className="workspace" render={<main />} value={tab} onValueChange={openTab}>
      <Tabs.List className="nav" aria-label="Seções do Companion">
        <Tabs.Tab className="nav-tab" value="character"><Activity size={16} aria-hidden /> Personagem</Tabs.Tab>
        <Tabs.Tab className="nav-tab" value="gear"><Shield size={16} aria-hidden /> Equipamento</Tabs.Tab>
        <Tabs.Tab className="nav-tab" value="setup"><Settings2 size={16} aria-hidden /> Ajustes</Tabs.Tab>
      </Tabs.List>
      {capture && <Receipt capture={capture} compact={false} />}
      {error && <div className="inline-error" role="alert"><CircleAlert size={16} aria-hidden /> {error}</div>}
      {!error && !ready && <div className="loading" role="status">Carregando o estado local…</div>}
      {ready && <ScrollArea.Root className="scroll-region">
        <ScrollArea.Viewport className="scroll-viewport" ref={viewport}>
          <ScrollArea.Content className="scroll-content">
            <div className="content">
              <Tabs.Panel className="tab-panel" value="character">
                <div className="character-heading">
                  <div><h1>{active?.label ?? "Personagem"}</h1>
                    {active?.lastCaptureAt && <p>Última captura · {timeLabel(active.lastCaptureAt)}</p>}
                  </div>
                  {hasObservations && hotkey !== "off" && <Keys hotkey={hotkey} />}
                </div>
                <ProfilePicker profiles={state.profiles} activeId={state.activeId} busy={interact} act={act} />
                {pendingCapture && <Pending capture={pendingCapture} active={active} busy={interact} act={act}
                  discard={() => void act("capture.discard")} />}
                {hasObservations ? <CharacterDetails active={active} /> : !pendingCapture &&
                  <CaptureGuide hotkey={hotkey} onSettings={() => openTab("setup")} />}
                {state.notice && <p className="aside-note" role="status">{state.notice}</p>}
              </Tabs.Panel>
              <Tabs.Panel className="tab-panel" value="gear">
                <div className="character-heading"><h1>Equipamento</h1></div>
                <Equipment active={active} busy={interact} act={act} reloadAvailable={state.referenceReloadAvailable === true} pobNotice={state.pobNotice} />
              </Tabs.Panel>
              <Tabs.Panel className="tab-panel" value="setup">
                <div className="character-heading"><h1>Ajustes</h1></div>
                <Setup state={state} hotkey={hotkey} busy={interact} act={act} />
              </Tabs.Panel>
            </div>
          </ScrollArea.Content>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar className="scrollbar" orientation="vertical">
          <ScrollArea.Thumb className="scroll-thumb" />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>}
    </Tabs.Root>}
  </div>;
}

createRoot(document.getElementById("root")!).render(<App />);
