import { createHash, randomUUID } from "node:crypto";
import { resolveShare } from "./share";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { TABLET_DATA, TARGET_PATCH } from "@/src/config/game";
import { regexSections } from "@/src/content/regex";
import { farmGuides } from "@/src/content/farms";
import { filterEntries, filterFarmGuides } from "@/src/lib/search";
import { canonical, compose } from "@/src/domain/regex";
import { compareItems, itemFacts } from "@/src/domain/items";
import { sessionDraftSchema } from "@/src/domain/farms/session";
import { checkFarm, getFarmRecipe } from "@/src/domain/farms";
import { getQuote } from "@/src/domain/economy";
import { diffBuilds, equippedItems, exportBuild, exportPob, parsePob, selectContext } from "@/src/domain/pob";
import { checkSecrets } from "@/src/domain/pob/xml";
import { inputs, scenario, ServiceError } from "./contracts";
import { read, write, migrate, type Snapshot, type State } from "./storage";
import { simulate, engineInfo } from "./worker";

const revision = z.int().nonnegative();
const web = {
  workspace: z.strictObject({}),
  activate: z.strictObject({snapshotId:z.uuid(), revision}),
  saveSession: sessionDraftSchema.safeExtend({revision, sessionId:z.uuid().optional()}),
  build: z.strictObject({snapshotId:z.uuid()}),
  backup: z.strictObject({}),
  restore: z.strictObject({backup:z.unknown(), revision, confirm:z.boolean()}),
  simulate: scenario,
};
export const writes = new Set(["saveSnapshot","saveItem","savePlan","saveSession","activate","restore"]);

function required<T>(value: T | undefined | null): T {
  if (value == null) throw new ServiceError("Record unavailable in this workspace.", "NOT_FOUND", 404);
  return value;
}
function safe<T>(operation: () => T) {
  try { return operation(); }
  catch (e) {
    if (e instanceof z.ZodError) throw e;
    throw new ServiceError(e instanceof Error ? e.message : "Check your input.");
  }
}
function buildOf(snapshot: Pick<Snapshot, "source" | "selection">) {
  return safe(() => selectContext(parsePob(snapshot.source), snapshot.selection ?? {}));
}
function snapshotOf(state: State, id: string | null = state.activeId) {
  return required(state.snapshots.find(s => s.id === id));
}
function page<T>(list: T[], { offset = 0, limit = 20 }: {offset?:number;limit?:number}) {
  return list.slice(offset, offset + limit);
}
function listing(state: State, options: z.infer<typeof inputs.list>) {
  const slice = <T,>(kind: string, rows: T[]) => options.kind && options.kind !== kind ? [] : page(rows, options);
  return {
    revision: state.revision, activeId: state.activeId,
    snapshots: slice("snapshots", state.snapshots).map(({id,name,kind,updatedAt,selection}) => ({id,name,kind,updatedAt,selection})),
    items: slice("items", state.items).map(({id,name,price,updatedAt}) => ({id,name,price,updatedAt})),
    plans: slice("plans", state.plans).map(({id,title,snapshotId,status,updatedAt}) => ({id,title,snapshotId,status,updatedAt})),
    sessions: slice("sessions",state.sessions).map(({id,name,slug,mode,maps,updatedAt})=>({id,name,slug,mode,maps,updatedAt})),
    counts: { snapshots:state.snapshots.length, items:state.items.length, plans:state.plans.length, sessions:state.sessions.length },
  };
}
function checkItem(raw: string) {
  safe(() => checkSecrets(raw));
  if (!raw.trim() || /[\u0000-\u0008]/u.test(raw) || Buffer.byteLength(raw) > 8192)
    throw new ServiceError("Paste one English item of at most 8 KiB.");
  return itemFacts(raw);
}
function summarize(snapshot: Snapshot, b = buildOf(snapshot)) {
  return { id:snapshot.id, name:snapshot.name, kind:snapshot.kind, updatedAt:snapshot.updatedAt, active:b.active,
    source:b.source, provider:snapshot.provider ? "pobb.in" : undefined, className:b.className, ascendancy:b.ascendancy, level:b.level, warnings:b.warnings,
    treeVersion:b.trees.find(t=>t.id===b.active.treeId)?.version ?? null };
}

function planImpact(result:ReturnType<typeof compareItems>) {
  if (result.changes.some(c=>!c.recognized)) throw new ServiceError("Use complete English equipment text with a recognized PoE2 base before planning or exporting.");
  const { deltas, total, checks, incomplete, withinBudget, limitations }=result;
  return {version:1 as const,deltas,total,checks,incomplete,withinBudget,limitations};
}

function reviewBackup(backup: unknown, state: State) {
  const incoming = migrate(backup);
  const start = performance.now();
  const gear = new Map<string,ReturnType<typeof equippedItems>>();
  for (const snapshot of incoming.snapshots) {
    if (!!snapshot.provider !== !!snapshot.providerDigest ||
      (snapshot.providerDigest && createHash("sha256").update(snapshot.source).digest("hex")!==snapshot.providerDigest))
      throw new ServiceError("Shared build content differs from its recorded digest.");
    if (performance.now() - start > 5000) throw new ServiceError("Backup is too complex to validate in one request.");
    const build = buildOf(snapshot);
    gear.set(snapshot.id,equippedItems(build));
  }
  for (const item of incoming.items) checkItem(item.raw);
  for (const proposal of incoming.plans) {
    const impact=planImpact(safe(()=>compareItems(required(gear.get(proposal.snapshotId)),incoming.items,proposal)));
    if (proposal.impact && !isDeepStrictEqual(impact,proposal.impact)) throw new ServiceError("Plan impact differs from the saved equipment. Verify your backup.");
  }
  const conflicts: string[] = [];
  let added = 0;
  function merge<T extends {id: string}>(current: T[], restoring: T[]) {
    for (const record of restoring) {
      const existing = current.find(s=>s.id === record.id);
      if (existing && !isDeepStrictEqual(existing,record)) conflicts.push(record.id);
      else if (!existing) { current.push(record); added++; }
    }
  }
  merge(state.snapshots, incoming.snapshots);
  merge(state.items, incoming.items);
  merge(state.plans, incoming.plans);
  merge(state.sessions, incoming.sessions);
  state.activeId ??= incoming.activeId;
  migrate({schemaVersion:state.schemaVersion, activeId:state.activeId, snapshots:state.snapshots,
    items:state.items, plans:state.plans, sessions:state.sessions});
  return { added, conflicts, activeId:state.activeId };
}

async function dispatch(userId:string, action:string, input:unknown, signal?:AbortSignal) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(userId)) throw new ServiceError("Invalid identity.","UNAUTHORIZED",401);
  switch (action) {
    case "capabilities":
      inputs.capabilities.parse(input);
      return { game:"poe2", targetPatch:TARGET_PATCH, tablets:TABLET_DATA, inGameTested:false, engine:engineInfo(),
        imports:["PoB2 XML","PoB2 share code","Public pobb.in link","English item text"], exports:["summary","build","pob","plan"],
        economy:"Historical completed hours only", atlas:"manual", private:true };
    case "search": {
      const query = inputs.search.parse(input);
      const guides = filterFarmGuides(farmGuides,query.query).map(g=>({slug:g.slug,title:g.title,path:g.path}));
      const filters = filterEntries(regexSections,query.query).map(({entry:e,section})=>({
        id:e.id,title:e.title,path:section.path, pattern:e.verification==="historical"?null:canonical(e),
        verification:e.verification,validatedAgainst:e.validatedAgainst,clientTested:e.clientTested,
      }));
      return { targetPatch:TARGET_PATCH, guides, filters:page(filters,query), total:filters.length };
    }
    case "regex": {
      const args = inputs.regex.parse(input);
      return safe(()=>compose(args,args.text));
    }
    case "recipe": return required(getFarmRecipe(inputs.recipe.parse(input).slug));
    case "checkFarm": {
      const a = inputs.checkFarm.parse(input);
      required(getFarmRecipe(a.slug));
      return safe(()=>checkFarm(a.slug,a.input));
    }
    case "economy": return getQuote(inputs.economy.parse(input));
    case "previewBuild": {
      const args = inputs.previewBuild.parse(input);
      const resolved = await resolveShare(args.source,signal,args.providerDigest);
      const b = buildOf({...args,...resolved});
      return { providerDigest:resolved.providerDigest, active:b.active, className:b.className, ascendancy:b.ascendancy, level:b.level, warnings:b.warnings,
        loadouts:b.loadouts, itemSets:b.itemSets.map(({id,title})=>({id,title})), trees:b.trees.map(({id,title,version})=>({id,title,version})),
        skillSets:b.skillSets.map(({id,title,groups})=>({id,title,groups:groups.map(g=>({id:g.id,label:g.label || g.gems[0]?.name}))})),
        configSets:b.configSets.map(({id,title})=>({id,title})), source:b.source, itemCount:b.items.length };
    }
  }
  const state = await read(userId);
  const updatedAt = new Date().toISOString();
  async function save(expected: number, id: string) {
    return { revision:await write(userId,state,expected), id };
  }
  switch (action) {
    case "workspace": web.workspace.parse(input); return state;
    case "list": return listing(state, inputs.list.parse(input));
    case "build": return buildOf(snapshotOf(state,web.build.parse(input).snapshotId));
    case "context": {
      const options = inputs.context.parse(input);
      if (options.field==="candidates" || options.field==="sessions") {
        if(options.snapshotId) throw new ServiceError("Omit snapshotId for workspace-wide candidates and sessions.");
        const base={revision:state.revision,snapshotId:null,active:null,field:options.field};
        if(options.field==="candidates") return {...base,total:state.items.length,data:page(state.items,options)};
        return {...base,total:state.sessions.length,data:page(state.sessions,options).map(s=>({
          id:s.id,name:s.name,slug:s.slug,version:s.recipe.version,updatedAt:s.updatedAt,
          currentRecipe:isDeepStrictEqual(s.recipe,getFarmRecipe(s.slug)),input:s.input,
          context:s.context,mode:s.mode,maps:s.maps,prepared:s.prepared,completed:s.completed,
        }))};
      }
      const snap = snapshotOf(state,options.snapshotId);
      const b = buildOf(snap), a = b.active;
      const response = <T,>(data:T[])=>({revision:state.revision,snapshotId:snap.id,active:a,data:page(data,options),total:data.length});
      switch(options.field){
        case "equipment": {
          const result=response(equippedItems(b));
          return {...result,data:result.data.map(({raw,slot,itemId})=>({slot,itemId,...itemFacts(raw)}))};
        }
        case "skills":return response(b.skillSets.find(s=>s.id===a.skillSetId)?.groups ?? []);
        case "tree":return response(b.trees.find(s=>s.id===a.treeId)?.nodes ?? []);
        case "configuration":return response(b.configSets.find(s=>s.id===a.configSetId)?.inputs ?? []);
        case "plans":return response(state.plans.filter(p=>p.snapshotId===snap.id));
        default:return response([summarize(snap,b)]);
      }
    }
    case "saveSnapshot": {
      const {revision,providerDigest,source,...rest} = inputs.saveSnapshot.parse(input);
      const args={...rest,...await resolveShare(source,signal,providerDigest??"")};
      const id = randomUUID(), b = buildOf(args);
      state.snapshots.unshift({...args,selection:b.active,id,updatedAt});
      if (args.kind === "character" || !state.activeId) state.activeId = id;
      return save(revision,id);
    }
    case "activate": {
      const a = web.activate.parse(input);
      state.activeId = snapshotOf(state,a.snapshotId).id;
      return save(a.revision,state.activeId);
    }
    case "saveItem": {
      const {revision,...args} = inputs.saveItem.parse(input);
      const facts = checkItem(args.raw), id = randomUUID();
      state.items.unshift({...args,name:args.name ?? facts.name.slice(0,100),id,updatedAt});
      return save(revision,id);
    }
    case "diff": {
      const {beforeId,afterId} = inputs.diff.parse(input);
      return { beforeId,afterId,...diffBuilds(buildOf(snapshotOf(state,beforeId)),buildOf(snapshotOf(state,afterId))) };
    }
    case "saveSession": {
      const {sessionId,revision,...draft} = web.saveSession.parse(input);
      const existing = sessionId ? required(state.sessions.find(s=>s.id===sessionId)) : undefined;
      if ((existing && existing.slug !== draft.slug) || (!isDeepStrictEqual(draft.recipe,getFarmRecipe(draft.slug))
        && !isDeepStrictEqual(draft.recipe,existing?.recipe))) throw new ServiceError("Review the new recipe before saving.");
      const id = sessionId ?? randomUUID();
      state.sessions = [{...draft,id,updatedAt}, ...state.sessions.filter(s=>s.id!==id)];
      return save(revision,id);
    }
    case "savePlan":
    case "simulate":
    case "compare": {
      const saving = action === "savePlan" ? inputs.savePlan.parse(input) : null;
      const args = saving ?? scenario.parse(input);
      const b = buildOf(snapshotOf(state,args.snapshotId));
      const result = safe(()=>compareItems(equippedItems(b),state.items,args));
      if (saving) {
        const { revision, planId, ...draft } = saving;
        const id = planId ?? randomUUID();
        if (planId && required(state.plans.find(p=>p.id===id)).snapshotId !== args.snapshotId)
          throw new ServiceError("Duplicate this plan to change the original snapshot.");
        state.plans = [{...draft,impact:planImpact(result),id,updatedAt}, ...state.plans.filter(p=>p.id!==id)];
        return save(revision,id);
      }
      if (action === "simulate") planImpact(result);
      if (action === "simulate") return simulate(b,result.changes.map(c=>({slot:c.slot,raw:c.after.raw})),signal);
      return {snapshotId:args.snapshotId, active:b.active, ...result, engine:engineInfo()};
    }
    case "backup": {
      web.backup.parse(input);
      const { revision, ...backup } = state;
      return {revision, backup};
    }
    case "restore": {
      const a = web.restore.parse(input);
      const preview = reviewBackup(a.backup,state);
      if (!a.confirm) return preview;
      if (preview.conflicts.length) throw new ServiceError("Restore would overwrite existing records. No changes were made.","CONFLICT",409);
      return {...preview,revision:await write(userId,state,a.revision)};
    }
    case "export": {
      const a = inputs.export.parse(input);
      if(a.format==="plan" && !a.planId) throw new ServiceError("Provide planId to export a plan.");
      const p = a.planId ? required(state.plans.find(p=>p.id===a.planId)) : undefined;
      const s = snapshotOf(state,a.snapshotId ?? p?.snapshotId);
      if (p && p.snapshotId !== s.id) throw new ServiceError("Choose the plan's source snapshot.");
      const b = buildOf(s);
      if(p && a.format==="build") throw new ServiceError("Export .build with snapshotId only. Use PoB2 XML to include plan swaps.");
      if(p) planImpact(safe(()=>compareItems(equippedItems(b),state.items,p)));
      const changes = p?.swaps.map(change=>({ slot:change.slot, raw:required(state.items.find(i=>i.id===change.itemId)).raw }));
      if (a.format === "build") return safe(()=>exportBuild(b,s.name));
      if (a.format === "pob") return {content:safe(()=>exportPob(b,changes)), included:["PoB2 XML", ...(changes?.map(c=>c.slot) ?? [])], omitted:["Workspace history"]};
      const report = {schemaVersion:1,game:"PoE2",targetPatch:TARGET_PATCH,snapshot:summarize(s,b),
        equipment:equippedItems(b).map(e=>({slot:e.slot,base:itemFacts(e.raw).base})),
        plans:p ? [p] : state.plans.filter(p=>p.snapshotId===s.id).slice(0,10),
        shopping:p?.swaps.map(c=>{
          const item=required(state.items.find(i=>i.id===c.itemId));
          return {slot:c.slot,item:item.name,base:itemFacts(item.raw).base,price:item.price??null,owned:c.owned??null};
        }),
        limitations:"Planning only. Verify in PoB2 before applying."};
      return {content:JSON.stringify(report,null,2),included:["Snapshot context","Plan references"],omitted:["Raw import","Credentials","Farm history"]};
    }
    default: throw new ServiceError("Unknown action.");
  }
}

export async function execute(userId:string,action:string,input:unknown,signal?:AbortSignal):Promise<unknown> {
  try {
    if (writes.has(action)) safe(()=>checkSecrets(JSON.stringify(input) ?? ""));
    return await dispatch(userId,action,input,signal);
  } catch (err) {
    if (err instanceof z.ZodError) {
      const field = err.issues[0]?.path.join(".").slice(0,100);
      throw new ServiceError("Invalid " + (field || "input") + ". Check required fields and limits.");
    }
    throw err;
  }
}
