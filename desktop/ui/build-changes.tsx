import { useEffect, useState } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Button } from "@base-ui/react/button";
import { Disclosure } from "../../src/components/disclosure";
import { BuildContextItem } from "./build-context";
import type { localBuildChanges } from "../../src/companion/character-state";
import { request } from "./protocol";
import { slotLabel } from "./equipped-gear";
import { timeLabel } from "./fields";
import type { Act } from "./sections";

type Report=Awaited<ReturnType<typeof localBuildChanges>>;
type View=NonNullable<Report["view"]>;
const label=(target:View["active"][number])=>target.kind==="gear" ? slotLabel(target.slot) : `Encaixe no nó ${target.nodeId}`;
const keyFor=(target:View["active"][number])=>target.kind==="gear" ? "slot:"+target.slot : "jewel:"+target.nodeId;
const statuses={approved:"Confirmada",rejected:"Rejeitada",incorporated:"Incorporada pelo PoB2",stale:"Expirada"};
const origins={companion:"Companion",local_mcp:"MCP local",pob:"PoB2"};
const reviewLabels={compatible:"Pode ser mantida",conflict:"Conflito com o item importado",suspended:"Seleção ou encaixe indisponível"};

export function BuildChanges({profileId,revision,busy,act}:{
  profileId:string;revision?:string;busy:boolean;act:Act;
}) {
  const [report,setReport]=useState<Report>();
  const [reload,setReload]=useState(0);
  const [confirm,setConfirm]=useState<{action:"buildUndo"|"buildRestore";id?:string}>();
  const view=report?.profileId===profileId && report.view?.revision===revision ? report.view : undefined;
  useEffect(()=>{
    let active=true, fetching=false;
    async function read() {
      if(fetching || !active || document.hidden) return;
      fetching=true;
      try {
        const next=await request<Report>("corrections.status");
        if (active && next?.profileId===profileId) setReport(next);
      } catch { /* Existing state remains visible during a background refresh. */ }
      finally { fetching=false; }
    }
    void read();
    const interval=window.setInterval(()=>void read(),4500);
    return ()=>{active=false;window.clearInterval(interval);};
  },[profileId,revision,reload]);
  if (!view) return null;
  const {pending,history,review,active}=view;
  async function action(name:string,params:object={}) {
    if (await act(name,{profileId,revision,...params})) setReload(value=>value+1);
  }
  const last=history.find(entry=>entry.reference===view?.reference&&entry.status==="approved");
  return <BuildContextItem name="changes" label={pending ? "Revisar proposta do MCP local" : review.length ? "Revisar correções após importação" : "Correções e histórico"}>
      <p>{active.length ? `${active.length} correção(ões) na build efetiva.` : "A build usa a referência importada."} As correções afetam somente o Companion.</p>
      {pending && <div className="build-changes-review">
        <h3>Proposta do MCP local</h3>
        {!view.canApprove && <p role="status">A proposta expirou. Rejeite e solicite outra.</p>}
        {pending.changes.map(change=><div key={keyFor(change.target)} className="build-change-item">
          <strong>{label(change.target)}</strong>
          <div className="build-change-diff">
            <div><small>Antes</small><p>{change.before}</p></div>
            <div><small>Depois</small><p>{change.after}</p></div>
          </div>
          {(change.beforeText || change.afterText) && <Disclosure label="Ver texto do item">
            {change.beforeText && <pre>{change.beforeText}</pre>}
            {change.afterText && <pre>{change.afterText}</pre>}
          </Disclosure>}
        </div>)}
        <p>A aprovação registra os itens. Os efeitos dependem do suporte do motor PoB2.</p>
        <div className="toolbar">
          <Button className="action primary" disabled={busy||!view.canApprove} onClick={()=>void action("buildApprove",{id:pending.id})}>Aprovar alterações</Button>
          <Button className="action" disabled={busy} onClick={()=>void action("buildReject",{id:pending.id})}>Rejeitar</Button>
        </div>
      </div>}
      {review.map(entry=><div key={keyFor(entry.target)} className="build-change-item">
        <strong>{label(entry.target)} · {reviewLabels[entry.status]}</strong>
        <p>{entry.description}</p>
        <div className="toolbar">
          {entry.status==="compatible" && <Button className="action" disabled={busy}
            onClick={()=>void action("buildReconcile",{target:keyFor(entry.target),keep:true})}>Manter correção</Button>}
          <Button className="action" disabled={busy}
            onClick={()=>void action("buildReconcile",{target:keyFor(entry.target),keep:false})}>Usar referência atual</Button>
        </div>
      </div>)}
      {(last || !!active.length) && <div className="toolbar">
        {last && <Button className="action" disabled={busy} onClick={()=>setConfirm({action:"buildUndo",id:last.id})}>Desfazer última alteração</Button>}
        {!!active.length && <Button className="action" disabled={busy} onClick={()=>setConfirm({action:"buildRestore"})}>Restaurar referência</Button>}
      </div>}
      {history.length ? <Disclosure label="Ver histórico">
        {history.map((entry,index)=><div key={entry.id} className="build-change-item">
          <strong>{statuses[entry.status]} · {origins[entry.origin]}</strong>
          <small>{timeLabel(entry.at)}</small>
          {entry.changes.map(change=><p key={keyFor(change.target)}>{label(change.target)} · {change.before} → {change.after}</p>)}
          {entry.reference===view?.reference && entry.status==="approved" && !history.slice(0,index).some(later=>
            later.status==="approved" && later.changes.some(change=>entry.changes.some(old=>keyFor(old.target)===keyFor(change.target)))) &&
            <Button className="action" disabled={busy} onClick={()=>setConfirm({action:"buildUndo",id:entry.id})}>Reverter esta alteração</Button>}
        </div>)}
      </Disclosure> : <p>As alterações aprovadas e revertidas aparecem aqui.</p>}
      <AlertDialog.Root open={!!confirm} onOpenChange={open=>{if(!open)setConfirm(undefined);}}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="confirm-backdrop" />
          <AlertDialog.Popup className="confirm-popup">
            <AlertDialog.Title>{confirm?.action==="buildRestore"?"Restaurar referência importada?":"Reverter alteração?"}</AlertDialog.Title>
            <AlertDialog.Description>A build será atualizada e a operação ficará registrada no histórico.</AlertDialog.Description>
            <div className="toolbar confirm-actions">
              <AlertDialog.Close className="action">Cancelar</AlertDialog.Close>
              <Button className="action primary" disabled={busy} onClick={async ()=>{
                if(confirm) { await action(confirm.action,confirm.id?{id:confirm.id}:{}); setConfirm(undefined); }
              }}>Confirmar</Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
  </BuildContextItem>;
}
