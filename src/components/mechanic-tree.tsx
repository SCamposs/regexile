"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { Tooltip } from "@base-ui/react/tooltip";
import { Coins, Compass, Crown, Diamond, Gem, GitFork, Hourglass, LockKeyhole, Repeat2, Route, Sprout } from "lucide-react";
import type { MechanicTreeData, TreeNode } from "@/src/domain/mechanic-tree";
import { SelectField } from "./form-controls";
import styles from "./mechanic-tree.module.css";

type NodeStatus = "start" | "recommended" | "optional" | "other";
type NodeInfo = { node: TreeNode; status: NodeStatus; choice?: string };

const statusText = { start: "Start", recommended: "Recommended", optional: "Optional", other: "Outside this route" };
const symbols = { deferral: Hourglass, reroll: Repeat2, rite: Route, crown: Crown, reward: Gem, tribute: Coins, wildwood: Sprout };
const arrows = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as const;

function pathBetween(a: TreeNode, b: TreeNode, bend: number) {
  const x = (a.x + b.x) / 2 - (b.y - a.y) * bend;
  const y = (a.y + b.y) / 2 + (b.x - a.x) * bend;
  return `M${a.x},${a.y} Q${x},${y} ${b.x},${b.y}`;
}

function NodeGlyph({ node }: { node: TreeNode }) {
  if (node.kind === "minor") return <span aria-hidden className={styles.dot} />;
  const Glyph = node.symbol ? symbols[node.symbol] : node.kind === "root" ? Compass : node.kind === "choice" ? GitFork : Diamond;
  return <Glyph aria-hidden strokeWidth={1.9} />;
}

function NodeDescription({ node, choice }: NodeInfo) {
  return <div className={styles.description}>
    {node.effects.map(effect => <p key={effect}>{effect}</p>)}
    {choice && <p className={styles.choice}>Farm choice <strong>{choice}</strong></p>}
    {node.options && (node.options.some(option => option.effect) ? <ul>
      {node.options.map(({ name, effect }) => <li key={name}><strong>{name}</strong>{effect && ` · ${effect}`}</li>)}
    </ul> : <p>Choices · {node.options.map(option => option.name).join(", ")}</p>)}
    {node.requires && <p className={styles.requirement}><LockKeyhole size={13} aria-hidden />{node.requires}</p>}
  </div>;
}

export function MechanicTree({ data }: { data: MechanicTreeData }) {
  const nameId = useId();
  const helpId = useId();
  const [routeId, setRouteId] = useState(data.routes[0].id);
  const [selected, setSelected] = useState(data.initialNode ?? data.root);
  const [focused, setFocused] = useState(data.root);
  const [tooltip] = useState(() => Tooltip.createHandle<number>());
  const buttons = useRef(new Map<number, HTMLElement>());
  const route = data.routes.find(item => item.id === routeId) ?? data.routes[0];
  const byId = new Map(data.nodes.map(node => [node.id, node]));
  const highlighted = new Set(route.nodes);
  const optional = new Set(route.optional);
  const status = (id: number): NodeStatus => id === data.root ? "start"
    : highlighted.has(id) ? "recommended" : optional.has(id) ? "optional" : "other";
  const info = (node: TreeNode): NodeInfo => ({ node, status: status(node.id), choice: route.choices?.[node.id] });
  const inspected = info(byId.get(selected) ?? byId.get(data.root)!);
  const options = data.nodes
    .filter(node => node.kind !== "minor" || node.id === selected)
    .map(node => ({ value: String(node.id), label: node.name }))
    .sort((a, b) => a.label.localeCompare(b.label));

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, node: TreeNode) {
    if (event.key === "Home") {
      event.preventDefault();
      buttons.current.get(data.root)?.focus({ preventScroll: true });
      return;
    }
    const direction = arrows[event.key as keyof typeof arrows];
    if (!direction) return;
    event.preventDefault();
    let distance = Infinity;
    let next: TreeNode | undefined;
    for (const candidate of data.nodes) {
      const dx = candidate.x - node.x;
      const dy = candidate.y - node.y;
      const forward = direction[0] * dx + direction[1] * dy;
      if (forward <= 0) continue;
      const score = (dx * dx + dy * dy) / forward;
      if (score >= distance) continue;
      next = candidate;
      distance = score;
    }
    if (next) buttons.current.get(next.id)?.focus({ preventScroll: true });
  }

  return <div className={styles.container}>
    <section className={styles.tree} aria-labelledby={nameId}>
      <header className={styles.header}>
        <div>
          <div className={styles.heading}><h3 id={nameId}>{data.name}</h3><span>{data.patch}</span></div>
          <p id={helpId}>Hover or focus a node for details. Select it to keep its details open.
            <span className="sr-only"> Use arrow keys to move between nodes. Home returns to the start.</span>
          </p>
        </div>
        {data.routes.length > 1 && <RadioGroup className={styles.routes} value={route.id} onValueChange={setRouteId} aria-label="Atlas route">
          {data.routes.map(item => <Radio.Root key={item.id} value={item.id} className={styles.route}
            nativeButton render={<button type="button" />}>{item.label}</Radio.Root>)}
        </RadioGroup>}
      </header>
      <div className={styles.layout}>
        <div className={styles.diagram}>
          <div className={styles.legend}>
            <span><i data-kind="recommended" /> Recommended</span>
            {optional.size > 0 && <span><i data-kind="optional" /> Optional</span>}
            <strong role="status">{highlighted.size} highlighted</strong>
          </div>
          <div className={styles.graph} style={{ aspectRatio: `${data.width} / ${data.height}` }}
            role="group" aria-label="Atlas nodes" aria-describedby={helpId}>
            <svg viewBox={`0 0 ${data.width} ${data.height}`} aria-hidden className={styles.connections}>
              {data.edges.map(([from, to, bend = 0]) => {
                const a = byId.get(from), b = byId.get(to);
                if (!a || !b) return null;
                const included = (id: number) => id === data.root || highlighted.has(id) || optional.has(id);
                const edge = included(from) && included(to) ?
                  optional.has(from) || optional.has(to) ? "optional" : "recommended" : "other";
                return <path key={`${from}-${to}`} d={pathBetween(a, b, bend)} data-kind={edge} vectorEffect="non-scaling-stroke" />;
              })}
            </svg>
            <Tooltip.Provider delay={220} closeDelay={100}>
              {data.nodes.map(node => <Tooltip.Trigger<number> key={node.id} type="button" handle={tooltip} payload={node.id}
                className={styles.node} data-status={status(node.id)} data-kind={node.kind}
                aria-label={node.name} aria-describedby={`${nameId}-node-${node.id}`}
                aria-pressed={node.id === selected} tabIndex={node.id === focused ? 0 : -1}
                style={{ left: `${node.x / data.width * 100}%`, top: `${node.y / data.height * 100}%` }}
                ref={(button: HTMLElement | null) => { if (button) buttons.current.set(node.id, button); else buttons.current.delete(node.id); }}
                onFocus={() => setFocused(node.id)} onClick={() => setSelected(node.id)}
                onKeyDown={event => moveFocus(event, node)}>
                <span className={styles.mark}><NodeGlyph node={node} /></span>
                <span hidden id={`${nameId}-node-${node.id}`}>
                  {[statusText[status(node.id)], ...node.effects, node.requires].filter(Boolean).join(" ")}
                </span>
              </Tooltip.Trigger>)}
              <Tooltip.Root<number> handle={tooltip}>
                {({ payload }) => {
                  const node = payload === undefined ? undefined : byId.get(payload);
                  return <Tooltip.Portal>
                    <Tooltip.Positioner className={styles.positioner} sideOffset={6} collisionPadding={12}>
                      <Tooltip.Popup role="tooltip" className={styles.tooltip}>
                        {node && <><strong>{node.name}</strong><NodeDescription {...info(node)} /></>}
                      </Tooltip.Popup>
                    </Tooltip.Positioner>
                  </Tooltip.Portal>;
                }}
              </Tooltip.Root>
            </Tooltip.Provider>
          </div>
        </div>
        <div className={styles.inspector}>
          <SelectField label="Inspect a passive" value={selected} options={options} onChange={value => setSelected(Number(value))} />
          <div className={styles.inspected} aria-live="polite" aria-atomic="true">
            <span className={styles.nodeState} data-kind={inspected.status}>{statusText[inspected.status]}</span>
            <h4>{inspected.node.name}</h4>
            <NodeDescription {...inspected} />
          </div>
        </div>
      </div>
    </section>
  </div>;
}
