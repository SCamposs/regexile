import { useState } from "react";
import type { PobContext, PobBuild } from "@/src/domain/pob";
import type { Snapshot } from "@/src/server/storage";
import { errorText, request, type Run, type Workspace } from "../private-client";

type Preview = Pick<PobBuild, "level"|"className"|"ascendancy"|"active"|"warnings"|"loadouts"> & {
  itemCount:number; providerDigest?:string;
  itemSets:Option[]; skillSets:(Option & {groups:{id:string;label:string}[]})[];
  configSets:Option[]; trees:Option[];
};
type Option = {id:string; title:string};
const slots = [
  ["loadoutId","Linked loadout","loadouts"],["itemSetId","Item set","itemSets"],
  ["skillSetId","Skill set","skillSets"],["treeId","Passive tree","trees"],
  ["configSetId","Configuration","configSets"],
] as const;

export function ImportBuild({workspace,run,done,copy}:{
  workspace:Workspace;run:Run;done:(id:string|null)=>void;copy?:Snapshot;
}) {
  const [source,setSource]=useState(copy?.source ?? "");
  const [name,setName]=useState(copy ? copy.name.slice(0,93)+" · copy" : "");
  const [notes,setNotes]=useState(copy?.notes ?? "");
  const [kind,setKind]=useState<Snapshot["kind"]>(copy?.kind??"character");
  const [preview,setPreview]=useState<Preview>();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [original,setOriginal]=useState<PobContext>();
  const a=preview?.active;
  async function inspect(selection?:Partial<PobContext>){
    setPending(true);setError("");
    try {
      const result=await request<Preview>("previewBuild",{source,selection,providerDigest:selection?preview?.providerDigest:undefined});
      if (!selection || !preview) setOriginal(result.active);
      setPreview(result);
    } catch(e) {setPreview(undefined);setOriginal(undefined);setError(errorText(e));}
    finally {setPending(false);}
  }
  async function save(){
    if (!preview || pending) return;
    setPending(true);
    try {
      const {id}=await run("saveSnapshot",{source,selection:a,revision:workspace.revision,name,notes,kind,providerDigest:preview.providerDigest});
      done(kind==="character" || !workspace.activeId?id:workspace.activeId);
    } catch(e){setError(errorText(e));}
    finally {setPending(false);}
  }
  function replace(text:string) {
    setSource(text);setPreview(undefined);setOriginal(undefined);setError("");
  }
  const unresolved=preview && slots.some(([key,,values])=>key!=="loadoutId" && preview[values].length>0 && !preview.active[key]);
  const group=preview?.skillSets.find(s=>s.id===a?.skillSetId)?.groups;
  return <section className="tool-form">
    <h2>{copy && copy.source===source?"New snapshot from "+copy.name:"Import from Path of Building 2"}</h2>
    <p>Upload XML or paste a share code or public https://pobb.in/ link. Your server checks the code before saving. Only saving creates a snapshot.</p>
    <label>PoB2 file · up to 1 MiB<input type="file" disabled={pending} accept=".xml,.txt" onChange={async e=>{
      const file=e.target.files?.[0]; if (!file) return;
      e.target.value="";setPreview(undefined);setOriginal(undefined);
      if(file.size>1048576){setError("File too large. Previous text kept. Export a smaller build or use a share code.");return;}
      setPending(true);
      try {replace(await file.text());}
      catch {setError("Unable to read this file. Paste its contents instead.");}
      finally {setPending(false);}
    }}/></label>
    <label>PoB2 XML or share code<textarea disabled={pending} spellCheck={false} value={source} rows={preview?3:5} onChange={e=>replace(e.target.value)}/></label>
    <div className="tool-row"><button type="button" className="action primary" disabled={!source.trim()||pending}
      onClick={()=>inspect(copy?.source===source ? copy.selection : undefined)}>Preview build</button>
      {pending && <span role="status">Checking build…</span>}
    </div>
    {error && <p role="alert" className="tool-error">{error}</p>}
    {preview && a && <>
      <h3>{preview.className ?? "Unknown class"} · {preview.ascendancy ?? "No ascendancy"} · Level {preview.level??"unknown"} · {preview.itemCount} items</h3>
      {preview.warnings.map((w,i)=><p key={i}>{w}</p>)}
      <div className="tool-grid">
        {slots.map(([key,label,field])=><label key={key}>{label}
          <select value={a[key]??""} disabled={pending || !preview[field].length} onChange={e=>{
            const id=e.target.value||null;
            if(key==="loadoutId") return void inspect(id?{loadoutId:id}:{...a,loadoutId:null});
            const next:Partial<PobContext>={...a,loadoutId:null,[key]:id};
            if(key==="skillSetId") delete next.mainSkillId;
            if(key==="itemSetId") delete next.weaponSet;
            void inspect(next);
          }}>
            <option value="">{key==="loadoutId"?"Individual sets":preview[field].length?"Choose…":"Unavailable"}</option>
            {preview[field].map(s=><option value={s.id} key={s.id}>{s.title||label} · #{s.id}</option>)}
          </select>
        </label>)}
        <label>Main skill group<select disabled={pending || !group?.length} value={a.mainSkillId??""} onChange={e=>inspect({...a,mainSkillId:e.target.value||null})}>
          <option value="">Unselected</option>{group?.map(g=><option key={g.id} value={g.id}>{g.label||"Skill group"} · #{g.id}</option>)}
        </select></label>
        <label>Weapon set<select value={a.weaponSet??""} disabled={pending} onChange={e=>inspect({...a,weaponSet:(Number(e.target.value)||null) as PobContext["weaponSet"]})}>
          <option value="">Unselected</option>{[1,2,3].map(n=><option key={n} value={n}>{n}</option>)}
        </select></label>
      </div>
      <p>Weapon set availability depends on your character. Unselected skills cannot be simulated.</p>
      {unresolved && <p role="status">Choose each available set and tree before saving.</p>}
      {original && <button className="action" disabled={pending} onClick={()=>inspect()}>Restore imported selection</button>}
      <div className="tool-grid">
        <label>Snapshot name<input disabled={pending} value={name} maxLength={100} onChange={e=>setName(e.target.value)} placeholder="Campaign · Act 3"/></label>
        <label>Build role<select disabled={pending} value={kind} onChange={e=>setKind(e.target.value as Snapshot["kind"])}><option value="character">My character</option><option value="reference">Reference build</option></select></label>
      </div>
      <label>Notes<textarea disabled={pending} value={notes} maxLength={2000} rows={2} onChange={e=>setNotes(e.target.value)}/></label>
      <div className="tool-row">
        <button className="action primary" disabled={pending||!name.trim()||!workspace.canWrite||unresolved} onClick={save}>Save snapshot</button>
        <span>Immutable · {kind==="character"?"becomes active":"saved separately"}</span>
      </div>
    </>}
  </section>;
}
