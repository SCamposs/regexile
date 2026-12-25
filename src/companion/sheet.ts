import { equippedItems } from "../domain/pob/equipment";
import { allocations, effectiveAllocation, grantedSocket } from "../domain/pob/passive-data";
import ids from "../domain/pob/planner-ids.json";
import type { PobBuild, PobContext, PobSwap } from "../domain/pob/types";
import type { simulate } from "../server/worker";
import { gameName, isGearSlot, itemSummary } from "./sheet-items";

export const SHEET_MAX_BYTES = 24 * 1024;

// Works on both the parse result and the web projection. In particular, the
// original input, Import attributes and user notes are not needed here.
type SheetBuild = Pick<PobBuild, "active" | "className" | "ascendancy" | "level" | "source" |
  "itemSets" | "items" | "skillSets" | "trees" | "configSets" | "importedStats">;
type Simulation = Awaited<ReturnType<typeof simulate>>;
export interface SheetOptions {
  /** UTC timestamp of the local import, not the time of the account sync. */
  importedAt?: string;
  /** These swaps are already reflected in the build. Only their slots are used. */
  confirmed?: readonly PobSwap[];
  candidates?: readonly PobSwap[];
  /** Supply only a fresh calculation on this exact build and these candidates. */
  simulation?: Simulation;
  effective?: boolean;
}

const metrics = {
  Life: "Vida", EnergyShield: "Escudo de energia", Mana: "Mana", Spirit: "Espírito",
  FireResist: "Resistência a fogo", ColdResist: "Resistência a frio",
  LightningResist: "Resistência a raio", ChaosResist: "Resistência a caos",
  Armour: "Armadura", Evasion: "Evasão", Str: "Força", Dex: "Destreza", Int: "Inteligência",
  AverageHit: "Dano médio por acerto", TotalDPS: "DPS da habilidade",
};
const format = new Intl.NumberFormat("pt-BR", { useGrouping: false, maximumFractionDigits: 3 });
const decimal = /^-?\d{1,12}(?:\.\d{1,16})?$/;
const classes = new Set<string>(Object.values(ids.classes));
const ascendancies = new Set<string>(Object.values(ids.ascendancies).map(asc => asc.name));

function sameContext(active: PobContext, result: Extract<Simulation, { status: "calculated" }>["baseline"]) {
  return (["itemSetId", "skillSetId", "mainSkillId", "treeId", "configSetId", "weaponSet"] as const)
    .every(key => active[key] === result[key]);
}

function stats(build: SheetBuild, { confirmed, candidates, simulation }: SheetOptions) {
  const calculated = simulation?.status === "calculated" ? simulation : null;
  const comparison = !!calculated && !!candidates?.length;
  const lines: string[] = [];
  const baseline = new Map<string, number>();
  if (calculated) {
    if (![calculated.baseline, calculated.candidate].every(result => sameContext(build.active, result))
        || calculated.baseline.skill !== calculated.candidate.skill) {
      return ["Cálculo descartado por diferença na seleção ou na habilidade. Recalcule no PoB2."];
    }
    for (const [key, value] of Object.entries(calculated.baseline.metrics)) baseline.set(key, value);
    const version = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(calculated.engine.version) ? " " + calculated.engine.version : "";
    lines.push("Motor PoB2" + version + " · " + (gameName(calculated.baseline.skill) ?? "habilidade principal") +
      (comparison ? " · todas as trocas juntas." : "."));
  } else {
    if (simulation) lines.push("Motor indisponível para esta seleção.");
    if (!confirmed?.length) {
      for (const row of build.importedStats) {
        if (row.type === "PlayerStat" && Object.hasOwn(metrics, row.stat) && decimal.test(row.value)) {
          baseline.set(row.stat, Number(row.value));
        }
      }
    }
    if (!baseline.size) return [...lines, "Sem totais confiáveis. Recalcule a build no PoB2."];
    lines.push("Valores salvos no PoB2, possivelmente desatualizados." +
      (candidates?.length ? " As trocas em avaliação não foram calculadas." : ""));
  }
  lines.push("", comparison ? "| Métrica | Referência | Após trocas | Diferença |" : "| Métrica | Referência |",
    comparison ? "| --- | ---: | ---: | ---: |" : "| --- | ---: |");
  for (const [key, label] of Object.entries(metrics)) {
    const before = baseline.get(key);
    if (before === undefined || !Number.isFinite(before)) continue;
    const unit = key.endsWith("Resist") ? "%" : "";
    const left = "| " + label + " | " + format.format(before) + unit + " |";
    if (!comparison) { lines.push(left); continue; }
    const after = calculated.candidate.metrics[key];
    if (!Number.isFinite(after)) { lines.push(left + " — | — |"); continue; }
    const change = after - before;
    const delta = (change > 0 ? "+" : "") + format.format(change) + (unit ? " p.p." : "");
    lines.push(left + " " + format.format(after) + unit + " | " + delta + " |");
  }
  lines.push("", "Métricas ausentes são desconhecidas. Confira a penalidade de campanha, os requisitos e a mobilidade no jogo.");
  if (comparison) lines.push("Os totais já incluem as trocas. Não some os modificadores novamente.");
  return lines;
}

// Only explicit and typed conditions. PoB placeholders, custom text, set
// titles and free-form user labels must not become instructions for the model.
function conditions(build: SheetBuild) {
  const config = build.configSets.find(set => set.id === build.active.configSetId);
  if (!config) return "Configuração de combate desconhecida.";
  const values = new Set<string>();
  const numbers: Record<string, string> = {
    enemyLevel: "nível do alvo", enemyDistance: "distância do alvo", resistancePenalty: "penalidade de resistência",
  };
  const flags: Record<string, string> = {
    conditionEnemyFrozen: "alvo congelado", conditionEnemyChilled: "alvo resfriado",
    conditionEnemyShocked: "alvo em choque", conditionEnemyIgnited: "alvo incendiado",
    conditionFullLife: "vida cheia", conditionLowLife: "vida baixa",
  };
  for (const { name, number, boolean } of config.inputs) {
    if (Object.hasOwn(numbers, name) && decimal.test(number)) values.add(numbers[name] + " " + format.format(Number(number)));
    if (Object.hasOwn(flags, name) && /^(true|false)$/.test(boolean))
      values.add(flags[name] + " (" + (boolean === "true" ? "sim" : "não") + ")");
  }
  if (config.customModifiers.some(c => c.enabled && c.text.trim())) values.add("modificadores personalizados ativos, texto omitido");
  return "Hipóteses de combate selecionadas · " + ([...values].join(", ") || "sem detalhes compartilhados") + ".";
}

function* skillGroups(build: SheetBuild) {
  const { active } = build;
  const groups = build.skillSets.find(set => set.id === active.skillSetId)?.groups ?? [];
  const enabled = groups.filter(group => group.enabled && active.weaponSet && group.weaponSets.includes(active.weaponSet));
  const main = enabled.find(group => group.id === active.mainSkillId);
  if (!main) yield "Grupo principal indefinido ou inativo neste conjunto de armas.";
  for (const group of main ? [main, ...enabled.filter(g => g !== main)] : enabled) {
    const gems = group.gems.filter(g => g.enabled).map(gem =>
      (gameName(gem.name) ?? "gema sem nome reconhecido") +
      (gem.level !== null ? " nv. " + gem.level : "") + (gem.quality !== null ? " Q" + gem.quality + "%" : ""));
    if (gems.length || group === main)
      yield "- " + (group === main ? "**Principal**" : "Grupo " + group.id) + " · " + (gems.join(" + ") || "sem gemas habilitadas");
  }
}

function* passives(build: SheetBuild) {
  const tree = build.trees.find(t => t.id === build.active.treeId);
  const weapon = build.active.weaponSet;
  if (!tree || tree.version !== "1_0" || !weapon || !tree.nodes.length) {
    yield "Confira a árvore e o conjunto de armas no PoB2. Passivas ativas não verificadas.";
    return;
  }
  const nodes = allocations(tree);
  const selected = tree.nodes.filter(id => effectiveAllocation(nodes.get(id), weapon));
  yield "Árvore 1.0 · " + selected.length + " nós compartilhados ou do conjunto de armas " + weapon + ".";
  const items = new Map(build.items.map(item => [item.id, item.raw]));
  for (const { nodeId, itemId } of tree.jewels) {
    const special=grantedSocket(tree,nodeId);
    if (special && !nodes.has(nodeId)) {
      const raw=items.get(itemId);
      yield "- " + special + " · " + (raw ? itemSummary(raw) : "item ausente") + " (ativação a confirmar no PoB2)";
      continue;
    }
    if (!effectiveAllocation(nodes.get(nodeId), weapon)) continue;
    const raw = items.get(itemId);
    yield "- Joia no nó " + nodeId + " · " + (raw ? itemSummary(raw) : "item ausente");
  }
  for (let i = 0; i < selected.length; i += 32) yield "- IDs · " + selected.slice(i, i + 32).join(", ");
}

function* sheetLines(build: SheetBuild, options: SheetOptions) {
  const { active } = build;
  const gear = equippedItems(build);
  const confirmed = new Set(options.confirmed?.map(item => item.slot));
  const imported = options.importedAt;
  const time = imported && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?Z$/.test(imported) &&
    Number.isFinite(Date.parse(imported)) ? imported : "horário desconhecido";
  const character = build.className && classes.has(build.className) ? build.className : "classe desconhecida";
  const ascendancy = build.ascendancy && ascendancies.has(build.ascendancy) ? " / " + build.ascendancy : "";
  const loadout = active.loadoutId && /^[A-Z0-9]{1,4}$/i.test(active.loadoutId) ? "Loadout " + active.loadoutId + " · " : "";
  yield "# PoE2 · " + character + ascendancy + " · nível " + (build.level ?? "?");
  yield "";
  yield "Importação local do PoB2 (" + (build.source === "xml" ? "XML" : "código") + ") · " + time + ".";
  yield "A sincronização com a conta é desconhecida. A referência pode ser um plano ou uma versão anterior do personagem.";
  yield loadout + "Itens " + (active.itemSetId ?? "?") + " · armas " + (active.weaponSet ?? "?") +
    " · habilidades " + (active.skillSetId ?? "?") + " · grupo " + (active.mainSkillId ?? "?") +
    " · árvore " + (active.treeId ?? "?") + " · configuração " + (active.configSetId ?? "?") + ".";
  yield "";
  yield "## Atributos";
  yield "";
  yield conditions(build);
  yield* stats(build, options);
  yield "";
  yield options.effective ? "## Equipamento da build efetiva" : "## Equipamento da referência";
  yield "";
  yield "Somente o conjunto selecionado. Modificadores reconhecidos em inglês. Confira as linhas omitidas no PoB2.";
  if (!gear.length) yield "Sem equipamento disponível nesta seleção.";
  for (const { slot, raw } of gear) {
    if (!isGearSlot(slot)) { yield "- Posição desconhecida, item omitido."; continue; }
    const source = confirmed.has(slot) ? " (troca confirmada pelo jogador)" : "";
    yield "- **" + slot + "**" + source + " · " + itemSummary(raw);
  }
  if (options.candidates?.length) {
    yield "";
    yield "## Candidatos em avaliação";
    yield "";
    yield "Ainda não equipados. Compra, preço e disponibilidade desconhecidos.";
    for (const { slot, raw } of options.candidates) {
      if (!isGearSlot(slot)) { yield "- Posição desconhecida, candidato omitido."; continue; }
      yield "- **" + slot + "** · " + itemSummary(raw);
    }
  }
  yield "";
  yield "## Gemas habilitadas neste conjunto";
  yield "";
  yield* skillGroups(build);
  yield "";
  yield "## Passivas e joias";
  yield "";
  yield* passives(build);
}

// Bound the UTF-8 payload in desktop, web and MCP alike. Stop before the first
// overflowing line to avoid cutting a modifier or presenting a partial number.
export function prepareSheet(build: SheetBuild, options: SheetOptions = {}) {
  const encoder = new TextEncoder();
  const notice = "\n**Ficha parcial.** O limite de tamanho foi atingido. Confira os dados ausentes antes de decidir.\n";
  let remaining = SHEET_MAX_BYTES - encoder.encode(notice).length;
  const lines: string[] = [];
  for (const line of sheetLines(build, options)) {
    remaining -= encoder.encode(line).length + 1;
    if (remaining < 0) return { markdown: lines.join("\n") + "\n" + notice, truncated: true };
    lines.push(line);
  }
  return { markdown: lines.join("\n") + "\n", truncated: false };
}

export function renderSheet(build: SheetBuild, options: SheetOptions = {}) {
  return prepareSheet(build, options).markdown;
}
