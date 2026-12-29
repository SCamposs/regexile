import type { BuildFocus } from "../../src/companion/build-focus";
import type { PassivePlan } from "../../src/companion/passive-plan";
import type { PobTree } from "../../src/domain/pob/types";

export type Profile = { id: string; label: string };
export type RemoteMcpState = {
  tunnelId: string | null;
  profileId: string | null;
  automatic: boolean;
  phase: "not_configured" | "disconnected" | "connecting" | "connected" | "reconnecting" | "authentication_failed" | "unavailable" | "update_required";
  error: string | null;
  available: boolean;
  processRunning: boolean;
  runtimeReady: boolean;
  polling: boolean;
  discovered: boolean;
  observedTools?: string[];
};
export type Character = Profile & {
  fileLinked?: boolean;
  imagesEnabled?: boolean;
  pobCharacter?: string;
  reference: { sheet: string; capturedAt: string; equipment: { slot: string; description: string }[] } | null;
  focus?: BuildFocus;
  effectiveRevision?: string;
};

export type CharacterState = {
  profiles: Profile[];
  activeId: string | null;
  active: Character | null;
  accessEnabled: boolean;
  analysisEnabled?: boolean;
  editingEnabled?: boolean;
  refreshEnabled?: boolean;
  passivePlanEnabled?: boolean;
  gearPlanEnabled?: boolean;
  gearPlanId?: string;
  passivePlan?: PassivePlan | null;
  notice?: string;
  mcpCommand?: string;
  pobNotice?: string;
  pobConfigured?: boolean;
};

export type WindowState = { maximized: boolean; pinned: boolean; };
export type UpdateState = {
  version: string;
  available: string | null;
  highlights: string[];
  justUpdated: boolean;
  phase: "idle" | "checking" | "up_to_date" | "available" | "downloading" | "restarting";
  periodic: boolean;
  progress: number;
  error: string | null;
  result: string | null;
  lastChecked: string | null;
};

export type BuildMetrics = Record<string, number>;
export type BuildAnalysis = {
  profileId:string;
  importedAt:string;
  effectiveRevision?:string;
  version:string;
  engineAvailable:boolean;
  className?:string|null;
  ascendancy?:string|null;
  level:number|null;
  skill:string|null;
  gear:{ slot:string; description:string; corrected?:boolean }[];
  skills:{ id:string; label:string }[];
  skillKey:string|null;
  tree:PobTree|null;
  weaponSet:number|null;
  metrics:BuildMetrics|null;
  metricsError?:string;
  unmodelledSlots?:string[];
  unresolvedPassives?:number[];
  limitations?:string;
};
export type BuildComparison = { before:BuildMetrics; after:BuildMetrics; delta:BuildMetrics; limitations:string; unmodelledSlots?:string[] };
export type BuildTreeAnalysis =
  | { status:"calculated"; paths:{
      nodeId:number; path:number[]; points:number; changes:Record<string,number|undefined>; attributes:number[];
      metric:string; percent:number; percentPerPoint:number; dpsPercent?:number; dpsPercentPerPoint?:number;
    }[]; examined:number; eligible:number; limitations:string; unmodelledSlots?:string[]; unresolvedPassives?:number[] }
  | { status:"unavailable"; reason:string };

type Response =
  | { id: string; ok: true; data: unknown }
  | { id: string; ok: false; error: string };

export type HostEvent =
  | { event: "tree.pan"; data: {dx:number; dy:number} }
  | { event: "pinch"; data: {phase:"begin"; x:number; y:number} | {phase:"scale"; scale:number} }
  | { event: "state"; data: CharacterState }
  | { event: "remote"; data: RemoteMcpState }
  | { event: "updates"; data: UpdateState }
  | { event: "window"; data: WindowState };

type Request = { id: string; action: string; payload?: object };
type HostMessage = HostEvent | Response;
type Port = {
  postMessage: (request: Request) => void;
  addEventListener: (event: "message", listener: (event: MessageEvent<HostMessage>) => void) => void;
};

declare global {
  interface Window {
    chrome?: { webview?: Port };
    webkit?: { messageHandlers?: { regexile?: Pick<Port,"postMessage"> } };
  }
}

const linuxPort = window.webkit?.messageHandlers?.regexile;
export const linuxHost = !!linuxPort;
const port: Port | undefined = linuxPort ? {
  postMessage: message => linuxPort.postMessage(message),
  addEventListener: (_, listener) => window.addEventListener("regexile-reply", event =>
    listener(new MessageEvent("message", {data:(event as CustomEvent).detail}))),
} : window.chrome?.webview;
const pending = new Map<string, { resolve(result: unknown): void; reject(error: Error): void; timer: number }>();
const listeners = new Set<(event: HostEvent) => void>();
let serial = 0;

port?.addEventListener("message", ({ data }) => {
  if (!data || typeof data !== "object") return;
  if ("id" in data) {
    const waiting = pending.get(data.id);
    if (!waiting) return;
    pending.delete(data.id);
    window.clearTimeout(waiting.timer);
    if (data.ok) waiting.resolve(data.data);
    else waiting.reject(new Error(data.error || "A ação não foi concluída."));
  } else {
    for (const listener of listeners) listener(data);
  }
});

export function subscribe(listener: (event: HostEvent) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function request<T>(action: string, payload?: object): Promise<T> {
  if (!port) return Promise.reject(new Error("Abra o Regexile Companion para usar os recursos locais."));
  const id = String(++serial);
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pending.delete(id);
      reject(new Error("O aplicativo não respondeu a tempo. Confira o estado e tente novamente."));
    }, 180_000);
    pending.set(id, { resolve: result => resolve(result as T), reject, timer });
    try {
      port.postMessage({ id, action, payload });
    } catch {
      pending.delete(id);
      window.clearTimeout(timer);
      reject(new Error("Falha na comunicação com a janela."));
    }
  });
}

export function sendWindowAction(action: string, payload?: object) {
  port?.postMessage({ id: String(++serial), action, payload });
}
