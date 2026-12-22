import { useEffect, useRef, useState } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Button } from "@base-ui/react/button";
import { Switch } from "@base-ui/react/switch";
import { request, subscribe, type UpdateState } from "./protocol";

export function useCompanionUpdates() {
  const [state,setState]=useState<UpdateState>();
  const [failure,setFailure]=useState("");
  const [open,setOpen]=useState(false);
  const trigger=useRef<HTMLElement|null>(null);
  useEffect(()=>{
    let live=true;
    let receivedEvent=false;
    const unsubscribe=subscribe(event=>{
      if(event.event==="updates" && live) {
        receivedEvent=true;
        setState(event.data);
      }
    });
    void request<UpdateState>("updates.status").then(next=>{
      if(live && !receivedEvent) setState(next);
    }).catch(()=>{if(live && !receivedEvent) setFailure("Não foi possível consultar o atualizador.");});
    return ()=>{live=false;unsubscribe();};
  },[]);

  async function command(action:string,payload?:object) {
    setFailure("");
    try { setState(await request<UpdateState>(action,payload)); }
    catch { setFailure("A atualização não pôde continuar. Tente novamente."); }
  }
  function show() {
    trigger.current=document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }
  return {state,failure,open,setOpen,show,trigger,command};
}

type Updates = ReturnType<typeof useCompanionUpdates>;

export function UpdateSettings({ updates }: {updates:Updates}) {
  const {state,failure,command,show}=updates;
  const checking=state?.phase==="checking";
  const installing=state?.phase==="downloading" || state?.phase==="restarting";
  return <section className="setup-section update-settings" aria-labelledby="updates-heading">
    <div className="section-heading">
      <div><h2 id="updates-heading">Atualizações</h2>{state && <p>Versão instalada {state.version}</p>}</div>
      <div className="toolbar">
        <Button className="action" disabled={checking||installing} onClick={()=>void command("updates.check")}>
          {checking ? "Verificando…" : "Verificar agora"}
        </Button>
        {state?.available && <Button className="action primary" disabled={checking||installing} onClick={show}>
          Atualizar para {state.available}
        </Button>}
      </div>
    </div>
    <div className="section-heading mcp-setting">
      <div><p id="updates-periodic">Verificar a cada hora</p>
        <p id="updates-periodic-description">O Companion também verifica ao abrir.</p></div>
      <Switch.Root className="mcp-switch" aria-labelledby="updates-periodic" aria-describedby="updates-periodic-description"
        checked={state?.periodic??true} disabled={!state||installing}
        onCheckedChange={enabled=>void command("updates.periodic",{enabled})}>
        <Switch.Thumb className="mcp-switch-thumb" />
      </Switch.Root>
    </div>
    {(state?.error || failure) && <p className="build-error" role="alert">{state?.error||failure}</p>}
    {!state?.error && !failure && (state?.result || state?.phase==="up_to_date") && <p role="status">
      {state.result ?? "Você já tem a versão mais recente."}
    </p>}
  </section>;
}

export function UpdateConfirmation({ updates, busy }: {updates:Updates;busy:boolean}) {
  const {state,failure,open,setOpen,trigger,command}=updates;
  const cancel=useRef<HTMLButtonElement>(null);
  const installing=state?.phase==="downloading" || state?.phase==="restarting";
  return <AlertDialog.Root open={open} onOpenChange={next=>{if(!installing)setOpen(next);}}>
    <AlertDialog.Portal>
      <AlertDialog.Backdrop className="confirm-backdrop" />
      <AlertDialog.Popup className="confirm-popup update-popup" initialFocus={cancel} finalFocus={()=>trigger.current??true}>
        <AlertDialog.Title>{state?.available ? `Atualizar para ${state.available}?` : "Atualizar o Companion"}</AlertDialog.Title>
        <AlertDialog.Description>O Companion vai baixar a nova versão e reiniciar assim que a atualização estiver pronta.</AlertDialog.Description>
        {installing && <div className="update-progress">
          <p role="status">{state.phase==="restarting" ? "Reiniciando o Companion…" : `Baixando atualização · ${state.progress}%`}</p>
          <div role="progressbar" aria-label="Progresso do download" aria-valuemin={0} aria-valuemax={100} aria-valuenow={state.progress}>
            <span style={{width:`${state.progress}%`}} />
          </div>
        </div>}
        {(state?.error || failure) && <p className="confirm-error" role="alert">{state?.error||failure}</p>}
        {!installing && <div className="toolbar confirm-actions">
          <AlertDialog.Close ref={cancel} className="action">Agora não</AlertDialog.Close>
          <Button className="action primary" disabled={busy || state?.phase!=="available"}
            onClick={()=>void command("updates.install",{version:state?.available})}>Atualizar e reiniciar</Button>
        </div>}
      </AlertDialog.Popup>
    </AlertDialog.Portal>
  </AlertDialog.Root>;
}
