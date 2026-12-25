import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { request } from "./protocol";
import { SlotArt } from "./slot-art";

export type Art={key:string;w:number;h:number;src?:string};
type Scope={profileId:string;effectiveRevision?:string};
type ArtResponse={src?:string};

// Only opaque local keys reach the host. Do not give a clipboard, XML or MCP
// field the ability to initiate a navigation or a direct WebView request.
function safeImage(src?:string) {
  return src && /^data:image\/(?:png|webp|jpeg);base64,[a-z\d+/]+=*$/i.test(src) ? src : undefined;
}
function createQueue(scope:Scope) {
  const requests=new Map<string,Promise<string|undefined>>();
  const waiting:(()=>void)[]=[];
  let inFlight=0;
  let running=true;
  function processNext() {
    while(running && inFlight<2 && waiting.length) waiting.shift()!();
  }
  function load(key:string) {
    const existing=requests.get(key);
    if(existing)return existing;
    const pending=new Promise<string|undefined>(resolve=>{
      waiting.push(()=>{
        inFlight++;
        void request<ArtResponse>("build.art",{...scope,key})
          .then(data=>resolve(safeImage(data.src)),()=>resolve(undefined))
          .finally(()=>{inFlight--;processNext();});
      });
      processNext();
    });
    requests.set(key,pending);
    void pending.then(src=>{
      if(!src)requests.delete(key);
      if(requests.size>64) requests.delete(requests.keys().next().value!);
    });
    return pending;
  }
  return {load,run(value:boolean){running=value;processNext();}};
}
type ArtContext={scope:Scope;queue:ReturnType<typeof createQueue>;enabled:boolean};
const Images=createContext<ArtContext|null>(null);

export function ItemImages({profileId,effectiveRevision,enabled,children}:Scope & {enabled:boolean;children:ReactNode}) {
  const context=useMemo(()=>{
    const scope={profileId,effectiveRevision};
    return {scope,queue:createQueue(scope),enabled};
  },[profileId,effectiveRevision,enabled]);
  useEffect(()=>{
    context.queue.run(enabled);
    return ()=>context.queue.run(false);
  },[context,enabled]);
  return <Images.Provider value={context}>{children}</Images.Provider>;
}

export function useCandidateArt(raw?:string) {
  const context=useContext(Images);
  const [result,setResult]=useState<{raw:string;art?:Art;context:ArtContext}>();
  useEffect(()=>{
    if(!raw || !context?.enabled) return;
    let live=true;
    const timeout=window.setTimeout(()=>{
      void request<{art?:Art}>("build.artLookup",{...context.scope,raw}).then(
        ({art})=>{if(live)setResult({raw,context,art});},()=>{/* Unknown gear keeps its glyph. */});
    },240);
    return ()=>{live=false;window.clearTimeout(timeout);};
  },[context,raw]);
  return result && result.raw===raw && result.context===context ? result.art : undefined;
}

export function ItemArt({slot,base,art}:{slot:string;base?:string|null;art?:Art}) {
  const context=useContext(Images);
  const key=art?.key;
  const cached=useMemo(()=>safeImage(art?.src),[art?.src]);
  const [loaded,setLoaded]=useState<{context:ArtContext;key:string;src:string}>();
  const [failed,setFailed]=useState<string>();
  useEffect(()=>{
    if(!key||cached||!context?.enabled) return;
    let live=true;
    void context.queue.load(key).then(src=>{
      if(live && src)setLoaded({context,key,src});
    });
    return ()=>{live=false;};
  },[key,context,cached]);
  const src=cached??(loaded && loaded.context===context && loaded.key===key?loaded.src:undefined);
  const visible=context?.enabled&&src&&src!==failed;
  return <span className="item-art" data-shape={art&&art.h>art.w?"tall":art&&art.w>art.h?"wide":"square"} aria-hidden>
    {visible ?
      // eslint-disable-next-line @next/next/no-img-element -- Local raster in the desktop WebView.
      <img alt="" src={src} draggable={false} onError={()=>setFailed(src)}/> :
      <SlotArt slot={slot} base={base}/>}
  </span>;
}
