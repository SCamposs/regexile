import { useEffect, useRef, useState } from "react";
import { Button } from "@base-ui/react/button";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { Input } from "./controls";
import { slotLabel } from "./equipped-gear";
import type { CharacterState } from "./protocol";
import type { BuildDestination, SetupTab } from "./session";
import type { Act } from "./sections";

type NodeEntry = {id:number; name:string; search:string};
const normalize=(text:string)=>text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();

export function QuickFind({state,open,setOpen,act,busy,toSetup,toBuild}:{
  state:CharacterState;open:boolean;setOpen(open:boolean):void;act:Act;busy:boolean;
  toSetup(tab:SetupTab):void;toBuild(destination?:BuildDestination):void;
}) {
  const input=useRef<HTMLInputElement>(null);
  const [query,setQuery]=useState("");
  const [nodes,setNodes]=useState<NodeEntry[]>([]);
  const [failed,setFailed]=useState(false);
  const [index,setIndex]=useState(0);
  const {active,profiles}=state;
  const reference=active?.reference;
  useEffect(()=>{
    if(!open || !reference || nodes.length) return;
    const controller=new AbortController();
    fetch("./game-assets/poe2-pob-tree-1-0.json",{signal:controller.signal})
      .then(response=>response.json()).then(data=>{
        if(controller.signal.aborted) return;
        setNodes(data.nodes.map(({id,name,variants}:{id:number;name:string;variants?:Record<string,{name:string}>})=>({
          id,name,search:normalize([name,...Object.values(variants??{}).map(item=>item.name)].join(" ")),
        })));
        setFailed(false);
      }).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[open,reference,nodes.length]);
  useEffect(()=>{
    function shortcut(event:KeyboardEvent) {
      if(!event.ctrlKey || event.key.toLowerCase()!=="k" || event.altKey || event.isComposing) return;
      const overlays=document.querySelectorAll('[role="alertdialog"],[role="dialog"],[role="listbox"]');
      if(Array.from(overlays).some(el=>el.getClientRects().length&&!el.closest("[hidden],[aria-hidden=true]"))) return;
      event.preventDefault();
      setOpen(true);
    }
    window.addEventListener("keydown",shortcut);
    return ()=>window.removeEventListener("keydown",shortcut);
  },[setOpen]);
  function changeOpen(next:boolean){
    if(!next){setQuery("");setIndex(0);}
    setOpen(next);
  }

  type Action={kind:string;name:string;run():void;alias?:string};
  const commands:Action[]=[
    {kind:"Build",name:"Visão geral",run:()=>toBuild({tab:"overview"})},
    ...(["gear","tree","history","economy"] as const).flatMap((tab,i)=>reference?[{
      kind:"Build",name:["Equipamento","Árvore","Histórico","Economia"][i],run:()=>toBuild({tab})
    }]:[]),
    ...(["general","pob","mcp"] as const).map((tab,i)=>({
      kind:"Ajustes",name:["Geral e atualizações","PoB2","MCP"][i],run:()=>toSetup(tab)
    })),
    ...profiles.filter(p=>p.id===active?.id || !busy).map(p=>({
      kind:"Personagem",name:p.label,run:()=>{
        if(p.id===active?.id) toBuild();
        else void act("characterSelect",{id:p.id}).then(ok=>{if(ok)toBuild();});
      }
    })),
    ...(reference?.equipment??[]).map(({slot,description})=>({
      kind:"Equipamento",name:slotLabel(slot),alias:slot+" "+(description??""),run:()=>toBuild({tab:"gear",slot})
    })),
  ];
  const term=normalize(query.trim());
  const results=commands.filter(item=>normalize(item.name+" "+item.kind+" "+(item.alias??"")).includes(term));
  if(term && reference) {
    for(const node of nodes) {
      if(!(term.startsWith("#") ? "#"+node.id===term : node.search.includes(term))) continue;
      results.push({kind:"Passiva",name:node.name+" · #"+node.id,run:()=>toBuild({tab:"tree",node:node.id})});
      if(results.length>=50) break;
    }
  }
  const current=Math.min(index,results.length-1);
  function choose(action:Action) {changeOpen(false);action.run();}
  useEffect(()=>{if(open)document.getElementById("command-"+current)?.scrollIntoView({block:"nearest"});},[current,open,query]);
  return <Dialog.Root open={open} onOpenChange={changeOpen}>
    <Dialog.Portal>
      <Dialog.Backdrop className="confirm-backdrop"/>
      <Dialog.Popup className="confirm-popup command-pop" initialFocus={input}>
        <div className="section-heading"><Dialog.Title>Ir para</Dialog.Title>
          <Dialog.Close className="action" aria-label="Fechar busca"><X size={15}/></Dialog.Close></div>
        <Input ref={input} type="search" aria-label="Buscar no Companion" role="combobox"
          aria-expanded aria-autocomplete="list" aria-controls="commands" aria-activedescendant={current>=0?"command-"+current:undefined}
          placeholder="Personagem, item, passiva ou ajuste" maxLength={100}
          value={query} onChange={event=>{setQuery(event.target.value);setIndex(0);}}
          onKeyDown={event=>{
            if(!results.length || event.nativeEvent.isComposing) return;
            if(event.key==="Enter"){event.preventDefault();choose(results[current]);}
            if(event.key==="ArrowDown"||event.key==="ArrowUp"){
              event.preventDefault();
              setIndex((current+(event.key==="ArrowDown"?1:-1)+results.length)%results.length);
            }
          }}/>
        <div id="commands" role="listbox" aria-label="Destinos" className="command-list">
          {results.map((item,i)=><Button key={i} id={"command-"+i} role="option" aria-selected={current===i} tabIndex={-1}
            onClick={()=>choose(item)}><span>{item.name}</span><small>{item.kind}</small></Button>)}
        </div>
        {!results.length && <p role="status">Nenhum destino encontrado.</p>}
        {failed && <p role="status">Busca de passivas indisponível.</p>}
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>;
}
