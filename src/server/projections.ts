import { equippedItems, type PobBuild } from "@/src/domain/pob";
import type { Snapshot, State } from "./storage";

export function snapshotInfo(s:Snapshot) {
  const {id,name,kind,selection,notes,updatedAt}=s;
  return {id,name,kind,selection,notes,updatedAt,shared:!!s.provider};
}

export function workspaceView(state:State,farm?:string) {
  const {schemaVersion,revision,items}=state;
  return {
    schemaVersion,revision,items,
    activeId:farm ? null : state.activeId,
    plans:farm ? [] : state.plans,
    snapshots:farm ? [] : state.snapshots.map(snapshotInfo),
    sessions:farm ? state.sessions.filter(s=>s.slug===farm) : [],
  };
}

// Keep the raw import, unused contexts and provider URL out of routine web reads.
// The selected XML is requested separately only for an explicit duplicate/export.
export function buildView(b:PobBuild) {
  const {active,className,ascendancy,level,source,warnings,importedStats}=b;
  const used=new Set(equippedItems(b).map(i=>i.itemId));
  const trees=b.trees.filter(t=>t.id===active.treeId);
  for(const tree of trees) for(const jewel of tree.jewels) used.add(jewel.itemId);
  return {
    active,className,ascendancy,level,source,warnings,importedStats,trees,
    itemSets:b.itemSets.filter(s=>s.id===active.itemSetId),
    items:b.items.filter(i=>used.has(i.id)),
    configSets:b.configSets.filter(s=>s.id===active.configSetId),
    skillSets:b.skillSets.filter(s=>s.id===active.skillSetId),
  };
}

export type SnapshotInfo=ReturnType<typeof snapshotInfo>;
export type BuildView=ReturnType<typeof buildView>;
export type WorkspaceView=ReturnType<typeof workspaceView>;
