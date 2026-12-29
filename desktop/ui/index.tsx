import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@base-ui/react/button";
import { Dialog } from "@base-ui/react/dialog";
import { ScrollArea } from "@base-ui/react/scroll-area";
import { Tabs } from "@base-ui/react/tabs";
import { CircleAlert, Copy, Minus, Pin, Square, X } from "lucide-react";
import { linuxHost, request, sendWindowAction, subscribe, type CharacterState, type WindowState } from "./protocol";
import { ProfilePicker, type Act } from "./sections";
import { Setup } from "./settings";
import { QuickFind } from "./quick-find";
import { forget, type SetupTab, type BuildDestination } from "./session";
import { BuildPanel } from "./build-panel";
import { Opening } from "./opening";
import { UpdateConfirmation, useCompanionUpdates } from "./updates";
import brand from "../../src/brand.json";
import "./styles.css";

const { lockup, symbol } = brand;

const initialWindow: WindowState = { maximized: false, pinned: false };

// The map handles its own zoom. Everywhere else Ctrl+wheel is a no-op.
window.addEventListener("wheel", event => {
  if (event.ctrlKey) event.preventDefault();
}, { passive: false });
const initialState: CharacterState = { profiles: [], activeId: null, active: null, accessEnabled: false };

function Titlebar({ state, available, onUpdate, opening }: {state: WindowState;available?:string|null;onUpdate():void;opening:React.ReactNode}) {
  const press = useRef<{x:number;y:number} | null>(null);
  return <header className="titlebar">
    <div className="title-drag" onMouseDown={event => {
      if (event.button !== 0 || event.detail > 1) return;
      if (linuxHost) press.current={x:event.clientX,y:event.clientY};
      else sendWindowAction("window.drag");
    }} onMouseMove={event => {
      // Leave stationary clicks with WebKit so a double click can still maximize.
      const start=press.current;
      if (!start || !(event.buttons & 1) || Math.hypot(event.clientX-start.x,event.clientY-start.y)<4) return;
      press.current=null;
      sendWindowAction("window.drag");
    }} onMouseUp={()=>{press.current=null;}} onDoubleClick={() => sendWindowAction("window.maximize")}>
      <picture>
        <source media="(max-width: 400px)" srcSet={`./${symbol.file}`} width="27" height="27" />
        <img src={`./${lockup.file}`} width={116} height={Math.round(116 * lockup.height / lockup.width)}
          alt="Regexile" draggable={false} />
      </picture>
      {opening}
      <small>Companion</small>
    </div>
    {available && <Button className="window-update" aria-label={`Nova versão ${available} disponível`}
      title={`Atualizar para ${available}`} onClick={onUpdate}>
      <span className="window-update-dot" aria-hidden /><span>Atualização disponível</span>
    </Button>}
    <div className="window-actions" role="group" aria-label="Controles da janela">
      {!linuxHost && <Button className="window-button pin" aria-label="Fixar janela" aria-pressed={state.pinned}
        title="Fixar janela" onClick={() => sendWindowAction("window.pin", { pinned: !state.pinned })}>
        <Pin size={15} aria-hidden />
      </Button>}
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
  const [setupTab,setSetupTab]=useState<SetupTab>("general");
  const [destination,setDestination]=useState<{profile:string;target:BuildDestination}>();
  const [profilesOpen,setProfilesOpen]=useState(false);
  const [finding,setFinding]=useState(false);
  const stateVersion=useRef(0);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const busyRef = useRef(false);
  const viewport = useRef<HTMLDivElement>(null);

  function openTab(next: string) {
    setTab(next);
    setError("");
  }

  function toBuild(dest?:BuildDestination) {
    openTab("build");
    setDestination(dest && state.activeId ? {profile:state.activeId,target:dest} : undefined);
    viewport.current?.scrollTo({top:0});
  }
  function toSetup(next:SetupTab) {
    setSetupTab(next);
    openTab("setup");
  }

  useEffect(() => { viewport.current?.scrollTo({ top: 0 }); }, [tab]);

  function update(next: CharacterState) {
    stateVersion.current++;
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
    const start=stateVersion.current;
    void request<CharacterState>("app.read").then(next => {
      if (live) { if(start===stateVersion.current) update(next); setReady(true); }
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
    const start=stateVersion.current;
    try {
      const next=await request<CharacterState>(action, payload);
      if(start!==stateVersion.current && action==="build.update") {
        const readAt=stateVersion.current;
        const latest=await request<CharacterState>("app.read");
        if(readAt===stateVersion.current) update(latest);
      } else update(next);
      if(action==="characterDelete" && state.activeId) forget(state.activeId);
      if(["characterCreate","characterSelect","characterDelete"].includes(action)){
        setDestination(undefined);
        setProfilesOpen(false);
        openTab("build");
      }
      return true;
    } catch (failure) {
      if(start===stateVersion.current || action!=="build.update")
        setError(failure instanceof Error ? failure.message : "A ação não foi concluída.");
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const { active } = state;
  const interact = busy || !ready || updates.state?.phase==="downloading" || updates.state?.phase==="restarting";

  const picker=<ProfilePicker profiles={state.profiles} activeId={state.activeId} busy={interact} act={act} error={error}/>;
  return <div className="frame">
    <Titlebar state={windowState} available={updates.state?.available} onUpdate={()=>updates.show()}
      opening={<Opening ready={ready}/>}/>
    <UpdateConfirmation updates={updates} busy={busy} />
    <QuickFind open={finding} setOpen={setFinding} state={state} busy={interact} act={act} toBuild={toBuild} toSetup={toSetup}/>
    <Tabs.Root className="workspace" render={<main />} value={tab} onValueChange={openTab}>
      <div className="navigation-strip">
      <Tabs.List className="nav" aria-label="Seções do Companion">
        <Tabs.Tab className="nav-tab" value="build">Build</Tabs.Tab>
        <Tabs.Tab className="nav-tab" value="setup">Ajustes</Tabs.Tab>
        <Tabs.Indicator className="tab-indicator" />
      </Tabs.List>
      <div className="nav-utils">
        <Button onClick={()=>setFinding(true)} aria-keyshortcuts="Control+k">Buscar <kbd>Ctrl K</kbd></Button>
        {active && <Dialog.Root open={profilesOpen} onOpenChange={setProfilesOpen}>
          <Dialog.Trigger>Personagens</Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Backdrop className="confirm-backdrop"/>
            <Dialog.Popup className="confirm-popup manage-profiles">
              <div className="section-heading"><Dialog.Title>Personagens</Dialog.Title>
                <Dialog.Close aria-label="Fechar personagens" className="action"><X size={16}/></Dialog.Close></div>
              {picker}
              {error && <p role="alert" className="build-error">{error}</p>}
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>}
      </div>
      </div>
      {error && <div className="inline-error" role="alert"><CircleAlert size={16} aria-hidden /><span>{error}</span></div>}
      {!error && !ready && <div className="loading" role="status">Carregando o estado local…</div>}
      {ready && <ScrollArea.Root className="scroll-region">
        <ScrollArea.Viewport className="scroll-viewport" ref={viewport}>
          <ScrollArea.Content className="scroll-content">
            <div className="content" data-page={tab}>
              <Tabs.Panel className="tab-panel" value="build" keepMounted>
                {!active && !profilesOpen && picker}
                {state.notice && <p className="profile-status" role="status">{state.notice}</p>}
                <BuildPanel active={active} busy={interact} act={act} notice={state.pobNotice}
                  destination={destination && destination.profile===active?.id?destination.target:undefined} onNavigate={toBuild} onSetup={toSetup}
                  pobConfigured={state.pobConfigured===true} analysisEnabled={state.analysisEnabled===true}
                  passivePlan={state.passivePlan} passivePlanEnabled={state.passivePlanEnabled===true}
                  gearPlanId={state.gearPlanId}
                />
              </Tabs.Panel>
              <Tabs.Panel className="tab-panel" value="setup">
                <Setup key={setupTab} initialTab={setupTab} state={state} busy={interact} act={act} updates={updates}/>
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
