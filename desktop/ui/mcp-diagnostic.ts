import type { CharacterState, RemoteMcpState } from "./protocol";

export type Catalog = { version:string; local:string[]; remote:string[] };

const treeTools=["search_passive_nodes","preview_passive_plan","publish_passive_plan"];
const list=(names:string[])=>names.join(", ");

// Include only fixed labels, counts and known public tool names in copyable text.
// Never forward command lines, transport errors, profiles or tunnel identifiers.
export function describeMcp(version:string, catalog:Catalog|undefined, remote:RemoteMcpState|undefined,
  state:Pick<CharacterState,"analysisEnabled"|"refreshEnabled"|"passivePlanEnabled"|"gearPlanEnabled"|"editingEnabled">) {
  const connected=remote?.phase==="connected" && remote.polling && remote.runtimeReady && remote.processRunning;
  const observed=connected && remote.discovered ? remote.observedTools : undefined;
  const missing=treeTools.filter(name=>!catalog?.local.includes(name) || !catalog.remote.includes(name));
  const observedMissing=observed && catalog?.remote.filter(name=>!observed.includes(name));
  const mismatch=!!catalog && (version!==catalog.version || missing.length>0);
  const transport=!remote?"Aguardando estado":connected?"Conectado à OpenAI":
    remote.processRunning?"Aguardando comunicação":"Inativo";
  const discovery=!connected?"Sem túnel ativo":!remote.discovered?"Aguardando consulta":
    observed ? observed.length===1?"1 ferramenta consultada":observed.length+" ferramentas consultadas":"Consulta registrada";
  const rows=[
    ["Companion","v"+version],
    ["Servidor da instalação",catalog ? "v"+catalog.version : "Não verificado"],
    ["Catálogos da instalação",catalog ? catalog.local.length+" locais · "+catalog.remote.length+" remotas":"Não verificados"],
    ["Túnel",transport],
    ["Descoberta via túnel",discovery],
  ];
  const enabled=(flag?:boolean)=>flag?"permitido":"desativado";
  const report=rows.map(row=>row.join(" · ")).concat([
    "Acesso local · "+enabled(state.analysisEnabled),
    "Propostas locais · "+enabled(state.editingEnabled),
    "Atualização · "+enabled(state.refreshEnabled),
    "Gravação do plano · "+enabled(state.passivePlanEnabled),
    "Sugestões de equipamento · "+enabled(state.gearPlanEnabled),
    ...treeTools.map(name=>[name,catalog?.local.includes(name)?"local":"",catalog?.remote.includes(name)?"remoto":"",
      observed?.includes(name)?"descoberto":""].filter(Boolean).join(" · ")),
  ]).join("\n");
  const warning=mismatch?"Confira a versão da instalação e reinicie o cliente MCP."+(missing.length?" Ausentes em pelo menos um catálogo · "+list(missing):""):
    observedMissing?.length?"O túnel consultou um catálogo diferente. Desconecte e reconecte o túnel, depois atualize as ferramentas do plugin no ChatGPT.":null;
  return {rows,report,warning};
}
