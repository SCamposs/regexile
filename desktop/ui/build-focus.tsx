import { useState, type FormEvent } from "react";
import { Button } from "@base-ui/react/button";
import { BuildContextItem } from "./build-context";
import { ChoiceSelect, Input, Textarea } from "./controls";
import type {previewFocus,FocusChoice} from "../../src/companion/build-focus";
import {request,type Character} from "./protocol";
import type { Act } from "./sections";

export function BuildFocusControl({ active, act, busy }: { active: Character; act: Act; busy: boolean }) {
  const [code, setCode] = useState("");
  const { focus, id: profileId } = active;
  const [preview,setPreview]=useState<ReturnType<typeof previewFocus>>();
  const [pending,setPending]=useState(false);
  const [choice,setChoice]=useState<FocusChoice>({});
  const [stage,setStage]=useState("");
  const [error,setError]=useState("");
  async function inspect(file=false,options:FocusChoice={}){
    setPending(true);setError("");
    try{
      const text=file?(await request<{text:string}>("focus.open",{profileId})).text:code.trim();
      if(!text)return;
      if(file){setCode(text);setStage("");}
      if(file)setPreview(undefined);
      const data=await request<ReturnType<typeof previewFocus>>("focus.preview",{text,choice:options});
      setChoice(options);setPreview(data);
    }catch(e){setError(e instanceof Error?e.message:"Referência inválida.");}
    finally{setPending(false);}
  }
  async function importCode(event: FormEvent) {
    event.preventDefault();
    if(!preview){await inspect();return;}
    if(stage!==String(choice.stage??"")||pending||busy)return;
    if (code.trim() && await act("characterSetFocus", { profileId, text: code.trim(),choice })) {
      setCode("");setPreview(undefined);setStage("");
    }
  }

  return <BuildContextItem name="focus" label={focus ? `Foco · ${focus.label}` : "Definir foco da build"}>
      {focus ? <div className="focus-summary">
        <p>{focus.source === "planner" ? "Plano de progressão" : "Referência do PoB2"}
          {focus.targetLevel && ` · Nível ${focus.targetLevel}`}
          {` · ${focus.source === "planner" ? focus.passives.length : focus.nodes.length} passivas`}</p>
        {!!focus.skills.length && <p>{[...new Set(focus.skills.map(skill => skill.name))].slice(0, 5).join(" · ")}</p>}
      </div> : <p>Cole o código do PoB2 ou abra um arquivo .build ou XML para conferir a referência.</p>}
      <form className="build-form" onSubmit={event => void importCode(event)}>
        <label>Código do PoB2
          <Textarea rows={2} value={code} maxLength={1024 * 1024} disabled={busy||pending}
            onChange={event => {setCode(event.target.value);setPreview(undefined);setStage("");setError("");}} />
        </label>
        {error&&<p role="alert" className="build-error">{error}</p>}
        {preview&&<div className="focus-summary">
          <strong>{preview.label}</strong>
          {!!preview.variants.length&&<ChoiceSelect label="Variante da referência" disabled={pending} value={choice.variant??"auto"}
            items={[{value:"auto",label:"Seleção do arquivo"},...preview.variants]} onChange={variant=>void inspect(false,variant==="auto"?{}:{variant})}/>}
          {preview.source==="planner"&&<div className="toolbar">
            <Input aria-label="Nível da etapa" inputMode="numeric" placeholder="Nível de 1 a 100" maxLength={3} value={stage}
              disabled={pending} onChange={e=>setStage(e.target.value)}/>
            <Button type="button" className="action" disabled={pending||!!stage&&!/^(?:[1-9]\d?|100)$/.test(stage)}
              onClick={()=>void inspect(false,stage?{stage:Number(stage)}:{})}>Prévia da etapa</Button>
          </div>}
          <p>{preview.nodes} passivas · {preview.equipment} equipamentos · {preview.skills.length} habilidades</p>
          <small>{preview.skills.slice(0,5).join(" · ")}</small>
        </div>}
        <div className="toolbar">
          <Button type="submit" className="action" disabled={busy||pending||!code.trim()||!!preview&&stage!==String(choice.stage??"")}>{preview?"Confirmar foco":"Prévia do código"}</Button>
          <Button type="button" className="action" disabled={busy||pending}
            onClick={() => void inspect(true)}>Abrir arquivo</Button>
          {focus && <Button type="button" className="action" disabled={busy}
            onClick={() => void act("characterClearFocus", { profileId })}>Remover foco</Button>}
        </div>
      </form>
  </BuildContextItem>;
}
