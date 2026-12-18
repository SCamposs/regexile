"use client";
import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { SelectField } from "./form-controls";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Minus, Plus, Scan, Search, LocateFixed } from "lucide-react";
import type { PobBuild, PobTree } from "@/src/domain/pob/types";
import { Inspector } from "./inspector";
import {
  allocationLabel, allocations, effectiveAllocation, indexPassives, nodeDelta, searchPassives,
  type Passive, type PassiveIndex,
} from "@/src/domain/pob/passive-data";
import styles from "./passive-tree.module.css";

const sprite = "/game-assets/poe2-passives-1-0.webp";
const source = "https://github.com/grindinggear/poe2-skilltree-export/tree/1.0.0";
type TreeBuild = Pick<PobBuild, "active" | "trees">;
type Props = { build: TreeBuild; compare?: TreeBuild };
type Projection = {
  graph: PassiveIndex;
  current: Map<number, number>;
  previous: Map<number, number> | null;
  weapon: number | null;
};
type View = { x: number; y: number; scale: number };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const center = (node: Passive, scale = 0.16): View => ({ x: node.x, y: node.y, scale });
const major = (node: Passive) => ["Class start", "Keystone", "Ascendancy", "Notable"].includes(node.type);

function draw(canvas: HTMLCanvasElement, atlas: HTMLImageElement | null, view: View, projection: Projection, selected: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const width = Math.round(w * ratio), height = Math.round(h * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const { graph, current, previous, weapon } = projection;
  const x = (node: Passive) => (node.x - view.x) * view.scale + w / 2;
  const y = (node: Passive) => (node.y - view.y) * view.scale + h / 2;
  const effective = (id: number) => effectiveAllocation(current.get(id), weapon);
  const visible = (node: Passive) => x(node) > -40 && x(node) < w + 40 && y(node) > -40 && y(node) < h + 40;
  for (const allocated of [false, true]) {
    ctx.strokeStyle = allocated ? "#d5b16c" : "#454854";
    ctx.lineWidth = allocated ? 2 : 1;
    ctx.beginPath();
    for (const [a, b] of graph.edges) {
      if ((effective(a.id) && effective(b.id)) !== allocated || (!visible(a) && !visible(b))) continue;
      ctx.moveTo(x(a), y(a));
      ctx.lineTo(x(b), y(b));
    }
    ctx.stroke();
  }

  for (const node of graph.nodes) {
    if (!visible(node)) continue;
    const cx = x(node), cy = y(node);
    const active = current.has(node.id);
    const delta = nodeDelta(current, previous, node.id);
    const radius = clamp(view.scale * (major(node) ? 74 : 51), active ? 3 : 1.5, major(node) ? 25 : 19);
    const color = delta === "Added" ? "#b1da9c" : delta === "Removed" ? "#ffa69b" :
      delta === "Reassigned" ? "#c8aff4" : active ? "#e1be73" : "#777c89";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
    ctx.fillStyle = active && effective(node.id) ? color : "#191b21";
    ctx.fill();
    if (atlas && node.icon && radius > 5) {
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = active ? 1 : .66;
      ctx.drawImage(atlas, ...node.icon, cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.restore();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = active || delta ? 2 : 1;
    if (active && !effective(node.id)) ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (delta && radius > 6) {
      ctx.font = "bold 13px Arial";
      ctx.fillStyle = color;
      ctx.fillText(delta === "Added" ? "+" : delta === "Removed" ? "−" : "↔", cx + radius, cy - radius + 1);
    }
  }

  const focus = graph.byId.get(selected);
  if (focus && visible(focus)) {
    const radius = clamp(view.scale * (major(focus) ? 74 : 51), 4, major(focus) ? 25 : 19) + 5;
    ctx.beginPath();
    ctx.arc(x(focus), y(focus), radius, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#fff4db";
    ctx.stroke();
  }
}

function NodeIcon({ node }: { node: Passive }) {
  if (!node.icon) return <span aria-hidden="true" className={styles.marker} />;
  const [x, y, w, h] = node.icon;
  return <span aria-hidden="true" className={styles.icon} style={{
    backgroundImage: `url(${sprite})`,
    backgroundSize: `${1176 / w * 100}% ${1606 / h * 100}%`,
    backgroundPosition: `${x / (1176 - w) * 100}% ${y / (1606 - h) * 100}%`,
  }} />;
}

function PassiveMap({ data, selected, view, move, select }: {
  data: Projection; selected: Passive; view: View;
  move: (view: View) => void; select: (node: Passive) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; start: View; pointer: number } | null>(null);
  const instructions = useId();
  const [atlas, setAtlas] = useState<HTMLImageElement | null>(null);
  const [mapFailed, setMapFailed] = useState(false);

  useEffect(() => {
    const image = new Image();
    image.onload = () => setAtlas(image);
    image.src = sprite;
    return () => { image.onload = null; };
  }, []);
  useEffect(() => {
    if (mapFailed) return;
    const surface = canvas.current!;
    let frame = 0;
    const redraw = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        try {
          if (draw(surface, atlas, view, data, selected.id) === false) setMapFailed(true);
        } catch { setMapFailed(true); }
      });
    };
    const observer = new ResizeObserver(redraw);
    observer.observe(surface);
    redraw();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [atlas, view, data, selected.id, mapFailed]);

  function pan(start: View, dx: number, dy: number) {
    move({ x: clamp(start.x + dx / start.scale, -23000, 23000), y: clamp(start.y + dy / start.scale, -21000, 21000), scale: start.scale });
  }
  function zoom(factor: number) {
    move({ ...view, scale: clamp(view.scale * factor, .004, .52) });
  }
  function fit() {
    const { clientWidth, clientHeight } = canvas.current!;
    move({ x: 0, y: 0, scale: Math.max(.004, Math.min(clientWidth / 48000, clientHeight / 44000)) });
  }
  function key(event: KeyboardEvent<HTMLCanvasElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case "ArrowLeft": pan(view, -60, 0); break;
      case "ArrowRight": pan(view, 60, 0); break;
      case "ArrowUp": pan(view, 0, -60); break;
      case "ArrowDown": pan(view, 0, 60); break;
      case "+": case "=": zoom(1.5); break;
      case "-": zoom(1 / 1.5); break;
      case "Home": move(center(selected)); break;
      default: return;
    }
    event.preventDefault();
  }
  function end(event: PointerEvent<HTMLCanvasElement>) {
    const start = drag.current;
    if (start?.pointer !== event.pointerId) return;
    drag.current = null;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - bounds.left - bounds.width / 2;
    const y = event.clientY - bounds.top - bounds.height / 2;
    let nearest: Passive | undefined;
    let distance = 26;
    for (const node of data.graph.nodes) {
      const dist = Math.hypot((node.x - view.x) * view.scale - x, (node.y - view.y) * view.scale - y);
      if (dist < distance) { nearest = node; distance = dist; }
    }
    if (nearest) select(nearest);
  }

  if (mapFailed) return <p role="status">The map could not render. Search and select nodes in the list to inspect them.</p>;
  return <div className={styles.map}>
    <canvas ref={canvas} tabIndex={0} role="group" aria-label="Passive tree map" aria-describedby={instructions}
      onKeyDown={key}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, y: event.clientY, start: view, pointer: event.pointerId };
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (start?.pointer === event.pointerId) pan(start.start, start.x - event.clientX, start.y - event.clientY);
      }}
      onPointerUp={end} onPointerCancel={() => { drag.current = null; }}>
      Use the searchable list to inspect each passive.
    </canvas>
    <div className={styles.toolbar}>
      <Button type="button" aria-label="Zoom out" onClick={() => zoom(1 / 1.5)} disabled={view.scale <= .004}><Minus size={16} /></Button>
      <Button type="button" aria-label="Zoom in" onClick={() => zoom(1.5)} disabled={view.scale >= .52}><Plus size={16} /></Button>
      <Button type="button" aria-label="Fit entire tree" title="Fit entire tree" onClick={fit}><Scan size={16} /></Button>
      <Button type="button" aria-label="Center selected node" title="Center selected node" onClick={() => move(center(selected))}><LocateFixed size={16} /></Button>
    </div>
    <p id={instructions}>Drag or use arrow keys to pan. Use + and − to zoom. Press Home to center the selection.</p>
  </div>;
}

function Explorer({ graph, spec, other, weapon }: {
  graph: PassiveIndex; spec: PobTree; other?: PobTree; weapon: number | null;
}) {
  const data = useMemo(() => ({
    graph, current: allocations(spec), previous: other ? allocations(other) : null, weapon,
  }), [graph, spec, other, weapon]);
  const { current, previous } = data;
  const allocated = spec.nodes.map(id => graph.byId.get(id)).filter((n): n is Passive => !!n);
  const first = allocated.find(n => n.type === "Class start") ?? allocated[0] ?? graph.nodes[0];
  const [selected, setSelected] = useState(first);
  const [view, move] = useState(() => center(first));
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<string>();
  const filter = scope === "active" && !weapon ? "allocated" : scope ?? (allocated.length && !query.trim() ? "allocated" : "all");
  const [limit, setLimit] = useState(30);
  const matches = useMemo(() => searchPassives(graph, current, previous, weapon, filter, query),
    [query, filter, current, previous, graph, weapon]);
  const missing = spec.nodes.filter(id => !graph.byId.has(id));
  const missingPrevious = other?.nodes.filter(id => !graph.byId.has(id)) ?? [];
  const neighbors = useMemo(() => graph.edges.flatMap(([a, b]) =>
    a.id === selected.id ? [b] : b.id === selected.id ? [a] : []), [graph, selected.id]);
  const jewel = spec.jewels.find(s => s.nodeId === selected.id);
  const label = (node: Passive) => {
    const delta = nodeDelta(current, previous, node.id);
    return [delta, allocationLabel(current.get(node.id))].filter(Boolean).join(" · ");
  };
  function select(node: Passive) {
    setSelected(node);
    move(center(node, Math.max(view.scale, .16)));
  }

  return <section className={styles.tree} aria-label="Passive skill tree">
    <header>
      <strong>{spec.title}</strong>
      <span>{current.size} allocated · {weapon ? `Weapon set ${weapon}` : "Weapon set unknown"}</span>
      <a href={source} target="_blank" rel="noreferrer">GGG tree 1.0.0</a>
    </header>
    {other && <p>Compared with {other.title}. The Changes list shows added, removed and reassigned nodes.</p>}
    {[...current.values()].some(slot => slot && slot !== weapon) && <p>A dashed ring marks an allocation outside the active weapon set.</p>}
    {missing.length > 0 && <details><summary>{missing.length} allocated IDs missing from the 1.0.0 map</summary>{missing.join(", ")}</details>}
    {missingPrevious.length > 0 && <details><summary>{missingPrevious.length} previous IDs missing from the map</summary>{missingPrevious.join(", ")}</details>}
    <div className={styles.grid}>
      <div>
        <PassiveMap data={data} view={view} selected={selected} move={move} select={select} />
        <div className={styles.detail} aria-live="polite">
          <NodeIcon node={selected} />
          <div>
            <strong>{selected.name}</strong>
            <p>{selected.type} · #{selected.id} · {label(selected)}</p>
            {previous && <p>Previous allocation · {allocationLabel(previous.get(selected.id))}</p>}
            {selected.stats.map((line, index) => <p key={index} className={styles.stat}>{line}</p>)}
          </div>
          <Inspector trigger="Inspect" title={selected.name}>
            <p><NodeIcon node={selected} /> {selected.type} · #{selected.id} · {label(selected)}</p>
            {selected.stats.map((line, index) => <p key={index}>{line}</p>)}
            {jewel && <p>Socketed jewel · Item #{jewel.itemId}</p>}
            {previous && <p>Previous allocation · {allocationLabel(previous.get(selected.id))}</p>}
            {neighbors.length > 0 && <>
              <strong>Connected nodes</strong>
              <ul>{neighbors.map(node => <li key={node.id}>{node.name} · #{node.id} · {label(node)}</li>)}</ul>
            </>}
            <p>PassiveSkills ID · <code>{selected.key}</code></p>
            <a href={source} target="_blank" rel="noreferrer">GGG passive tree export 1.0.0</a>
          </Inspector>
        </div>
      </div>
      <div>
        <div className={styles.search}>
          <label>
            <Search size={15} aria-hidden="true" />
            <Input type="search" aria-label="Search passive nodes" placeholder="Name, effect or #ID" maxLength={100} value={query}
              onChange={event => {
                setQuery(event.target.value);
                setLimit(30);
              }} />
          </label>
          <SelectField label="Passive node scope" hideLabel className={styles.searchScope} value={filter} onChange={value => { setScope(value); setLimit(30); }}
            options={[
              { value: "all", label: "All nodes" }, { value: "allocated", label: "Allocated" },
              ...(weapon ? [{ value: "active", label: `Set ${weapon} + shared` }] : []),
              ...(previous ? [{ value: "changes", label: "Changes" }] : []),
            ]} />
        </div>
        <p role="status">{matches.length ? `${matches.length} matching node${matches.length === 1 ? "" : "s"}` : "No matches. Try another effect or scope."}</p>
        <div className={styles.list} aria-label="Passive nodes" role="group">
          {matches.slice(0, limit).map(node => <Button type="button" key={node.id} onClick={() => select(node)} aria-pressed={node.id === selected.id}>
            <NodeIcon node={node} />
            <span>{node.name}<small>#{node.id} · {label(node)}</small></span>
          </Button>)}
          {limit < matches.length && <Button type="button" className={styles.more} onClick={() => setLimit(limit + 30)}>Show more nodes</Button>}
        </div>
      </div>
    </div>
  </section>;
}

function Loader({ spec, other, weapon }: { spec: PobTree; other?: PobTree; weapon: number | null }) {
  const [graph, setGraph] = useState<PassiveIndex>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/game-assets/poe2-tree-1-0.json", { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("Tree unavailable");
        return response.json();
      })
      .then(indexPassives)
      .then(index => { if (!controller.signal.aborted) setGraph(index); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);

  if (error) return <div className={styles.tree}>
    <p role="status">The tree data could not load. Your saved passive IDs are still available.</p>
    <p>{spec.nodes.join(", ")}</p>
    <Button type="button" onClick={() => { setError(false); setAttempt(attempt + 1); }}>Retry tree</Button>
  </div>;
  if (!graph) return <p role="status">Loading passive nodes…</p>;
  return <Explorer key={`${spec.id}-${spec.nodes.join(",")}-${other?.id}`} graph={graph} spec={spec} other={other} weapon={weapon} />;
}

export default function PassiveTree({ build, compare }: Props) {
  const spec = build.trees.find(tree => tree.id === build.active.treeId);
  const other = compare?.trees.find(tree => tree.id === compare.active.treeId);
  if (!spec) return <p>Choose a passive tree to view its nodes.</p>;
  if (spec.version !== "1_0") return <div className={styles.tree}>
    <p>This tree uses {spec.version || "an unknown version"}. Only the 1.0.0 map is available.</p>
    <p>Saved IDs · {spec.nodes.join(", ") || "None"}</p>
  </div>;
  const previous = other?.version === "1_0" ? other : undefined;
  return <>
    {compare && !previous && <p>The comparison needs a second 1.0.0 tree.</p>}
    <Loader spec={spec} other={previous} weapon={build.active.weaponSet} />
  </>;
}
