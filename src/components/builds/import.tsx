import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { useState } from "react";
import { SelectField, Textarea } from "../form-controls";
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
    <label>PoB2 file · up to 1 MiB<Input type="file" disabled={pending} accept=".xml,.txt" onChange={async e=>{
      const file=e.target.files?.[0]; if (!file) return;
      e.target.value="";setPreview(undefined);setOriginal(undefined);
      if(file.size>1048576){setError("File too large. Previous text kept. Export a smaller build or use a share code.");return;}
      setPending(true);
      try {replace(await file.text());}
      catch {setError("Unable to read this file. Paste its contents instead.");}
      finally {setPending(false);}
    }}/></label>
    <label>PoB2 XML or share code<Textarea disabled={pending} spellCheck={false} value={source} rows={preview?3:5} onChange={e=>replace(e.target.value)}/></label>
    <div className="tool-row"><Button type="button" className="action primary" disabled={!source.trim()||pending}
      onClick={()=>inspect(copy?.source===source ? copy.selection : undefined)}>Preview build</Button>
      {pending && <span role="status">Checking build…</span>}
    </div>
    {error && <p role="alert" className="tool-error">{error}</p>}
    {preview && a && <>
      <h3>{preview.className ?? "Unknown class"} · {preview.ascendancy ?? "No ascendancy"} · Level {preview.level??"unknown"} · {preview.itemCount} items</h3>
      {preview.warnings.map((w,i)=><p key={i}>{w}</p>)}
      <div className="tool-grid">
        {slots.map(([key,label,field])=><SelectField key={key} label={label}
          value={a[key]??""} disabled={pending || !preview[field].length} onChange={value=>{
            const id=value||null;
            if(key==="loadoutId") return void inspect(id?{loadoutId:id}:{...a,loadoutId:null});
            const next:Partial<PobContext>={...a,loadoutId:null,[key]:id};
            if(key==="skillSetId") delete next.mainSkillId;
            if(key==="itemSetId") delete next.weaponSet;
            void inspect(next);
          }} options={[
            { value: "", label: key==="loadoutId"?"Individual sets":preview[field].length?"Choose…":"Unavailable" },
            ...preview[field].map(s=>({ value: s.id, label: `${s.title||label} · #${s.id}` })),
          ]} />)}
        <SelectField label="Main skill group" disabled={pending || !group?.length} value={a.mainSkillId??""}
          onChange={value=>inspect({...a,mainSkillId:value||null})} options={[
            { value: "", label: "Unselected" },
            ...(group ?? []).map(g=>({ value: g.id, label: `${g.label||"Skill group"} · #${g.id}` })),
          ]} />
        <SelectField label="Weapon set" value={a.weaponSet??""} disabled={pending}
          onChange={value=>inspect({...a,weaponSet:(Number(value)||null) as PobContext["weaponSet"]})}
          options={[{ value: "", label: "Unselected" }, ...[1,2,3].map(n=>({ value: String(n), label: String(n) }))]} />
      </div>
      <p>Weapon set availability depends on your character. Unselected skills cannot be simulated.</p>
      {unresolved && <p role="status">Choose each available set and tree before saving.</p>}
      {original && <Button className="action" disabled={pending} onClick={()=>inspect()}>Restore imported selection</Button>}
      <div className="tool-grid">
        <label>Snapshot name<Input disabled={pending} value={name} maxLength={100} onChange={e=>setName(e.target.value)} placeholder="Campaign · Act 3"/></label>
        <SelectField label="Build role" disabled={pending} value={kind} onChange={value=>setKind(value as Snapshot["kind"])}
          options={[{ value: "character", label: "My character" }, { value: "reference", label: "Reference build" }]} />
      </div>
      <label>Notes<Textarea disabled={pending} value={notes} maxLength={2000} rows={2} onChange={e=>setNotes(e.target.value)}/></label>
      <div className="tool-row">
        <Button className="action primary" disabled={pending||!name.trim()||!workspace.canWrite||unresolved} onClick={save}>Save snapshot</Button>
        <span>Immutable · {kind==="character"?"becomes active":"saved separately"}</span>
      </div>
    </>}
  </section>;
}
