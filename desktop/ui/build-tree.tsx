import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { attributeMap, projectedAllocation, transitionProgress, type Action } from "../../src/companion/transition";
import { ChevronLeft, ChevronRight, LocateFixed, Minus, Plus, Scan, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  allocations, effectiveAllocation, indexPassives, searchPassives, type Passive, type PassiveIndex,
} from "../../src/domain/pob/passive-data";
import type { PobTree } from "../../src/domain/pob/types";
import type { BuildFocus } from "../../src/companion/build-focus";
import type { PassivePlan } from "../../src/companion/passive-plan";
import { compareFocusTree, focusTreeAllocations } from "../../src/companion/focus-tree";
import { ChoiceSelect } from "./controls";
import { linuxHost, sendWindowAction, subscribe } from "./protocol";
import { recall, remember } from "./session";
import "./build-tree.css";

export type TreeRecommendation = {
  nodeId: number;
  path: readonly number[];
  points: number;
  changes: Record<string, number | undefined>;
  attributes?: readonly number[];
  metric?: string;
  percent?: number;
  percentPerPoint?: number;
  dpsPercent?: number;
  dpsPercentPerPoint?: number;
  reason?: string;
};

type BuildTreeProps = {
  profileId: string;
  tree?: PobTree | null;
  characterClass?: string | null;
  ascendancy?: string | null;
  travelAttribute?: string;
  weaponSet?: number | null;
  recommendations?: readonly TreeRecommendation[];
  status?: string;
  busy?: boolean;
  requestRecommendations?: () => void;
  initialNode?: number;
  focus?: BuildFocus;
  level?: number | null;
  plan?: PassivePlan;
};

type View = { x: number; y: number; scale: number };
type Box = { minX: number; maxX: number; minY: number; maxY: number };
type Arc = readonly [cx: number, cy: number, radius: number, start: number, end: number];
type PobGraph = PassiveIndex & { arcs: Record<string, readonly Arc[]> };
type GraphAsset = { version: string; nodes: Passive[] };
type PobGraphAsset = GraphAsset & { source: string; arcs: PobGraph["arcs"] };
type Display = {
  graph: PobGraph;
  allocated: Map<number, number>;
  weaponSet: number | null;
  recommendations: Map<number, number>;
  path: readonly number[];
  selected: number;
  priority?: number;
  focus?: ReturnType<typeof compareFocusTree>;
  target: ReadonlyMap<number, number>;
  edits: ReadonlyMap<number,Action>;
  planned: boolean;
  completed: ReadonlySet<number>;
  attributes: ReadonlyMap<number,string>;
};

const sprite = "./game-assets/poe2-passives-1-0.webp";
const minScale = .004;
const maxScale = .48;
const initialScale = .048;
const formatter = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2, signDisplay: "exceptZero" });
const maxSearchResults = 24;
const emptyRecommendations: readonly TreeRecommendation[] = [];
const cap = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const connectorKey = (a: number, b: number) => `${Math.min(a, b)}:${Math.max(a, b)}`;
const actionLabel:Record<Action,string>={remove:"Remover",Strength:"Força",Intelligence:"Inteligência",Dexterity:"Destreza",shared:"Compartilhado",set1:"Conjunto 1",set2:"Conjunto 2",set3:"Conjunto 3"};
const colors = { remove:"#ff847e", plan:"#dbb9ff", simulation:"#8be0cc", target:"#9bbdff", outside:"#e19b94", reassign:"#ebc49a" };

function bounds(nodes: readonly Passive[]): Box {
  return nodes.reduce((box, node) => ({
    minX: Math.min(box.minX, node.x), maxX: Math.max(box.maxX, node.x),
    minY: Math.min(box.minY, node.y), maxY: Math.max(box.maxY, node.y),
  }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
}

function fit(box: Box, width: number, height: number, maximum = maxScale): View {
  return {
    x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2,
    scale: cap(Math.min((width - 94) / Math.max(1, box.maxX - box.minX),
      (height - 90) / Math.max(1, box.maxY - box.minY)), minScale, maximum),
  };
}

function radius(node: Passive, scale: number) {
  const major = node.type !== "Passive";
  return cap((major ? 82 : 44) * scale, major ? 2.8 : 1.5, major ? 24 : 15);
}

function hit(graph: PassiveIndex, view: View, x: number, y: number) {
  let closest: Passive | undefined;
  let distance = Infinity;
  for (const node of graph.nodes) {
    const dx = (node.x - view.x) * view.scale - x, dy = (node.y - view.y) * view.scale - y;
    if (Math.abs(dx) > 30 || Math.abs(dy) > 30) continue;
    const length = Math.hypot(dx, dy);
    if (length <= Math.max(11, radius(node, view.scale) + 5) && length < distance) {
      distance = length;
      closest = node;
    }
  }
  return closest;
}

function draw(canvas: HTMLCanvasElement, ui: Display, view: View, texture: HTMLImageElement | undefined) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return true;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const x = (node: Passive) => (node.x - view.x) * view.scale + w / 2;
  const y = (node: Passive) => (node.y - view.y) * view.scale + h / 2;
  const active = (id: number) => effectiveAllocation(ui.allocated.get(id), ui.weaponSet);
  const visible = (node: Passive) => x(node) >= -50 && x(node) <= w + 50 && y(node) >= -50 && y(node) <= h + 50;
  const trace = (a: Passive, b: Passive) => {
    const arcs = ui.graph.arcs[connectorKey(a.id, b.id)];
    if (arcs) {
      for (const [cx, cy, radius, start, end] of arcs) {
        const centerX = (cx - view.x) * view.scale + w / 2;
        const centerY = (cy - view.y) * view.scale + h / 2;
        const scaled = radius * view.scale;
        ctx.moveTo(centerX + scaled * Math.cos(start), centerY + scaled * Math.sin(start));
        ctx.arc(centerX, centerY, scaled, start, end);
      }
      return;
    }
    ctx.moveTo(x(a), y(a));
    ctx.lineTo(x(b), y(b));
  };
  ctx.lineCap = "round";
  const focus = ui.focus;
  const edgeStyle = (a: Passive,b: Passive) => {
    if (ui.allocated.has(a.id)&&ui.allocated.has(b.id)){
      const edit=ui.edits.get(a.id)??ui.edits.get(b.id);
      if(edit)return edit==="remove"?"remove":"reassign";
    }
    if (active(a.id) && active(b.id)) return focus && (focus.outside.has(a.id) || focus.outside.has(b.id)) ? "outside" : "allocated";
    if (focus && ui.target.has(a.id) && ui.target.has(b.id) &&
        (focus.missing.has(a.id) || focus.missing.has(b.id) || focus.reassigned.has(a.id) || focus.reassigned.has(b.id))) return "target";
    return "base";
  };
  for (const style of ["base", "allocated", "target", "outside","remove","reassign"] as const) {
    ctx.strokeStyle = style==="base" ? "#3b414c" : style==="allocated" ? "#c9a85e" : colors[style];
    ctx.lineWidth = style==="base" ? .75 : 2.1;
    ctx.setLineDash(style==="outside" ? [2,5] : style==="remove"?[6,5]:style==="reassign"?[9,4]:[]);
    ctx.beginPath();
    for (const [a, b] of ui.graph.edges) {
      if ((visible(a) || visible(b)) && edgeStyle(a,b)===style) trace(a, b);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const pathColor = ui.planned ? colors.plan : colors.simulation;
  ctx.strokeStyle = pathColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let index = 1; index < ui.path.length; index++) {
    const a = ui.graph.byId.get(ui.path[index - 1]), b = ui.graph.byId.get(ui.path[index]);
    if (a && b) trace(a, b);
  }
  ctx.stroke();

  const path = new Set(ui.path);
  // Keep distant priorities as rings. At high density, number the current
  // section first, leaving the nearby nodes readable and the route clear.
  const targets = [...ui.recommendations].flatMap(([id,rank])=>{
    const node=ui.graph.byId.get(id);
    return node && !ui.completed.has(id) && visible(node) ? [{x:x(node),y:y(node),r:radius(node,view.scale),rank}] : [];
  });
  const priority = ui.priority ?? targets[0]?.rank ?? 1;
  const nearby = (rank:number) => targets.length<=12 || Math.abs(rank-priority)<=3;
  for (const node of ui.graph.nodes) {
    if (!visible(node)) continue;
    const cx = x(node), cy = y(node), r = radius(node, view.scale);
    const outside = focus?.outside.has(node.id), needed = focus?.missing.has(node.id), reassigned = focus?.reassigned.has(node.id);
    const color = outside ? colors.outside : needed ? colors.target : reassigned ? colors.reassign :
      active(node.id) ? "#d7b773" : ui.allocated.has(node.id) ? "#ac9379" : "#69717e";
    const ring = (size: number) => {
      ctx.beginPath();
      ctx.arc(cx, cy, size, 0, 2 * Math.PI);
    };
    ring(r);
    ctx.fillStyle = active(node.id) && !texture ? color : "#151920";
    ctx.fill();
    if (texture && node.icon && r >= 4) {
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = active(node.id) || needed || path.has(node.id) ? 1 : .56;
      ctx.drawImage(texture, ...node.icon, cx - r, cy - r, r * 2, r * 2);
      ctx.restore();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = needed || reassigned || active(node.id) ? 1.8 : .8;
    if (outside || (ui.allocated.has(node.id) && !active(node.id))) ctx.setLineDash([2, 2]);
    if (reassigned) ctx.setLineDash([5,3]);
    ctx.stroke();
    ctx.setLineDash([]);

    const edit=ui.edits.get(node.id);
    if(edit){
      const remove=edit==="remove";
      const ink=remove?colors.remove:colors.reassign;
      ring(r+4);
      ctx.strokeStyle=ink;
      ctx.lineWidth=2.25;
      ctx.setLineDash(remove?[4,3]:[8,3]);
      ctx.stroke();
      ctx.setLineDash([]);
      const badge=Math.max(5,Math.min(9,r*.65));
      const bx=cx+r*.78,by=cy-r*.78;
      ctx.beginPath();ctx.arc(bx,by,badge,0,2*Math.PI);ctx.fillStyle=ink;ctx.fill();
      ctx.strokeStyle="#180f12";ctx.lineWidth=1.8;
      ctx.beginPath();ctx.moveTo(bx-badge*.48,by);ctx.lineTo(bx+badge*.48,by);
      if(!remove){ctx.lineTo(bx,by-badge*.45);ctx.moveTo(bx+badge*.48,by);ctx.lineTo(bx,by+badge*.45);}
      ctx.stroke();
    }
    const rank = ui.recommendations.get(node.id);
    const completed = ui.completed.has(node.id);
    if (rank || path.has(node.id) || node.id === ui.selected) {
      ring(r + (edit?9:rank || node.id === ui.selected ? 5 : 2.4));
      ctx.strokeStyle = completed ? "#a898bd" : rank ? pathColor : node.id === ui.selected ? "#fff1c7" : pathColor;
      ctx.lineWidth = rank || node.id === ui.selected ? 2 : 1;
      if (rank && !nearby(rank) && !path.has(node.id)) ctx.globalAlpha=.42;
      ctx.stroke();
      ctx.globalAlpha=1;
    }
    if (node.id===ui.selected && rank) {
      ring(r+9);
      ctx.strokeStyle="#fff1c7";
      ctx.lineWidth=1.5;
      ctx.stroke();
    }
  }
  if (view.scale <= .022) return true;
  targets.sort((a,b)=>Math.abs(a.rank-priority)-Math.abs(b.rank-priority));
  const occupied = [...targets];
  ctx.font = "650 10px Segoe UI, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  for (const target of targets) {
    if (!nearby(target.rank)) continue;
    const badgeRadius=target.rank>=100 ? 12 : target.rank>=10 ? 10 : 8;
    const offset=target.r+badgeRadius+5;
    const choices=[[1,-1],[-1,-1],[1,1],[-1,1],[0,-1],[0,1]].map(([dx,dy])=>({
      x:target.x+dx*offset,y:target.y+dy*offset,r:badgeRadius,
    }));
    const badge=choices.find(pos=>pos.x>=pos.r&&pos.x<=w-pos.r&&pos.y>=pos.r&&pos.y<=h-pos.r&&
      (pos.x<w-174 || pos.y>54) &&
      occupied.every(other=>Math.hypot(other.x-pos.x,other.y-pos.y)>=other.r+pos.r+2));
    if (!badge) continue;
    occupied.push({...badge,rank:target.rank});
    ctx.beginPath();
    ctx.arc(badge.x,badge.y,badge.r,0,Math.PI*2);
    ctx.fillStyle=ui.planned ? "#594276" : "#1e514a";
    ctx.fill();
    ctx.strokeStyle=pathColor;
    ctx.lineWidth=1;
    ctx.stroke();
    ctx.fillStyle=ui.planned ? "#fbf0ff" : "#dbfff7";
    ctx.fillText(String(target.rank),badge.x,badge.y);
  }
  return true;
}

function NodeIcon({ node }: { node: Passive }) {
  if (!node.icon) return <span className="build-tree-icon build-tree-icon-blank" aria-hidden />;
  const [x, y, w, h] = node.icon;
  return <span className="build-tree-icon" aria-hidden style={{
    backgroundImage: `url(${sprite})`,
    backgroundSize: `${1176 / w * 100}% ${1606 / h * 100}%`,
    backgroundPosition: `${x / (1176 - w) * 100}% ${y / (1606 - h) * 100}%`,
  }} />;
}

function TreeCanvas({ display, view, move, choose, fitTree, fitSelection }: {
  display: Display; view: View; move: (value: View | ((current:View)=>View)) => void; choose: (id: number) => void;
  fitTree: (width: number, height: number) => void; fitSelection: (width: number, height: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const map = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; started: View; moved: boolean } | null>(null);
  const [texture, setTexture] = useState<HTMLImageElement>();
  const [failed, setFailed] = useState(false);
  const [hovered, setHovered] = useState<{ node: Passive; left: number; top: number }>();
  const help = useId();

  useEffect(() => {
    const image = new Image();
    image.onload = () => setTexture(image);
    image.src = sprite;
    return () => { image.onload = null; };
  }, []);
  useEffect(() => {
    const surface = canvas.current;
    if (!surface || failed) return;
    let frame = 0;
    function redraw() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (surface && !draw(surface, display, view, texture)) setFailed(true);
      });
    }
    const observer = new ResizeObserver(redraw);
    observer.observe(surface);
    redraw();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [display, view, texture, failed]);

  useEffect(() => {
    if (!linuxHost || failed) return;
    const surface = canvas.current;
    if (!surface) return;
    const enter = () => sendWindowAction("tree.hover", {inside:true});
    const leave = () => sendWindowAction("tree.hover", {inside:false});
    surface.addEventListener("pointerenter", enter);
    surface.addEventListener("pointerleave", leave);
    if (surface.matches(":hover")) enter();
    return () => {
      surface.removeEventListener("pointerenter", enter);
      surface.removeEventListener("pointerleave", leave);
      leave();
    };
  }, [failed]);

  const pinch = useRef<{start:View; x:number; y:number} | null>(null);
  function zoom(factor: number, x = 0, y = 0, start = view) {
    const scale = cap(start.scale * factor, minScale, maxScale);
    const diff = 1 / start.scale - 1 / scale;
    move({ scale, x: start.x + x * diff, y: start.y + y * diff });
  }
  useEffect(() => {
    const surface = canvas.current;
    const container = map.current;
    if (!surface || !container || failed) return;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.altKey) return;
      event.preventDefault();
      setHovered(undefined);
      const box = surface.getBoundingClientRect();
      const factor = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? box.height : 1;
      zoom(Math.exp(cap(-event.deltaY * factor / 350, -.6, .6)), event.clientX - box.left - box.width / 2,
        event.clientY - box.top - box.height / 2);
    };
    // GTK supplies cumulative scale from the gesture start. Keep that original
    // view and anchor even if several updates arrive in a single render frame.
    const unsubscribe = linuxHost && subscribe(event => {
      if (event.event === "tree.pan") {
        const {dx,dy} = event.data;
        setHovered(undefined);
        move(current => ({
          ...current, x:current.x+dx/current.scale, y:current.y+dy/current.scale,
        }));
        return;
      }
      if (event.event !== "pinch") return;
      const data = event.data;
      if (data.phase === "begin") {
        pinch.current = null;
        if (document.elementFromPoint(data.x, data.y) !== surface) return;
        const box = surface.getBoundingClientRect();
        pinch.current = {start:view, x:data.x-box.left-box.width/2, y:data.y-box.top-box.height/2};
        setHovered(undefined);
      } else if (pinch.current) {
        const {start,x,y} = pinch.current;
        zoom(data.scale, x, y, start);
      }
    });
    container.addEventListener("wheel", wheel, { passive: false });
    return () => {
      container.removeEventListener("wheel", wheel);
      if (unsubscribe) unsubscribe();
    };
  });

  function show(action: (width: number, height: number) => void) {
    const surface = canvas.current;
    if (surface) action(surface.clientWidth, surface.clientHeight);
  }

  function complete(event: PointerEvent<HTMLCanvasElement>) {
    const pointer = drag.current;
    if (pointer?.pointer !== event.pointerId) return;
    drag.current = null;
    if (pointer.moved || Math.hypot(pointer.x - event.clientX, pointer.y - event.clientY) > 5) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2, y = event.clientY - rect.top - rect.height / 2;
    const closest = hit(display.graph, view, x, y);
    if (closest) choose(closest.id);
  }

  if (failed) return <p role="status">O mapa não pôde ser desenhado. Use a busca para inspecionar as passivas.</p>;
  return <div className="build-tree-map" ref={map}>
    <div className="build-tree-controls" aria-label="Controles do mapa">
      <Button type="button" aria-label="Diminuir zoom" title="Diminuir zoom" onClick={() => zoom(1 / 1.45)} disabled={view.scale <= minScale}><Minus size={16} /></Button>
      <Button type="button" aria-label="Aumentar zoom" title="Aumentar zoom" onClick={() => zoom(1.45)} disabled={view.scale >= maxScale}><Plus size={16} /></Button>
      <Button type="button" aria-label="Mostrar árvore inteira" title="Mostrar árvore inteira" onClick={() => show(fitTree)}><Scan size={16} /></Button>
      <Button type="button" aria-label="Centralizar seleção" title="Centralizar seleção" onClick={() => show(fitSelection)}><LocateFixed size={16} /></Button>
    </div>
    <canvas ref={canvas} tabIndex={0} role="group" aria-label="Mapa da árvore de passivas" aria-describedby={help}
      data-zoom={view.scale} data-center-x={view.x} data-center-y={view.y} data-selected={display.selected}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        setHovered(undefined);
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, started: view, moved: false };
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (!start) {
          if (event.pointerType !== "mouse") return;
          const rect = event.currentTarget.getBoundingClientRect();
          const x = event.clientX - rect.left, y = event.clientY - rect.top;
          const node = hit(display.graph, view, x - rect.width / 2, y - rect.height / 2);
          setHovered(previous => node && previous?.node.id === node.id ? previous : node ? {
            node, left: x + 12,
            top: cap(y + 14, 48, Math.max(48, rect.height - 116)),
          } : undefined);
          return;
        }
        if (start.pointer !== event.pointerId) return;
        const dx = start.x - event.clientX, dy = start.y - event.clientY;
        if (!start.moved && Math.hypot(dx, dy) < 5) return;
        start.moved = true;
        move({ ...start.started, x: start.started.x + dx / view.scale, y: start.started.y + dy / view.scale });
      }}
      onPointerLeave={() => setHovered(undefined)}
      onPointerUp={complete} onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={event => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const step = 64 / view.scale;
        switch (event.key) {
          case "ArrowLeft": move({ ...view, x: view.x - step }); break;
          case "ArrowRight": move({ ...view, x: view.x + step }); break;
          case "ArrowUp": move({ ...view, y: view.y - step }); break;
          case "ArrowDown": move({ ...view, y: view.y + step }); break;
          case "+": case "=": zoom(1.45); break;
          case "-": zoom(1 / 1.45); break;
          case "Home": show(fitSelection); break;
          case "End": show(fitTree); break;
          default: return;
        }
        event.preventDefault();
      }}>
      Use a busca para focar e inspecionar os nós.
    </canvas>
    {hovered && <div className="build-tree-hover" aria-hidden style={{
      top: hovered.top,
      left: `clamp(8px, ${hovered.left}px, calc(100% - var(--tree-tooltip-width) - 8px))`,
    }}>
      <NodeIcon node={hovered.node} />
      <div><strong>{hovered.node.name}</strong>
        {display.edits.has(hovered.node.id)&&<p>Plano · {actionLabel[display.edits.get(hovered.node.id)!]}</p>}
        {display.attributes.has(hovered.node.id) && <p className="build-tree-attribute">{display.planned?"Plano":"Simulação"} · {display.attributes.get(hovered.node.id)}</p>}
        {hovered.node.stats.slice(0, 3).map((stat, i) => <p key={i}>{stat}</p>)}</div>
    </div>}
    <p className="build-tree-hint" id={help}>{linuxHost ? "Deslize dois dedos, arraste ou use as setas · Pinça, Ctrl + roda ou + e − para zoom" : "Arraste ou use as setas · Ctrl + roda ou + e − para zoom"} · Home centraliza · End mostra tudo</p>
  </div>;
}

export const travelLabels: Record<string,string> = {Strength:"Força", Dexterity:"Destreza", Intelligence:"Inteligência"};
const statsLabels: Record<string, string> = {
  TotalDPS: "DPS", AverageHit: "Dano médio", Life: "Vida", EnergyShield: "Escudo",
  TotalEHP: "Vida efetiva", PhysicalMaximumHitTaken: "Hit físico máximo", ElementalMaximumHitTaken: "Hit elemental máximo",
  Spirit: "Espírito", FireResist: "Res. fogo", ColdResist: "Res. gelo", LightningResist: "Res. raio",
  ChaosResist: "Res. caos", Str: "Força", Dex: "Destreza", Int: "Inteligência",
};

function Explorer({ profileId,tree, graph, recommendations: simulated = emptyRecommendations, weaponSet = null, initialNode,
  status, busy, requestRecommendations, focus, level=null, plan, travelAttribute }: BuildTreeProps & { tree: PobTree; graph: PobGraph }) {
  const owned = useMemo(() => allocations(tree), [tree]);
  const world = useMemo(() => bounds(graph.nodes), [graph]);
  const first = (initialNode===undefined ? undefined : graph.byId.get(initialNode)) ??
    tree.nodes.map(id => graph.byId.get(id)).find(node => node?.type === "Class start") ??
    tree.nodes.map(id => graph.byId.get(id)).find(node => node && !node.isFreeAllocate)
    ?? graph.nodes[0];
  const [saved]=useState(()=>!initialNode ? recall(profileId,"tree",(value):value is View&{selected:number}=>{
    const candidate=value as View&{selected:number};
    return candidate && graph.byId.has(candidate.selected) && [candidate.x,candidate.y,candidate.scale].every(Number.isFinite) &&
      candidate.scale>=minScale && candidate.scale<=maxScale && candidate.x>=world.minX && candidate.x<=world.maxX &&
      candidate.y>=world.minY && candidate.y<=world.maxY;
  }) : undefined);
  const [selected, select] = useState(saved?.selected??first.id);
  const [view, setView] = useState<View>(() => saved??({ x: first.x, y: first.y, scale: initialNode!==undefined ? .15 : initialScale }));
  useEffect(()=>{
    const persist=()=>remember(profileId,"tree",{...view,selected});
    const timer=window.setTimeout(persist,160);
    window.addEventListener("pagehide",persist);
    return ()=>{window.clearTimeout(timer);window.removeEventListener("pagehide",persist);};
  },[profileId,view,selected]);
  const map = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [chosenRoute, setRoute] = useState<number|undefined>(initialNode??saved?.selected);
  const [collapsed,setCollapsed]=useState(()=>window.matchMedia("(max-width:690px)").matches);
  useEffect(()=>{
    const media=window.matchMedia("(max-width:690px)");
    function adapt(){setCollapsed(media.matches);}
    media.addEventListener("change",adapt);
    return ()=>media.removeEventListener("change",adapt);
  },[]);
  const sidebarId=useId();
  const [limit, setLimit] = useState(maxSearchResults);
  const [screen,setScreen]=useState<string>();
  const progress=useMemo(()=>plan?transitionProgress(plan,owned,attributeMap(tree)):undefined,[plan,owned,tree]);
  const predicted=useMemo(()=>plan?projectedAllocation(plan,owned):owned,[plan,owned]);
  const mode=screen==="focus"&&focus?"focus":screen==="current"?"current":plan&&!plan.stale?screen==="result"?"result":"plan":"current";
  const showFocus=mode==="focus";
  const showingRoutes=mode==="plan"||(!plan&&mode==="current");
  const edits=useMemo(()=>new Map((mode==="plan"?progress?.steps:[])?.filter(e=>!e.done).map(e=>[e.nodeId,e.action])),[mode,progress]);
  const visibleAllocation=mode==="result"?predicted:owned;
  const selectedEdit=progress?.steps.find(s=>s.nodeId===selected);
  const [stage,setStage] = useState<number>();
  const focusLevel = stage ?? plan?.focusLevel ?? level;
  const visible = useMemo(()=>new Set(graph.nodes.filter(node=>node.type!=="Class start"&&node.type!=="Ascendancy"&&!node.isFreeAllocate).map(node=>node.id)),[graph]);
  const target = useMemo(()=>focusTreeAllocations(focus,focusLevel),[focus,focusLevel]);
  const canCompare = [...target.keys()].some(id=>visible.has(id));
  const difference = useMemo(()=>showFocus && canCompare ? compareFocusTree(owned,target,visible):undefined,[showFocus,canCompare,owned,target,visible]);
  const stageLevels = useMemo(()=>{
    if (focus?.source!=="planner") return [];
    const levels=new Set([level,plan?.focusLevel].filter(value=>value!=null));
    for (const {level_interval:range} of focus.passives) {
      if (typeof range==="number" && range>0) levels.add(range);
      if (Array.isArray(range)) {
        if (range[0]>0) levels.add(range[0]);
        if (range[1]<100) levels.add(range[1]+1);
      }
    }
    return [...levels].sort((a,b)=>a-b).map(value=>({value:String(value),label:`Nível ${value}`}));
  },[focus,level,plan?.focusLevel]);
  const recommendations = useMemo<readonly TreeRecommendation[]>(()=>plan ?
    plan.priorities.map(item=>({...item,changes:{}})):simulated,[plan,simulated]);
  const consecutiveTotal = useMemo(()=>recommendations.reduce<number[]>((sums,item)=>{
    sums.push((sums.at(-1)??0)+item.points);
    return sums;
  },[]),[recommendations]);
  const progression = useMemo(()=>new Map(plan?.priorities.map(({nodeId,path})=>[nodeId,path.slice(1).filter(id=>owned.get(id)===0).length])),[plan,owned]);
  const completed = useMemo(()=>new Set(plan?.priorities.filter(item=>progression.get(item.nodeId)===item.points).map(item=>item.nodeId)),[plan,progression]);
  const spent = [...progression.values()].reduce((sum,points)=>sum+points,0);
  const ranks = useMemo(() => new Map(recommendations.map((item, i) => [item.nodeId, i + 1])), [recommendations]);
  const routeIndex = recommendations.findIndex(item => item.nodeId === chosenRoute);
  const route = recommendations[routeIndex];
  const pending = recommendations.find(item=>!completed.has(item.nodeId));
  const list = useRef<HTMLOListElement>(null);
  useEffect(()=>{
    const element = list.current;
    const active = element?.querySelector('[aria-pressed="true"]');
    if (!element || !active) return;
    const box = element.getBoundingClientRect(), row = active.getBoundingClientRect();
    // Move the priorities viewport alone; scrolling the page would hide the map.
    if (row.bottom>box.bottom) element.scrollTop+=row.bottom-box.bottom+4;
    else if (row.top<box.top) element.scrollTop-=box.top-row.top+4;
  },[routeIndex, recommendations]);
  const node = graph.byId.get(selected) ?? first;
  const attributes = useMemo(()=>{
    const values = new Map<number,string>();
    for (const item of plan?.attributes ?? []) values.set(item.nodeId,travelLabels[item.attribute]);
    for (const edit of plan?.edits??[]) {
      if(edit.action==="Strength"||edit.action==="Dexterity"||edit.action==="Intelligence")
        values.set(edit.nodeId,travelLabels[edit.action]);
    }
    if (!plan && travelAttribute) {
      for (const item of simulated) for (const id of item.attributes ?? []) values.set(id,travelLabels[travelAttribute]);
    }
    return values;
  },[plan,simulated,travelAttribute]);
  const display = useMemo<Display>(() => ({ graph, allocated:visibleAllocation, weaponSet, edits,
    recommendations:showingRoutes?ranks:new Map(), path:showingRoutes?route?.path??[]:[],selected,
    target, focus:difference, priority:routeIndex>=0 ? routeIndex+1 : undefined, planned:!!plan, completed, attributes:showingRoutes||mode==="result"?attributes:new Map() }),[graph,visibleAllocation,edits,showingRoutes,mode, weaponSet, ranks, route, selected, target, difference, plan, completed, attributes, routeIndex]);
  const matches = useMemo(() => query.trim() ? searchPassives(graph, owned, null, weaponSet, "all", query) : [],
    [graph, owned, query, weaponSet]);
  const selectedNodes = route?.path.map(id => graph.byId.get(id)).filter((value): value is Passive => Boolean(value)) ?? [];

  const motion=useRef(0);
  useEffect(()=>()=>cancelAnimationFrame(motion.current),[]);
  function glide(next:View){
    cancelAnimationFrame(motion.current);
    if(window.matchMedia("(prefers-reduced-motion: reduce)").matches)return move(next);
    const start=performance.now();
    const frame=(now:number)=>{
      const f=1-Math.pow(1-Math.min(1,(now-start)/220),3);
      setView({x:view.x+(next.x-view.x)*f,y:view.y+(next.y-view.y)*f,scale:view.scale+(next.scale-view.scale)*f});
      if(f<1)motion.current=requestAnimationFrame(frame);
    };
    motion.current=requestAnimationFrame(frame);
  }
  function move(update: View | ((current:View)=>View)) {
    cancelAnimationFrame(motion.current);
    setView(current => {
      const next = typeof update === "function" ? update(current) : update;
      return { ...next, x: cap(next.x, world.minX, world.maxX), y: cap(next.y, world.minY, world.maxY) };
    });
  }
  function revealMap(){
    const canvas=map.current?.querySelector("canvas");
    if(canvas && canvas.getBoundingClientRect().top<0) canvas.scrollIntoView({block:"center"});
  }
  function focusRoute(item: TreeRecommendation) {
    const nodes = item.path.map(id => graph.byId.get(id)).filter((value): value is Passive => Boolean(value));
    if (!nodes.length) return;
    if(plan)setScreen("plan");
    select(item.nodeId);
    setRoute(item.nodeId);
    const canvas = map.current?.querySelector("canvas");
    glide(fit(bounds(nodes), canvas?.clientWidth ?? 600, canvas?.clientHeight ?? 373, .17));
    revealMap();
  }
  function choose(id: number) {
    const recommendation = recommendations.find(item => item.nodeId === id);
    if (recommendation&&showingRoutes) focusRoute(recommendation);
    else { select(id); if (!route?.path.includes(id)) setRoute(undefined); }
  }
  function showNode(target: Passive) {
    choose(target.id);
    if (!showingRoutes||!ranks.has(target.id)) glide({ x: target.x, y: target.y, scale: Math.max(.12, view.scale) });
    revealMap();
  }

  const allocation = visibleAllocation.get(node.id);
  const allocationLabel = allocation === undefined ? "Não alocado" : node.isFreeAllocate ? "Alocação gratuita" : allocation === 0 ? "Compartilhado" : `Conjunto de armas ${allocation}`;
  const free = tree.nodes.filter(id=>graph.byId.get(id)?.isFreeAllocate).length;
  const missing = tree.nodes.filter(id => !graph.byId.has(id)).length;

  return <section className="build-tree" aria-label="Árvore de passivas" data-planned={!!plan}>
    <div className="build-tree-heading">
      <div><h2>Árvore de passivas</h2><p>{visibleAllocation.size} {visibleAllocation.size === 1 ? "alocação" : "alocações"}{free > 0 && ` (incluindo ${free} ${free===1?"gratuita":"gratuitas"})`} · {weaponSet ? `Conjunto ${weaponSet}` : "Conjunto de armas não informado"}</p></div>
      {(plan||focus)&&<div className="build-tree-focus-controls">
        <RadioGroup aria-label="Visualização da árvore" className="tree-views" value={mode} onValueChange={v=>setScreen(v)}>
          {[["current","Atual"],["plan","Plano da IA"],["focus","Build foco"],["result","Resultado previsto"]].map(([value,label])=>
            <Radio.Root key={value} className="tree-view" nativeButton render={<button type="button"/>} value={value}
              disabled={value==="focus"?!focus:value!=="current"&&(!plan||!!plan.stale)}>{label}</Radio.Root>)}
        </RadioGroup>
        {showFocus && stageLevels.length>1 && <ChoiceSelect label="Etapa do foco" value={focusLevel!==null?String(focusLevel):null}
          items={stageLevels} onChange={value=>setStage(Number(value))} />}
      </div>}
    </div>
    {missing > 0 && <p className="build-tree-note">{missing} alocações não têm posição no mapa da versão 1.0.</p>}
    <div className="build-tree-legend" aria-label="Legenda da árvore">
          <span data-legend="allocated">Alocado</span>
          {mode==="result"&&<span>Projeção · sem alterar a build</span>}
          {[...edits.values()].includes("remove")&&<span data-legend="remove">Remover</span>}
          {[...edits.values()].some(v=>v!=="remove")&&<span data-legend="reassign">Realocar</span>}
          {showingRoutes&&!!recommendations.length && <span data-legend="priority">{plan ? "Prioridade" : "Simulado"}</span>}
          {difference && <>
            <span data-legend="target">{difference.missing.size} a pegar</span>
            <span data-legend="outside">{difference.outside.size} fora do foco</span>
            {!!difference.reassigned.size && <span data-legend="reassign">{difference.reassigned.size} em outro conjunto</span>}
          </>}
          {showFocus && !canCompare && <span>O foco não tem nós reconhecidos nesta etapa.</span>}
    </div>
    <div className="build-tree-grid" data-collapsed={collapsed}>
      <div ref={map}>
        <TreeCanvas display={display} view={view} move={move} choose={choose}
          fitTree={(w, h) => move(fit(world, w, h))}
          fitSelection={(w, h) => move(fit(bounds(selectedNodes.length ? selectedNodes : [node]), w, h, .17))} />
        {showingRoutes&&route && <div className="build-tree-route-detail">
          <h3>Caminho selecionado</h3>
          {route.reason && <p>{route.reason}</p>}
          <ol className="build-tree-steps" aria-label="Etapas do caminho">
            {selectedNodes.map((value,step)=><li key={value.id}>
              {step>0 && <ChevronRight size={12} aria-hidden />}
              <Button type="button" aria-current={value.id===selected?"step":undefined} title={`#${value.id}`}
                onClick={()=>{ select(value.id); move({x:value.x,y:value.y,scale:Math.max(.12,view.scale)}); }}>
                {attributes.get(value.id) ?? value.name}
              </Button>
            </li>)}
          </ol>
          {route.percentPerPoint !== undefined && route.metric &&
            <p>{formatter.format(route.percentPerPoint)}% {statsLabels[route.metric] ?? route.metric} por ponto</p>}
          <dl>{Object.entries(statsLabels).map(([key, label]) => {
            const change = route.changes[key];
            return typeof change === "number" && change !== 0
              ? <div key={key}><dt>{label}</dt><dd>{formatter.format(change)}</dd></div> : null;
          })}</dl>
        </div>}
        <div className="build-tree-inspector" aria-live="polite">
          <NodeIcon node={node} />
          <div><h3>{node.name}</h3><p>{allocationLabel} · #{node.id}</p>
            {selectedEdit&&(mode==="plan"||mode==="result")&&<p className="tree-decision" data-action={selectedEdit.action}>
              {actionLabel[selectedEdit.action]} · {selectedEdit.reason}</p>}
            {(showingRoutes||mode==="result")&&attributes.has(node.id) && <p className="build-tree-attribute">{plan?"Plano":"Simulação"} · {attributes.get(node.id)}</p>}
            {difference?.missing.has(node.id) && <p>Falta alocar para seguir o foco.</p>}
            {difference?.outside.has(node.id) && <p>Alocado fora do foco selecionado.</p>}
            {difference?.reassigned.has(node.id) && <p>O foco usa outra alocação de conjunto de armas.</p>}
            {node.stats.length ? <ul>{node.stats.map((stat, i) => <li key={i}>{stat}</li>)}</ul> : null}
            {tree.jewels.some(jewel => jewel.nodeId === node.id) && <p>Joia encaixada neste nó.</p>}
          </div>
        </div>
      </div>
      <div className="tree-dock">
      <Button className="action dock-toggle" aria-expanded={!collapsed} aria-controls={sidebarId}
        onClick={()=>setCollapsed(!collapsed)}>{collapsed?"Mostrar sugestões e busca":"Recolher painel"}</Button>
      <aside id={sidebarId} hidden={collapsed} className="build-tree-sidebar" aria-label="Sugestões e busca de passivas">
        <label className="build-tree-search"><span>Encontrar passiva</span>
          <span><Search size={16} aria-hidden /><Input className="control-input" type="search" placeholder="Nome, efeito ou #ID" value={query} maxLength={100}
            onKeyDown={event=>{
              if(event.key==="Escape") setQuery("");
              if(event.key==="Enter" && matches[0]) {event.preventDefault();showNode(matches[0]);}
            }}
            onChange={event => { setQuery(event.target.value); setLimit(maxSearchResults); }} /></span>
        </label>
        {query.trim() && <div className="build-tree-search-results" role="group" aria-label="Resultados de passivas">
          {matches.length === 0 && <p role="status">Nenhuma passiva encontrada.</p>}
          {matches.slice(0, limit).map(item => <Button type="button" key={item.id} aria-pressed={item.id === selected} onClick={() => showNode(item)}>
            <NodeIcon node={item} /><span><strong>{item.name}</strong><small>#{item.id}{visibleAllocation.has(item.id) ? " · Alocado" : ""}</small></span>
          </Button>)}
          {matches.length > limit && <Button className="action" type="button" onClick={() => setLimit(limit + maxSearchResults)}>Mostrar mais</Button>}
        </div>}
        <div className="build-tree-sidebar-head">
          <h3>{plan ? mode==="result"?"Impacto previsto":"Plano de transição" : "Próximos pontos"}</h3>
          {requestRecommendations && <Button className="action" type="button" disabled={busy} onClick={requestRecommendations}>Recalcular</Button>}
        </div>
        {plan?.stale&&<p role="status" className="build-tree-note">A árvore mudou fora do plano. Peça uma nova avaliação antes de prosseguir.</p>}
        {plan && progress && !plan.stale && <>
        <p className="build-tree-plan-summary">{plan.strategy==="focus" ? `Seguindo o foco${plan.focusLevel ? ` · nível ${plan.focusLevel}` : ""}` : "Plano independente"}
          <strong>{progress.complete?"Concluído":plan.points?spent+"/"+plan.points+" pts":progress.steps.filter(s=>s.done).length+"/"+progress.steps.length+" etapas"}</strong></p>
        {plan.points>0 && <div className="build-tree-plan-progress" role="progressbar" aria-label="Pontos do plano alocados"
          aria-valuenow={spent} aria-valuemin={0} aria-valuemax={plan.points}><span style={{inlineSize:`${spent / plan.points * 100}%`}} /></div>}
        {mode==="result"&&plan.impact?<div className="tree-impact">
          <strong>{plan.impact.skill} · PoB2</strong>
          <dl>{Object.entries(statsLabels).map(([key,label])=>{
            const value=plan.impact?.delta[key];
            return value?<div key={key}><dt>{label}</dt><dd data-loss={value<0}>{formatter.format(value)}</dd></div>:null;
          })}</dl>
          {!Object.keys(statsLabels).some(k=>plan.impact?.delta[k])&&<small>Sem alteração nas métricas exibidas.</small>}
          {plan.impact.partial&&<small>Resultado parcial. Há modificadores não modelados.</small>}
          <small>Comparação final com a configuração simulada. Confira os requisitos entre etapas.</small>
        </div>:!plan.impact&&<p className="build-tree-note">Caminhos verificados. Ganhos não simulados.</p>}
        {!!progress.steps.length&&mode!=="result"&&<>
          <div className="tree-balance">
            <span>Recuperar<b>{progress.refunds}</b></span><span>Investir<b>{progress.required}</b></span>
            <span>{progress.net<0?"Sobram":"Adicionais"}<b>{Math.abs(progress.net)}</b></span>
          </div>
          <small className="build-tree-note">Pontos comuns pendentes, sem descontar pontos livres.</small>
          {progress.pools.slice(1).filter(p=>p.required||p.refunds).map(p=>
            <small className="build-tree-note" key={p.set}>Conjunto {p.set} · {p.refunds} a recuperar · {p.required} a investir</small>)}
          <ol className="build-tree-routes tree-edits" aria-label="Alterações em ordem">
            {progress.steps.map(({nodeId,reason,action,previous,done},i)=>{
              const target=graph.byId.get(nodeId);
              return <li key={nodeId}><Button data-edit={action} data-done={done} aria-pressed={selected===nodeId&&mode==="plan"}
                disabled={!target} onClick={()=>{
                  if(!target)return;
                  setScreen("plan");setRoute(undefined);select(nodeId);
                  glide({x:target.x,y:target.y,scale:Math.max(.14,view.scale)});revealMap();
                }}>
                <span className="build-tree-rank">{done?"✓":action==="remove"?"−":"→"}</span>
                <span><strong>{i+1}. {action==="remove"?"Remover":"Realocar"} · {target?.name??"#"+nodeId}</strong>
                  <small>{done?"Concluído":action==="remove"?reason:(previous?travelLabels[previous]+" → ":"")+actionLabel[action]+" · "+reason}</small>
                </span>
              </Button></li>;
            })}
          </ol>
          {plan.points>0&&<h4>Depois, aloque</h4>}
        </>}
        </>}
        {status && <p role="status" className="build-tree-note">{status}</p>}
        {!plan?.stale&&mode!=="result"&&recommendations.length>1 && <div className="build-tree-nav" role="group" aria-label="Navegar pelas prioridades">
          <Button className="action" aria-label="Prioridade anterior" disabled={routeIndex<=0} onClick={()=>focusRoute(recommendations[routeIndex-1])}><ChevronLeft size={16}/></Button>
          {!plan ? <span>{routeIndex<0 ? "Simulações" : (routeIndex+1)+" de "+recommendations.length}</span> : pending ? <Button className="action" onClick={()=>focusRoute(pending)}>Retomar no {ranks.get(pending.nodeId)}º</Button> :
            <span>{progress?.complete?"Plano concluído":"Alocações concluídas"}</span>}
          <Button className="action" aria-label="Próxima prioridade" disabled={routeIndex===recommendations.length-1} onClick={()=>focusRoute(recommendations[routeIndex+1])}><ChevronRight size={16}/></Button>
        </div>}
        {!plan?.stale&&mode!=="result"&&recommendations.length > 0 && <ol className="build-tree-routes" ref={list}>
          {recommendations.map((item, index) => {
            const target = graph.byId.get(item.nodeId);
            const gain = item.percent ?? item.dpsPercent;
            const metric = item.metric ? (statsLabels[item.metric] ?? item.metric) : "DPS";
            return <li key={item.nodeId}>
              <Button type="button" onClick={() => focusRoute(item)} aria-pressed={route?.nodeId === item.nodeId} disabled={!target}>
                <span className="build-tree-rank">{index + 1}</span>
                <span><strong>{attributes.get(item.nodeId) ?? target?.name ?? `Nó #${item.nodeId}`}</strong>
                  <small>{completed.has(item.nodeId) ? "Concluído" : plan && progression.get(item.nodeId) ?
                    `${item.points-(progression.get(item.nodeId)??0)} pts restantes` : `${item.points} ${item.points===1?"ponto":"pontos"}`}
                    {plan && index>0 && !completed.has(item.nodeId) && ` · ${consecutiveTotal[index]} no total`}
                    {gain !== undefined && ` · ${formatter.format(gain)}% ${metric}`}</small>
                </span>
              </Button>
            </li>;
          })}
        </ol>}
      </aside>
      </div>
    </div>
  </section>;
}

function TreeLoader(props: BuildTreeProps & { tree: PobTree }) {
  const [graph, setGraph] = useState<PobGraph>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const read = (name: string) => fetch(`./game-assets/${name}`, { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error("Missing passive graph");
      return response.json();
    });
    Promise.all([read("poe2-pob-tree-1-0.json"), read("poe2-tree-1-0.json")]).then(([native, atlas]: [PobGraphAsset, GraphAsset]) => {
      if (native.source !== "pob2" || !Object.keys(native.arcs ?? {}).length) throw new Error("Missing PoB geometry");
      const icons = new Map(atlas.nodes.map(node => [node.id, node.icon]));
      const nodes = native.nodes.map(node => ({ ...node, icon: icons.get(node.id) }));
      return { ...indexPassives({ version: native.version, nodes }, allocations(props.tree), props.characterClass, props.ascendancy), arcs: native.arcs };
    }).then(value => {
      if (!controller.signal.aborted) setGraph(value);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [retry,props.tree,props.characterClass,props.ascendancy]);
  if (failed) return <section className="build-tree" aria-label="Árvore de passivas">
    <p role="status">Não foi possível carregar o mapa de passivas.</p>
    <Button className="action" type="button" onClick={() => { setFailed(false); setRetry(value => value + 1); }}>Tentar novamente</Button>
  </section>;
  if (!graph) return <p role="status">Carregando a árvore de passivas…</p>;
  return <Explorer key={`${props.tree.id}:${props.tree.nodes.join(",")}`} {...props} graph={graph} />;
}

export function BuildTree({ tree, ...props }: BuildTreeProps) {
  if (!tree) return <p>A árvore aparecerá depois de analisar uma build com passivas salvas.</p>;
  if (tree.version !== "1_0") return <p>O mapa instalado corresponde ao PoE2 1.0. Versão da árvore importada {tree.version || "desconhecida"}.</p>;
  return <TreeLoader {...props} tree={tree} />;
}
