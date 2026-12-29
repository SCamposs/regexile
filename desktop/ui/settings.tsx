import { useEffect, useState } from "react";
import { Button } from "@base-ui/react/button";
import { Switch } from "@base-ui/react/switch";
import { Tabs } from "@base-ui/react/tabs";
import { CopyButton } from "./controls";
import { Disclosure } from "../../src/components/disclosure";
import { localFiles, request, type CharacterState, type RemoteMcpState } from "./protocol";
import { PobLink, type Act } from "./sections";
import { RemoteMcp } from "./remote-mcp";
import { UpdateSettings, type useCompanionUpdates } from "./updates";
import { describeMcp, type Catalog } from "./mcp-diagnostic";
import companion from "../companion-version.json";
import "./settings.css";

type Updates=ReturnType<typeof useCompanionUpdates>;

function Diagnostic({state,remote}:{state:CharacterState;remote?:RemoteMcpState}) {
  const [catalog,setCatalog]=useState<Catalog>();
  const [attempt,retry]=useState(0);
  const [phase,setPhase]=useState<"checking"|"ready"|"failed">("checking");
  useEffect(()=>{
    let live=true;
    request<Catalog>("mcp.catalog").then(result=>{
      if(!live) return;
      if(!Array.isArray(result?.local)||!Array.isArray(result.remote)||!/^\d+\.\d+\.\d+$/.test(result.version)) {
        setPhase("failed");
        return;
      }
      setCatalog(result);
      setPhase("ready");
    }).catch(()=>{if(live) setPhase("failed");});
    return ()=>{live=false;};
  },[attempt]);
  const {rows,report,warning}=describeMcp(companion.version,catalog,remote,state);
  return <section className="mcp-diagnostic" aria-labelledby="diagnostic-title">
    <div className="section-heading">
      <h2 id="diagnostic-title">Conexões</h2>
      <Button className="action" disabled={phase==="checking"} onClick={()=>{
        setCatalog(undefined);
        setPhase("checking");
        retry(value=>value+1);
      }}>{phase==="checking"?"Verificando…":"Verificar catálogo"}</Button>
    </div>
    <dl>{rows.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    {phase==="failed" && <p role="alert" className="build-error">Não foi possível consultar o MCP. Confira o Node.js e tente verificar o catálogo novamente.</p>}
    {warning && <p role="status" className="build-error">{warning}</p>}
    <Disclosure label="Ferramentas e diagnóstico">
      {catalog && <>
        <p>Servidores iniciados para este teste. Se o Codex exibir outra lista, confira a configuração local e reinicie o Codex.</p>
        <h3>MCP local</h3><code>{catalog.local.join(" · ")}</code>
        <h3>MCP remoto</h3><code>{catalog.remote.join(" · ")}</code>
      </>}
      <p>A descoberta confirma a consulta do catálogo. Verifique o acesso em uma conversa nova no ChatGPT. Se faltarem ferramentas, reconecte o túnel e atualize a lista do plugin.</p>
      <CopyButton value={report} label="Copiar diagnóstico" privateText />
      <p>O diagnóstico omite dados do personagem, caminhos e credenciais.</p>
    </Disclosure>
  </section>;
}

function Permission({id,title,description,checked,disabled,onChange}:{
  id:string;title:string;description:string;checked?:boolean;disabled:boolean;onChange:(next:boolean)=>void;
}) {
  return <div className="section-heading mcp-setting">
    <div><p id={id}>{title}</p><p id={id+"-description"}>{description}</p></div>
    <Switch.Root className="mcp-switch" aria-labelledby={id} aria-describedby={id+"-description"}
      checked={checked===true} disabled={disabled} onCheckedChange={onChange}>
      <Switch.Thumb className="mcp-switch-thumb" />
    </Switch.Root>
  </div>;
}

export function Setup({state,act,busy,updates,initialTab="general"}:{
  state:CharacterState;act:Act;busy:boolean;updates:Updates;initialTab?:"general"|"pob"|"mcp";
}) {
  const disabled=busy||!state.active;
  return <Tabs.Root key={initialTab} className="companion-settings" defaultValue={initialTab}>
    <h1>Ajustes</h1>
    <Tabs.List className="build-tabs" aria-label="Categorias de ajustes">
      <Tabs.Tab className="build-tab" value="general">Geral</Tabs.Tab>
      <Tabs.Tab className="build-tab" value="pob">PoB2</Tabs.Tab>
      <Tabs.Tab className="build-tab" value="mcp">MCP</Tabs.Tab>
      <Tabs.Indicator className="tab-indicator" />
    </Tabs.List>
    <Tabs.Panel className="detail-stack" value="general">
      <UpdateSettings updates={updates} />
      <footer className="companion-attribution">
        <p>Regexile Companion é um projeto independente, sem afiliação ou endosso da Grinding Gear Games.</p>
      </footer>
    </Tabs.Panel>
    <Tabs.Panel className="detail-stack" value="pob">
      <section>
        <h2>Path of Building 2</h2>
        {state.active ? <>
          {localFiles ? <p>Importe seu personagem no PoB2 e salve a build em XML. Em Build, abra o arquivo e use Recarregar arquivo após salvar novas alterações.</p> : <>
            <p>{state.pobConfigured?"Instalação configurada":"Instalação pendente"} · {state.active.pobCharacter??state.active.label}</p>
            <PobLink key={state.active.id} active={state.active} configured={state.pobConfigured===true}
              notice={state.pobNotice} act={act} busy={busy} />
          </>}
          {state.active.reference && <Permission id="item-images" title="Carregar imagens dos itens"
            description="Busca as imagens deste personagem no servidor do Path of Exile e guarda uma cópia local."
            checked={state.active.imagesEnabled!==false} disabled={disabled}
            onChange={enabled=>void act("build.artPreference",{profileId:state.active?.id,
              effectiveRevision:state.active?.effectiveRevision,enabled})}/>}
        </> : <p>Crie um perfil em Build para configurar a importação.</p>}
      </section>
    </Tabs.Panel>
    <Tabs.Panel className="detail-stack" value="mcp">
      {!state.active && <p>Crie um perfil em Build para ativar o acesso.</p>}
      <section aria-labelledby="mcp-title">
        <h2 id="mcp-title">MCP local</h2>
        <Permission id="mcp-activate" title="Ativar MCP" checked={state.analysisEnabled} disabled={disabled}
          description="O Codex pode consultar o personagem selecionado e salvar sugestões na aba Build."
          onChange={enabled=>void act("characterAccess",{enabled})} />
        <Permission id="mcp-corrections" title="Permitir propostas de correção" checked={state.editingEnabled}
          disabled={disabled||!state.analysisEnabled} onChange={enabled=>void act("characterEditsAccess",{enabled})}
          description="Alterações propostas pelo cliente local exigem sua aprovação no Companion." />
        {state.mcpCommand && <Disclosure label="Configurar no Codex" className="mcp-command">
          <p>Cole no config.toml do Codex. Substitua a entrada anterior do Regexile e reinicie o Codex.</p>
          <pre><code>{state.mcpCommand}</code></pre>
          <div className="toolbar">
            <CopyButton value={state.mcpCommand} label="Copiar configuração" privateText />
            <Button className="action" onClick={() => void request("remote.help", {page:"local-guide"})}>Guia do MCP local</Button>
          </div>
        </Disclosure>}
      </section>
      <section aria-labelledby="mcp-permissions">
        <h2 id="mcp-permissions">Permissões do Codex e do ChatGPT</h2>
        {(!localFiles || state.active?.fileLinked) && <Permission id="mcp-refresh-title" title="Atualização pelo MCP" checked={state.refreshEnabled} disabled={disabled}
          description={localFiles?"Permite reler o XML vinculado depois de salvá-lo no PoB2.":"Permite reimportar este personagem pelo PoB2."}
          onChange={enabled=>void act("characterRefreshAccess",{enabled})} />}
        <Permission id="mcp-plan-title" title="Sugestões na árvore" checked={state.passivePlanEnabled} disabled={disabled}
          description="Permite salvar um plano no Companion sem alocar pontos no jogo. Desativado, só permite consultar e simular."
          onChange={enabled=>void act("characterPassivePlanAccess",{enabled})} />
        <Permission id="mcp-gear-title" title="Sugestões de equipamento" checked={state.gearPlanEnabled} disabled={disabled}
          description="Permite destacar prioridades na aba Equipamento. Nenhum item será trocado."
          onChange={enabled=>void act("characterGearPlanAccess",{profileId:state.activeId,enabled})} />
      </section>
      <RemoteMcp active={state.active} diagnostics={remote=><Diagnostic state={state} remote={remote} />} />
    </Tabs.Panel>
  </Tabs.Root>;
}
