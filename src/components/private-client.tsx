"use client";

import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { LockKeyhole, RefreshCw } from "lucide-react";
import type { WorkspaceView } from "@/src/server/projections";

export type Workspace = WorkspaceView & { canWrite:boolean; sessionId:string };
let currentSession="";
let generation=0;
const tabId = typeof window==="undefined" ? "" : crypto.randomUUID();
function invalidate(broadcast=false){
  currentSession="";
  generation++;
  window.dispatchEvent(new Event("regexile-lock"));
  if(broadcast && "BroadcastChannel" in window){
    const channel=new BroadcastChannel("regexile-session");
    channel.postMessage(tabId);
    channel.close();
  }
}
export type Run = (action:string,input:unknown) => Promise<{id:string,revision:number}>;

export class RequestError extends Error {
  constructor(message:string, readonly status:number) { super(message); }
}
export async function request<T>(action:string,input:unknown = {}, signal?:AbortSignal): Promise<T> {
  const epoch=generation;
  const response = await fetch("/api/workspace", {
    method:"POST", cache:"no-store", credentials:"same-origin", signal,
    headers:{"Content-Type":"application/json", ...(currentSession?{"x-regexile-session":currentSession}:{})},
    body:JSON.stringify({action,input}),
  });
  const result = await response.json().catch(()=>null);
  if(epoch!==generation) throw new RequestError("Session changed.",401);
  if(response.status===401 && currentSession) invalidate();
  if (!response.ok || !result) throw new RequestError(result?.error ?? "Connection failed. Retry without closing this page.",response.status);
  if(action==="workspace") currentSession=result.sessionId;
  if(action==="login"||action==="logout") invalidate(true);
  return result as T;
}
export function errorText(e:unknown) {
  return e instanceof Error ? e.message : "Request failed. Check your connection.";
}
export function download(name:string, content:string, type="application/json") {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const a = document.createElement("a");
  a.href=url;
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function PrivateAccess({children,farm}:{farm?:string;children:(workspace:Workspace,run:Run)=>ReactNode}) {
  const [workspace,setWorkspace] = useState<Workspace>();
  const [locked,setLocked] = useState(false);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState("");
  const reload = useCallback(async () => {
    try {
      const next = await request<Workspace>("workspace",{farm});
      setWorkspace(prev=>prev?.sessionId===next.sessionId && prev.revision>next.revision?prev:next);
      setLocked(false);
      setError("");
    } catch(e) {
      if (e instanceof RequestError && e.status===401) {setWorkspace(undefined);setLocked(true);}
      else setError(errorText(e));
    }
  },[farm]);
  useEffect(()=>{
    const lock=()=>{setWorkspace(undefined);setLocked(true);setError("");};
    const channel="BroadcastChannel" in window ? new BroadcastChannel("regexile-session") : null;
    if(channel) channel.onmessage=event=>{if(event.data!==tabId) invalidate();};
    window.addEventListener("regexile-lock",lock);
    const start = setTimeout(reload,0);
    return ()=>{clearTimeout(start);channel?.close();window.removeEventListener("regexile-lock",lock);};
  },[reload]);
  const run: Run = async (action,input)=>{
    setPending(true);
    setError("");
    try {
      const result = await request<{id:string,revision:number}>(action,input);
      await reload();
      return result;
    } catch(e) {
      if (e instanceof RequestError && e.status === 401) {setWorkspace(undefined);setLocked(true);}
      setError(errorText(e));
      throw e;
    } finally { setPending(false); }
  };

  return <div className="private-tools">
    {locked ? <form className="tool-form unlock" onSubmit={async event=>{
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      setPending(true);
      try { await request("login",data.get("key")); await reload(); }
      catch(e) {setError(errorText(e));}
      finally {setPending(false);}
    }}>
      <h2><LockKeyhole size={19} aria-hidden="true"/> Private workspace</h2>
      <p>Builds, plans and sessions are shared with authorized MCP clients on this server. Use your Regexile key. Never enter a game password or cookie.</p>
      <label>Workspace key<Input type="password" name="key" autoComplete="off" required maxLength={512}/></label>
      <Button type="submit" className="action primary" disabled={pending}>Unlock workspace</Button>
      <details><summary>First time on this computer?</summary>
        <p>In the project folder run <code>npm run workspace:init</code> and restart the web server. Open <code>.local/workspace-key.txt</code> privately to get your key.</p>
      </details>
    </form> : workspace ? <div className="tool-row access-line">
      <span><LockKeyhole size={14} aria-hidden="true"/> Private · {workspace.canWrite ? "Web + MCP" : "Read only"} · Rev. {workspace.revision}</span>
      <Button className="action" disabled={pending} onClick={reload}><RefreshCw size={14} aria-hidden="true"/> Refresh</Button>
      <Button className="action" disabled={pending} onClick={async()=>{
        try {await request("logout"); setWorkspace(undefined); setLocked(true); setError("");}
        catch (e) {setError(errorText(e));}
      }}>Lock</Button>
    </div> : !error ? <p role="status">Opening private workspace…</p> : <Button className="action" onClick={reload}>Retry</Button>}
    {error && <p className="tool-error" role="alert">{error}</p>}
    {workspace && <div key={workspace.sessionId} hidden={locked} aria-busy={pending}>{children(workspace,run)}</div>}
  </div>;
}
