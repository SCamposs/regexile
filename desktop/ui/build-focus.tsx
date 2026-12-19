import { useState, type FormEvent } from "react";
import { Button } from "@base-ui/react/button";
import { Disclosure } from "../../src/components/disclosure";
import { Textarea } from "./controls";
import type { Character } from "./protocol";
import type { Act } from "./sections";

export function BuildFocusControl({ active, act, busy }: { active: Character; act: Act; busy: boolean }) {
  const [code, setCode] = useState("");
  const { focus, id: profileId } = active;
  async function importCode(event: FormEvent) {
    event.preventDefault();
    if (code.trim() && await act("characterSetFocus", { profileId, text: code.trim() })) setCode("");
  }

  return <section className="focus-control" aria-label="Foco da build">
    <Disclosure label={focus ? `Foco · ${focus.label}` : "Definir foco da build"}>
      {focus ? <div className="focus-summary">
        <p>{focus.source === "planner" ? "Plano de progressão" : "Referência do PoB2"}
          {focus.targetLevel && ` · Nível ${focus.targetLevel}`}
          {` · ${focus.source === "planner" ? focus.passives.length : focus.nodes.length} passivas`}</p>
        {!!focus.skills.length && <p>{[...new Set(focus.skills.map(skill => skill.name))].slice(0, 5).join(" · ")}</p>}
      </div> : <p>Use outra build como meta para as sugestões do Codex.</p>}
      <form className="build-form" onSubmit={event => void importCode(event)}>
        <label>Código do PoB2
          <Textarea rows={2} value={code} maxLength={1024 * 1024} disabled={busy}
            onChange={event => setCode(event.target.value)} />
        </label>
        <div className="toolbar">
          <Button type="submit" className="action" disabled={busy || !code.trim()}>Importar código</Button>
          <Button type="button" className="action" disabled={busy}
            onClick={() => void act("focus.open", { profileId })}>Abrir arquivo</Button>
          {focus && <Button type="button" className="action" disabled={busy}
            onClick={() => void act("characterClearFocus", { profileId })}>Remover foco</Button>}
        </div>
      </form>
    </Disclosure>
  </section>;
}
