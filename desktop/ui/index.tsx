import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@base-ui/react/button";
import { ScrollArea } from "@base-ui/react/scroll-area";
import { Tabs } from "@base-ui/react/tabs";
import { CircleAlert, Copy, Minus, Pin, Square, X } from "lucide-react";
import { request, sendWindowAction, subscribe, type CharacterState, type WindowState } from "./protocol";
import { ProfilePicker, Setup, type Act } from "./sections";
import { BuildPanel } from "./build-panel";
import { UpdateConfirmation, UpdateSettings, useCompanionUpdates } from "./updates";
import brand from "../../src/brand.json";
import "./styles.css";

const { lockup, symbol } = brand;

const initialWindow: WindowState = { maximized: false, pinned: false };

// The map handles its own zoom. Everywhere else Ctrl+wheel is a no-op.
window.addEventListener("wheel", event => {
  if (event.ctrlKey) event.preventDefault();
}, { passive: false });
const initialState: CharacterState = { profiles: [], activeId: null, active: null, accessEnabled: false };

function Titlebar({ state, available, onUpdate }: {state: WindowState;available?:string|null;onUpdate():void}) {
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
    {available && <Button className="window-update" aria-label={`Nova versão ${available} disponível`}
      title={`Atualizar para ${available}`} onClick={onUpdate}>
      <span className="window-update-dot" aria-hidden /><span>Atualização disponível</span>
    </Button>}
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

function App() {
  const updates=useCompanionUpdates();
  const [state, setState] = useState(initialState);
  const [windowState, setWindowState] = useState(initialWindow);
  const [tab, setTab] = useState("build");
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

  function update(next: CharacterState) {
    setState(current => ({
      ...next,
      mcpCommand: next.mcpCommand ?? current.mcpCommand,
      pobConfigured: next.pobConfigured ?? current.pobConfigured,
      pobNotice: next.pobNotice ?? current.pobNotice,
    }));
  }

  useEffect(() => {
    let live = true;
    const unsubscribe = subscribe(event => {
      if (event.event === "state") {
        update(event.data);
      } else if (event.event === "window") {
        setWindowState(event.data);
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
      update(await request<CharacterState>(action, payload));
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "A ação não foi concluída.");
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const { active } = state;
  const interact = busy || !ready || updates.state?.phase==="downloading" || updates.state?.phase==="restarting";

  return <div className="frame">
    <Titlebar state={windowState} available={updates.state?.available} onUpdate={()=>updates.show()} />
    <UpdateConfirmation updates={updates} busy={busy} />
    <Tabs.Root className="workspace" render={<main />} value={tab} onValueChange={openTab}>
      <Tabs.List className="nav" aria-label="Seções do Companion">
        <Tabs.Tab className="nav-tab" value="build">Build</Tabs.Tab>
        <Tabs.Tab className="nav-tab" value="setup">Ajustes</Tabs.Tab>
      </Tabs.List>
      {error && <div className="inline-error" role="alert"><CircleAlert size={16} aria-hidden /><span>{error}</span></div>}
      {!error && !ready && <div className="loading" role="status">Carregando o estado local…</div>}
      {ready && <ScrollArea.Root className="scroll-region">
        <ScrollArea.Viewport className="scroll-viewport" ref={viewport}>
          <ScrollArea.Content className="scroll-content">
            <div className="content" data-page={tab}>
              <Tabs.Panel className="tab-panel" value="build">
                <ProfilePicker profiles={state.profiles} activeId={state.activeId} busy={interact} act={act} error={error} />
                {state.notice && <p className="profile-status" role="status">{state.notice}</p>}
                <BuildPanel active={active} busy={interact} act={act} notice={state.pobNotice}
                  pobConfigured={state.pobConfigured===true} analysisEnabled={state.analysisEnabled===true}
                  passivePlan={state.passivePlan} passivePlanEnabled={state.passivePlanEnabled===true}
                  onMcp={() => openTab("setup")} />
              </Tabs.Panel>
              <Tabs.Panel className="tab-panel" value="setup">
                <div className="character-heading"><h1>Ajustes</h1></div>
                <UpdateSettings updates={updates} />
                <Setup state={state} busy={interact} act={act} />
              </Tabs.Panel>
            </div>
          </ScrollArea.Content>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar className="scrollbar" orientation="vertical">
          <ScrollArea.Thumb className="scroll-thumb" />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>}
    </Tabs.Root>
  </div>;
}

createRoot(document.getElementById("root")!).render(<App />);
