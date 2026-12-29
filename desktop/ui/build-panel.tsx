import { allocations } from "../../src/domain/pob/passive-data";
import { attributeMap, transitionProgress } from "../../src/companion/transition";
import { GearCompare } from "./gear-compare";
import { BuildHistory } from "./build-history";
import { recall, remember, type BuildDestination, type SetupTab } from "./session";
import { useEffect, useId, useState } from "react";
import { Button } from "@base-ui/react/button";
import { Accordion } from "@base-ui/react/accordion";
import { Tabs } from "@base-ui/react/tabs";
import { ChevronRight, RefreshCw } from "lucide-react";
import { Disclosure } from "../../src/components/disclosure";
import type { RecommendationReport } from "../../src/companion/recommendations";
import type { PassivePlan } from "../../src/companion/passive-plan";
import { BuildFocusControl } from "./build-focus";
import { BuildChanges } from "./build-changes";
import { slotLabel } from "./equipped-gear";
import { BuildTree, travelLabels } from "./build-tree";
import { ChoiceSelect, CopyButton } from "./controls";
import { timeLabel } from "./fields";
import { linuxHost, request, sendWindowAction, type BuildAnalysis, type BuildTreeAnalysis, type Character } from "./protocol";
import { type Act } from "./sections";

const metrics: Record<string, string> = {
  LifeRegenRecovery: "Saldo de recuperação de vida/s",
  ReverieLifePerSecond: "Reverie · vida por segundo",
  TotalDPS: "DPS da habilidade", AverageHit: "Acerto médio",
  Life: "Vida", EnergyShield: "Escudo de energia", Spirit: "Espírito", TotalEHP: "Vida efetiva estimada",
  FireResist: "Resistência a fogo", ColdResist: "Resistência a frio",
  LightningResist: "Resistência a raio", ChaosResist: "Resistência a caos",
  Str: "Força", Dex: "Destreza", Int: "Inteligência",
};
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const signed = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2, signDisplay: "exceptZero" });
const buttons = Array.from({ length: 5 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} ${i === 0 ? "ponto" : "pontos"}` }));
const objectives = [{ value: "damage", label: "Dano" }, { value: "defence", label: "Defesa" }] as const;

function readMetric(metric: string, value?: number, delta = false) {
  if (value === undefined) return "—";
  const unit = metric.endsWith("Resist") ? (delta ? " p.p." : "%") : "";
  return (delta ? signed : number).format(value) + unit;
}

function reason(error: unknown) {
  return error instanceof Error ? error.message : "O cálculo local não foi concluído.";
}

type PanelProps={
  active: Character|null; act: Act; busy: boolean; notice?: string; pobConfigured:boolean; analysisEnabled:boolean;
  passivePlan?:PassivePlan|null; passivePlanEnabled:boolean; gearPlanId?:string;
  destination?:BuildDestination;onNavigate(destination:BuildDestination):void;onSetup(tab:SetupTab):void;
};

export function BuildPanel(props:PanelProps) {
  return props.active ? <CharacterBuild key={props.active.id} {...props} active={props.active}/> :
    <section className="build-card build-empty">
      <h1>Build</h1>
      <p>Crie um perfil para importar e analisar seu personagem pelo PoB2.</p>
    </section>;
}

function CharacterBuild({ active, act, busy, notice, pobConfigured, analysisEnabled, passivePlan, passivePlanEnabled, gearPlanId, destination, onNavigate, onSetup }: PanelProps & {active:Character}) {
  const [skillKey, setSkill] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [selectedTab,setSelectedTab]=useState<string>(()=>recall(active.id,"tab",(value):value is string=>
    typeof value==="string"&&["overview","gear","tree","history"].includes(value))??"overview");
  const [openedTree,setOpenedTree]=useState(selectedTab==="tree");
  const [slotRequest,setSlotRequest]=useState<{slot:string;visit:number;key:string}>();
  const [updating,setUpdating]=useState(false);
  const [focusNode, setFocusNode] = useState<{ id:number; visit:number; key:string }>();
  const referenceTime = active.reference?.capturedAt;
  const effectiveRevision=active.effectiveRevision;
  const key = JSON.stringify([active.id, referenceTime, effectiveRevision, skillKey, revision]);
  function navigate(next:string){
    if(next==="tree") setOpenedTree(true);
    setSelectedTab(next);
  }
  useEffect(()=>remember(active.id,"tab",selectedTab),[active.id,selectedTab]);
  const [lastDestination,setLastDestination]=useState<BuildDestination>();
  if(destination && destination!==lastDestination) {
    setLastDestination(destination);
    navigate(destination.tab);
    const {slot,node}=destination;
    if(slot) setSlotRequest(current=>({slot,key,visit:(current?.visit??0)+1}));
    if(node) setFocusNode(current=>({id:node,key,visit:(current?.visit??0)+1}));
  }
  const [result, setResult] = useState<{ key: string; data?: BuildAnalysis; error?: string }>();
  const evaluation = result?.key === key ? result : undefined;
  const analysis = evaluation?.data;

  useEffect(() => {
    if (!referenceTime) return;
    let live = true;
    void request<BuildAnalysis>("build.analysis", { profileId: active.id, importedAt: referenceTime, effectiveRevision, skillKey }).then(data => {
      if (live) setResult({ key, data });
    }, error => {
      if (live) setResult({ key, error: reason(error) });
    });
    return () => { live = false; };
  }, [active.id, key, referenceTime, effectiveRevision, skillKey]);

  const evaluating = !!referenceTime && !evaluation;
  const displayedTime = analysis?.importedAt ?? referenceTime;
  async function updateBuild() {
    setUpdating(true);
    try { await act("build.update", {profileId:active.id}); }
    finally { setUpdating(false); }
  }
  const plan=passivePlan?.importedAt===referenceTime ? passivePlan : undefined;
  const edits=plan&&analysis?.tree?transitionProgress(plan,allocations(analysis.tree),attributeMap(analysis.tree)).steps:[];
  const next=plan?.stale?undefined:edits.find(e=>!e.done)??plan?.priorities.find(priority=>!priority.path.slice(1).every(id=>analysis?.tree?.nodes.includes(id)));
  const openNode=(node:number)=>onNavigate({tab:"tree",node});
  const files=linuxHost && <>
    <Button className="action" disabled={busy || evaluating} onClick={()=>void act("build.paste",{profileId:active.id})}>Colar código</Button>
    <Button className="action" disabled={busy || evaluating} onClick={()=>void act("build.file",{profileId:active.id})}>Abrir XML</Button>
    {active.fileLinked && <Button className="action" disabled={busy || evaluating}
      onClick={()=>void act("build.reload",{profileId:active.id})}>Recarregar arquivo</Button>}
  </>;
  const refresh=linuxHost || pobConfigured ? <Button className="action primary" disabled={busy || evaluating}
    onClick={()=>void updateBuild()}>
    <RefreshCw size={15} aria-hidden className={updating || evaluating ? "build-spinner" : undefined}/>
    {updating?"Atualizando…":active.fileLinked?"Importar da conta":referenceTime?"Atualizar e reavaliar":"Importar e avaliar"}
  </Button> : <Button className="action primary" disabled={busy} onClick={()=>void act("pob.install")}>Conectar PoB2</Button>;
  const step=next ? <Button className="next-step" onClick={()=>openNode(next.nodeId)}>
    <span><strong>Próxima prioridade · #{next.nodeId}</strong>{next.reason}</span><ChevronRight size={16}/></Button> : null;
  return <div className="build-workspace">
    <header className="build-heading">
      <div className="build-identity">
        <div><h1>{active.label}</h1>{analysis?.level!=null&&<span>Nível {analysis.level}</span>}</div>
        {displayedTime && <p className="build-source">{analysis?.engineAvailable ? "PoB2 "+analysis.version : "PoB2"} · {timeLabel(displayedTime)}</p>}
      </div>
      <div className="build-actions">
        {analysis && analysis.skills.length>0 && <div className="build-context-choice">
          <span>Habilidade simulada</span>
          <ChoiceSelect label="Habilidade simulada" disabled={busy} value={analysis.skillKey ?? null}
            items={analysis.skills.map(skill => ({ value: skill.id, label: skill.label }))} onChange={setSkill} />
        </div>}
        {updating ? <Button className="action" onClick={()=>sendWindowAction("build.cancel")}>Cancelar atualização</Button> : <>{refresh}{files}</>}
      </div>
    </header>
    {updating && <p role="status" className="build-feedback">{referenceTime?"Exibindo a última importação. ":""}Buscando o personagem no PoB2. Se o navegador abrir, conclua o login na GGG.</p>}
    {evaluating && <p role="status" className="build-feedback">Reavaliando a build no PoB2…</p>}
    {evaluation?.error && <div className="build-feedback build-error">
      <p role="alert">{evaluation.error}</p>
      <Button className="action" disabled={busy} onClick={() => setRevision(value => value + 1)}>Tentar reavaliar</Button>
    </div>}
    {notice && <p role="status">{notice}</p>}
    {!referenceTime && <div className="build-card">
      <h2>Primeira importação</h2>
      <p>{linuxHost?"Confira o nome do personagem. O PoB2 abre o login da GGG no navegador quando necessário.":pobConfigured?"Confira o personagem antes de importar":"Conecte a instalação do PoB2 para importar"} · {active.pobCharacter??active.label}</p>
      <div><Button className="action" onClick={()=>onSetup("pob")}>Configurar nome e PoB2</Button></div>
    </div>}
    <div className="build-full">
      <Accordion.Root className="context-line">
        <BuildFocusControl active={active} act={act} busy={busy || evaluating} />
        {referenceTime && <BuildChanges profileId={active.id} revision={effectiveRevision} busy={busy || evaluating} act={act}/>}
      </Accordion.Root>
      {analysis?.metricsError && <p className="build-feedback" role="status">{analysis.metricsError}</p>}
      {!!analysis?.unmodelledSlots?.length && <p className="build-feedback partial" role="status">
        Estimativa parcial · {analysis.unmodelledSlots.map(slotLabel).join(", ")} com modificadores fora do cálculo.
      </p>}
      {!!analysis?.unresolvedPassives?.length && <p className="build-feedback partial" role="status">
        Estimativa parcial · {analysis.unresolvedPassives.length} passivas fora do cálculo.
      </p>}
      {referenceTime && <Tabs.Root value={selectedTab} onValueChange={navigate}>
        <Tabs.List className="build-tabs" aria-label="Análise da build">
          <Tabs.Tab value="overview" className="build-tab">Visão geral</Tabs.Tab>
          <Tabs.Tab value="gear" className="build-tab">Equipamento</Tabs.Tab>
          <Tabs.Tab value="tree" className="build-tab">Árvore</Tabs.Tab>
          <Tabs.Tab value="history" className="build-tab">Histórico</Tabs.Tab>
          <Tabs.Indicator className="tab-indicator" />
        </Tabs.List>
        <Tabs.Panel value="overview" className="build-panel build-brief">
          {analysis && <>
            <Overview analysis={analysis}/>
            <div className="overview-actions">{step}
              <CodexRecommendations key={effectiveRevision??referenceTime} analysis={analysis} enabled={analysisEnabled} onMcp={()=>onSetup("mcp")}
                onSlot={slot=>onNavigate({tab:"gear",slot})} onNode={openNode}/>
            </div>
          </>}
        </Tabs.Panel>
        <Tabs.Panel value="gear" className="build-panel" keepMounted>
          {analysis && <GearCompare key={key} analysis={analysis} disabled={busy} slotRequest={slotRequest?.key===key?slotRequest:undefined}
            focus={active.focus} active={selectedTab==="gear"} imagesEnabled={active.imagesEnabled} gearPlanId={gearPlanId} act={act}/>}
        </Tabs.Panel>
        <Tabs.Panel value="history" className="build-panel">
          <BuildHistory active={active} disabled={busy} analysis={analysis??null}/>
        </Tabs.Panel>
        <Tabs.Panel value="tree" className="build-panel" keepMounted>
          {openedTree && analysis && <TreeAnalysis key={key} analysis={analysis} disabled={busy} focusNode={focusNode?.key===key?focusNode:undefined}
            passivePlanEnabled={passivePlanEnabled} focus={active.focus} plan={plan??undefined} act={act}/>}
        </Tabs.Panel>
      </Tabs.Root>}
    </div>
  </div>;
}

const analysisPrompt="Use o MCP Regexile Companion para analisar minha build atual. Use o foco de build se estiver definido. Avalie melhorias de equipamento e próximos pontos da árvore com o PoB2. Envie as prioridades para a aba Build com publish_build_recommendations.";

function CodexRecommendations({analysis,enabled,onMcp,onNode,onSlot}: {
  analysis:BuildAnalysis; enabled:boolean; onMcp():void; onNode(id:number):void; onSlot(slot:string|undefined):void;
}) {
  const {profileId,importedAt}=analysis;
  const [report,setReport]=useState<RecommendationReport|null>(null);
  useEffect(()=>{
    let live=true;
    let timer:number;
    async function poll() {
      try {
        const next=await request<{profileId:string|null;report:RecommendationReport|null}>("recommendations.read");
        if (live) setReport(next?.profileId===profileId && next.report?.importedAt===importedAt ? next.report : null);
      } catch {
        // Keep the last successful view through a busy host or a window suspension.
      } finally {
        if (live && enabled) timer=window.setTimeout(()=>void poll(),3000);
      }
    }
    void poll();
    return ()=>{live=false;window.clearTimeout(timer);};
  },[profileId,importedAt,enabled]);
  return <section className="codex-recommendations" aria-labelledby="codex-recommendations">
    <div className="section-heading">
      <div><h2 id="codex-recommendations">Sugestões do Codex</h2>
        {report && <p className="build-source">{timeLabel(report.createdAt)}</p>}
      </div>
      {enabled ? <CopyButton value={analysisPrompt} label="Copiar pedido de análise" privateText /> :
        <Button className="action" onClick={onMcp}>Configurar MCP</Button>}
    </div>
    {!report ? <p>{enabled ? "Peça ao Codex para analisar esta build. As sugestões aparecem aqui." :
      "Ative o MCP para receber sugestões sobre a build atual."}</p> : <>
      <p>{report.summary}</p>
      {!!report.passives.length && <div><h3>Próximos pontos</h3><ul className="codex-recommendation-list">
        {report.passives.map(item=><li key={item.nodeId}>
          <Button className="passive-reference" onClick={()=>onNode(item.nodeId)}>{item.name} <ChevronRight size={14} aria-hidden /></Button>
          <p>{item.reason}</p>
        </li>)}
      </ul></div>}
      {!!report.gear.length && <div><h3>Prioridades de equipamento</h3><ul className="codex-recommendation-list">
        {report.gear.map((item,index)=><li key={`${item.slot}-${index}`}>
          <span><Button className="passive-reference" onClick={()=>onSlot(analysis.gear.find(({slot})=>
            [slot,slotLabel(slot)].some(label=>label.toLowerCase()===item.slot.toLowerCase()))?.slot)}>
            {item.slot} <ChevronRight size={14} aria-hidden /></Button> {item.upgrade}</span><p>{item.reason}</p>
        </li>)}
      </ul></div>}
    </>}
  </section>;
}

function Overview({ analysis }: { analysis: BuildAnalysis }) {
  const stats = analysis.metrics ?? {};
  const highlights = ["TotalDPS", "TotalEHP", "Life", "EnergyShield", "Spirit"];
  const values = Object.entries(stats);
  const id=useId();
  return <section className="build-overview" aria-labelledby={id}>
    <h2 id={id}>Resultados da simulação</h2>
    {analysis.skill && !analysis.skills.length && <p>{analysis.skill}</p>}
    {values.length ? <>
      <dl className="build-metrics">{highlights.filter(metric => stats[metric] !== undefined).map(metric =>
        <div key={metric}><dt>{metrics[metric]}</dt><dd>{readMetric(metric, stats[metric])}</dd></div>)}</dl>
      <dl className="build-secondary-metrics">{values.filter(([metric]) => !highlights.includes(metric)).map(([metric, value]) =>
        <div key={metric}><dt>{metrics[metric] ?? metric}</dt><dd>{readMetric(metric, value)}</dd></div>)}</dl>
      {analysis.limitations && <Disclosure label="Escopo do cálculo"><p>{analysis.limitations}</p></Disclosure>}
    </> : <p>Nenhuma métrica foi calculada para esta referência.</p>}
  </section>;
}

const travelAttributes = Object.entries(travelLabels).map(([value,label])=>({value,label}));

const planPrompt = 'Planeje meus próximos pontos no Regexile Companion. Pergunte se quero seguir a build foco ou priorizar o que funciona melhor agora caso isso não esteja claro. Consulte passiveTransition em get_build_context. Sugira remoções ou realocações justificadas em edits, na ordem segura e sem assumir que toda diferença do foco é um erro. Simule com simulate_passive_plan e confira os requisitos. Confirme os IDs com search_passive_nodes e confira a rota com preview_passive_plan. Se eu der uma árvore exata, use exactNodeIds e attributes para preservar os atributos e confira se os pontos coincidem. Use publish_passive_plan para desenhar as prioridades sem alterar minha build. Só cite ganhos simulados quando o PoB2 retornar valores.';

function TreeAnalysis({ analysis, disabled, focusNode, focus, plan, passivePlanEnabled, act }: { analysis: BuildAnalysis; disabled: boolean;
  focusNode?:{id:number;visit:number}; focus?:Character["focus"]; plan?:PassivePlan; passivePlanEnabled:boolean; act:Act }) {
  const [budget, setBudget] = useState("3");
  const [objective, setObjective] = useState("damage");
  const [travelAttribute, setTravelAttribute] = useState("Strength");
  const [revision, setRevision] = useState(0);
  const [layer,setLayer] = useState<string>();
  const shownPlan = layer!=="simulation" ? plan : undefined;
  const [result, setResult] = useState<{ key: string; data?: BuildTreeAnalysis; error?: string }>();
  const capable = analysis.engineAvailable && !!analysis.tree;
  const key = JSON.stringify([analysis.profileId, analysis.importedAt, analysis.effectiveRevision, analysis.skillKey, budget, objective, travelAttribute, revision]);
  const current = result?.key === key ? result : undefined;
  const paths = current?.data;
  const loading = capable && !current && !shownPlan;

  useEffect(() => {
    if (!capable || shownPlan) return;
    let live = true;
    void request<BuildTreeAnalysis>("build.tree", {
      profileId: analysis.profileId, importedAt: analysis.importedAt, effectiveRevision:analysis.effectiveRevision,
      skillKey: analysis.skillKey ?? undefined, budget: Number(budget), objective, travelAttribute,
    }).then(data => {
      if (live) setResult({ key, data });
    }, error => {
      if (live) setResult({ key, error: reason(error) });
    });
    return () => { live = false; };
  }, [capable, key, analysis.profileId, analysis.importedAt, analysis.effectiveRevision, analysis.skillKey, budget, objective, travelAttribute, shownPlan]);

  const locked = disabled || loading || !capable;
  return <section className="build-card build-tree-card" aria-labelledby="build-passives">
    <div className="section-heading">
      <h2 id="build-passives">Planejamento da árvore</h2>
      <div className="toolbar">
        {plan ? <Button className="action" onClick={()=>setLayer(shownPlan?"simulation":"plan")}>
          {shownPlan?"Simular outros caminhos":"Voltar ao plano"}
        </Button> :
          <CopyButton value={planPrompt} label="Copiar pedido de plano" privateText />}
        {shownPlan ? <Button className="action" disabled={disabled}
          onClick={()=>void act("characterClearPassivePlan",{profileId:analysis.profileId})}>Retirar plano</Button> : <>
          <ChoiceSelect label="Limite de pontos" value={budget} items={buttons} onChange={setBudget} disabled={locked} />
          <ChoiceSelect label="Objetivo da árvore" value={objective} items={objectives} onChange={setObjective} disabled={locked} />
          <ChoiceSelect label="Atributo dos pontos de viagem" value={travelAttribute} items={travelAttributes} onChange={setTravelAttribute} disabled={locked} />
          {(current?.error || paths?.status==="unavailable") && <Button className="action" disabled={locked} onClick={() => setRevision(value => value + 1)}>
            Tentar novamente
          </Button>}
        </>}
      </div>
    </div>
    {!passivePlanEnabled && <div className="tree-permission">
      <p>Permita que o MCP salve sugestões na árvore deste personagem. A build permanece intacta.</p>
      <Button type="button" className="action" disabled={disabled} onClick={()=>void act("characterPassivePlanAccess",{enabled:true})}>Permitir sugestões</Button>
    </div>}
    {!shownPlan && current?.error && <p className="build-error" role="alert">{current.error}</p>}
    <BuildTree profileId={analysis.profileId} key={focusNode?.visit} initialNode={focusNode?.id} tree={analysis.tree} characterClass={analysis.className} ascendancy={analysis.ascendancy} travelAttribute={travelAttribute} weaponSet={analysis.weaponSet} focus={focus} level={analysis.level}
      plan={shownPlan} recommendations={!shownPlan && paths?.status === "calculated" ? paths.paths : undefined}
      status={shownPlan ? undefined : loading ? "Simulando caminhos no PoB2…" : paths?.status === "unavailable" ? paths.reason : undefined} busy={loading} />
    {!shownPlan && paths?.status === "calculated" && <p className="build-footnote">{paths.examined} caminhos avaliados. {paths.limitations}</p>}
  </section>;
}
