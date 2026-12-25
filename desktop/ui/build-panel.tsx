import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@base-ui/react/button";
import { Tabs } from "@base-ui/react/tabs";
import { ChevronRight, ClipboardPaste, RefreshCw } from "lucide-react";
import { Disclosure } from "../../src/components/disclosure";
import { CopyButton } from "../../src/components/copy-button";
import type { RecommendationReport } from "../../src/companion/recommendations";
import type { PassivePlan } from "../../src/companion/passive-plan";
import { BuildFocusControl } from "./build-focus";
import { BuildChanges } from "./build-changes";
import { EquippedGear, slotLabel } from "./equipped-gear";
import { BuildTree, travelLabels } from "./build-tree";
import { ChoiceSelect, Textarea } from "./controls";
import { timeLabel } from "./fields";
import { request, type BuildAnalysis, type BuildComparison, type BuildTreeAnalysis, type Character } from "./protocol";
import { PobLink, type Act } from "./sections";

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

export function BuildPanel({ active, act, busy, notice, pobConfigured, analysisEnabled, passivePlan, passivePlanEnabled, onMcp }: {
  active: Character | null;
  act: Act;
  busy: boolean;
  notice?: string;
  pobConfigured: boolean;
  analysisEnabled: boolean;
  passivePlan?: PassivePlan | null;
  passivePlanEnabled:boolean;
  onMcp(): void;
}) {
  return active ? <CharacterBuild key={active.id} {...{ active, act, busy, notice, pobConfigured, analysisEnabled, passivePlan, passivePlanEnabled, onMcp }} /> :
    <section className="build-card build-empty">
      <h1>Build</h1>
      <p>Escolha um personagem para importar e analisar a build no PoB2.</p>
    </section>;
}

function CharacterBuild({ active, act, busy, notice, pobConfigured, analysisEnabled, passivePlan, passivePlanEnabled, onMcp }: {
  active: Character; act: Act; busy: boolean; notice?: string; pobConfigured:boolean; analysisEnabled:boolean;
  passivePlan?:PassivePlan|null; passivePlanEnabled:boolean; onMcp(): void;
}) {
  const [skillKey, setSkill] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [selectedTab, setSelectedTab] = useState("overview");
  const [openedTree, setOpenedTree] = useState(false);
  const [updating,setUpdating]=useState(false);
  const [focusNode, setFocusNode] = useState<{ id:number; visit:number }>();
  const [result, setResult] = useState<{ key: string; data?: BuildAnalysis; error?: string }>();
  const referenceTime = active.reference?.capturedAt;
  const effectiveRevision=active.effectiveRevision;
  const key = JSON.stringify([active.id, referenceTime, effectiveRevision, skillKey, revision]);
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
  return <div className="build-workspace">
    <header className="build-heading">
      <div>
        <h1>{active.label}</h1>
        {displayedTime && <p className="build-source">{analysis?.engineAvailable ? `Motor PoB2 ${analysis.version}` : "PoB2"} · {timeLabel(displayedTime)}</p>}
      </div>
      {pobConfigured && <Button className="action primary" disabled={busy || evaluating}
        onClick={() => void updateBuild()}>
        <RefreshCw size={15} aria-hidden className={updating || evaluating ? "build-spinner" : undefined} />
        {updating ? "Atualizando…" : active.reference ? "Atualizar e reavaliar" : "Importar e avaliar"}
      </Button>}
    </header>
    <BuildFocusControl active={active} act={act} busy={busy || evaluating} />
    <PobLink active={active} busy={busy || evaluating} act={act} notice={notice} configured={pobConfigured} />
    {referenceTime && <BuildChanges profileId={active.id} revision={effectiveRevision} busy={busy || evaluating} act={act} />}
    {updating && <p role="status" className="build-feedback">Buscando a build no PoB2. Se o navegador abrir, conclua a autorização da GGG.</p>}
    {evaluating && <p role="status" className="build-feedback">Reavaliando a build no PoB2…</p>}
    {evaluation?.error && <div className="build-feedback build-error">
      <p role="alert">{evaluation.error}</p>
      <Button className="action" disabled={busy} onClick={() => setRevision(value => value + 1)}>Tentar reavaliar</Button>
    </div>}
    {analysis && <>
      <div className="build-context">
        {analysis.level != null && <span>Nível {analysis.level}</span>}
        {analysis.skills?.length > 0 && <div className="build-context-choice">
          <span>Habilidade simulada</span>
          <ChoiceSelect label="Habilidade simulada" disabled={busy} value={analysis.skillKey ?? null}
            items={analysis.skills.map(skill => ({ value: skill.id, label: skill.label }))} onChange={setSkill} />
        </div>}
      </div>
      {analysis.metricsError && <p className="build-feedback" role="status">{analysis.metricsError}</p>}
      {!!analysis.unmodelledSlots?.length && <p className="build-feedback" role="status">
          Estimativa parcial. Modificadores fora do cálculo em {analysis.unmodelledSlots.map(slotLabel).join(", ")}.
      </p>}
      {!!analysis.unresolvedPassives?.length && <p className="build-feedback" role="status">
        Estimativa parcial. O motor integrado do PoB2 deixou {analysis.unresolvedPassives.length} IDs importados fora da simulação.
      </p>}
      <Tabs.Root value={selectedTab} onValueChange={tab => {
        setSelectedTab(tab);
        if (tab === "tree") setOpenedTree(true);
      }}>
        <Tabs.List className="build-tabs" aria-label="Análise da build">
          <Tabs.Tab value="overview" className="build-tab">Visão geral</Tabs.Tab>
          <Tabs.Tab value="gear" className="build-tab">Equipamento</Tabs.Tab>
          <Tabs.Tab value="tree" className="build-tab">Árvore</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="overview" className="build-panel build-brief">
          <Overview analysis={analysis} />
          <CodexRecommendations key={effectiveRevision??referenceTime} analysis={analysis} enabled={analysisEnabled} onMcp={onMcp}
            onNode={id=>{
              setFocusNode(current=>({id,visit:(current?.visit??0)+1}));
              setOpenedTree(true);
              setSelectedTab("tree");
            }} />
        </Tabs.Panel>
        <Tabs.Panel value="gear" className="build-panel" keepMounted>
          <GearCompare key={key} analysis={analysis} disabled={busy} />
        </Tabs.Panel>
        <Tabs.Panel value="tree" className="build-panel" keepMounted>
          {openedTree && <TreeAnalysis key={key} analysis={analysis} disabled={busy} focusNode={focusNode}
            passivePlanEnabled={passivePlanEnabled} focus={active.focus} plan={passivePlan?.importedAt===analysis.importedAt?passivePlan:undefined} act={act} />}
        </Tabs.Panel>
      </Tabs.Root>
    </>}
  </div>;
}

const analysisPrompt="Use o MCP Regexile Companion para analisar minha build atual. Use o foco de build se estiver definido. Avalie melhorias de equipamento e próximos pontos da árvore com o PoB2. Envie as prioridades para a aba Build com publish_build_recommendations.";

function CodexRecommendations({analysis,enabled,onMcp,onNode}: {
  analysis:BuildAnalysis; enabled:boolean; onMcp():void; onNode(id:number):void;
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
          <strong>{item.slot} · {item.upgrade}</strong><p>{item.reason}</p>
        </li>)}
      </ul></div>}
    </>}
  </section>;
}

function Overview({ analysis }: { analysis: BuildAnalysis }) {
  const stats = analysis.metrics ?? {};
  const highlights = ["TotalDPS", "TotalEHP", "Life", "EnergyShield", "Spirit"];
  const values = Object.entries(stats);
  return <section className="build-overview" aria-labelledby="build-summary">
    <h2 id="build-summary">Resultados da simulação</h2>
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

function GearCompare({ analysis, disabled }: { analysis: BuildAnalysis; disabled: boolean }) {
  const [slotValue, setSlot] = useState<string>();
  const [raw, setRaw] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [comparison, setComparison] = useState<{ slot: string; name: string; values: BuildComparison }>();
  const slots = analysis.gear.map(item => ({ value: item.slot, label: slotLabel(item.slot) }));
  const slot = slotValue ?? slots[0]?.value;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading || disabled || !slot || !raw.trim()) return;
    setLoading(true);
    setError("");
    try {
      const values = await request<BuildComparison>("build.compare", {
        profileId: analysis.profileId, skillKey: analysis.skillKey ?? undefined, importedAt: analysis.importedAt,
        effectiveRevision:analysis.effectiveRevision,slot, raw: raw.trim(),
      });
      const name = raw.trim().split(/\r?\n/).find((line, i, lines) => i > 0 && /^Rarity:/i.test(lines[i - 1])) ?? "Item proposto";
      setComparison({ slot, name, values });
    } catch (failure) {
      setError(reason(failure));
    } finally {
      setLoading(false);
    }
  }

  const locked = disabled || loading || !analysis.engineAvailable;
  return <div className="build-gear">
    <EquippedGear gear={analysis.gear} weaponSet={analysis.weaponSet} onSlot={setSlot} selected={slot} />
    <div className="gear-comparison">
    <section className="build-card" aria-labelledby="compare-gear">
      <h2 id="compare-gear">Comparar equipamento</h2>
      <p>Cole o texto de um item identificado em inglês e escolha qual peça equipada substituir na simulação.</p>
      <form className="build-form" onSubmit={event => void submit(event)}>
        <div className="build-gear-slot"><span>Slot da troca</span><ChoiceSelect label="Slot da troca" disabled={locked || !slots.length}
          value={slot ?? null} items={slots} onChange={setSlot} /></div>
        <label>Item proposto
          <Textarea rows={5} value={raw} onChange={event => setRaw(event.target.value)} maxLength={8192} disabled={locked} required />
        </label>
        <Button type="submit" className="action primary" disabled={locked || !slot || !raw.trim()}><ClipboardPaste size={15} aria-hidden />
          {loading ? "Calculando troca…" : "Comparar com o equipado"}
        </Button>
      </form>
      {!analysis.engineAvailable && <p className="build-footnote">O motor local do PoB2 está indisponível.</p>}
      {error && <p className="build-error" role="alert">{error}</p>}
    </section>
    {comparison && <section className="build-card" aria-labelledby="gear-result" aria-live="polite">
      <h2 id="gear-result">{comparison.name}</h2>
      <p>Troca em {slotLabel(comparison.slot)} · {analysis.skill || "Cenário importado"}</p>
      <DeltaTable comparison={comparison.values} />
      {comparison.values.limitations && <p className="build-footnote">{comparison.values.limitations}</p>}
    </section>}
    </div>
  </div>;
}

function DeltaTable({ comparison }: { comparison: BuildComparison }) {
  const keys = Object.keys(metrics).filter(metric => comparison.before[metric] !== undefined || comparison.after[metric] !== undefined);
  return <table className="build-deltas">
    <thead><tr><th scope="col">Métrica</th><th scope="col">Antes</th><th scope="col">Depois</th><th scope="col">Variação</th></tr></thead>
    <tbody>{keys.map(metric => {
      const delta = comparison.delta[metric];
      return <tr key={metric}>
        <th scope="row">{metrics[metric] ?? metric}</th>
        <td>{readMetric(metric, comparison.before[metric])}</td><td>{readMetric(metric, comparison.after[metric])}</td>
        <td data-delta={delta === undefined || !delta ? undefined : delta > 0 ? "gain" : "loss"}>{readMetric(metric, delta, true)}</td>
      </tr>;
    })}</tbody>
  </table>;
}

const travelAttributes = Object.entries(travelLabels).map(([value,label])=>({value,label}));
const treeLayers = [{value:"plan",label:"Plano da IA"},{value:"simulation",label:"Simulação do PoB2"}];
const planPrompt = 'Planeje meus próximos pontos no Regexile Companion. Pergunte se quero seguir a build foco ou priorizar o que funciona melhor agora caso isso não esteja claro. Confirme os IDs com search_passive_nodes e confira a rota com preview_passive_plan. Se eu der uma árvore exata, use exactNodeIds e attributes para preservar os atributos e confira se os pontos coincidem. Use publish_passive_plan para desenhar as prioridades sem alterar minha build. Só cite ganhos simulados quando o PoB2 retornar valores.';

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
        {plan ? <ChoiceSelect label="Camada de sugestões" value={shownPlan?"plan":"simulation"} items={treeLayers} onChange={setLayer} /> :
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
    <BuildTree key={focusNode?.visit} initialNode={focusNode?.id} tree={analysis.tree} characterClass={analysis.className} ascendancy={analysis.ascendancy} travelAttribute={travelAttribute} weaponSet={analysis.weaponSet} focus={focus} level={analysis.level}
      plan={shownPlan} recommendations={!shownPlan && paths?.status === "calculated" ? paths.paths : undefined}
      status={shownPlan ? undefined : loading ? "Simulando caminhos no PoB2…" : paths?.status === "unavailable" ? paths.reason : undefined} busy={loading} />
    {!shownPlan && paths?.status === "calculated" && <p className="build-footnote">{paths.examined} caminhos avaliados. {paths.limitations}</p>}
  </section>;
}
