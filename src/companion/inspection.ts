import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { z } from "zod";
import { parsePob } from "../domain/pob";
import { grantedSocket } from "../domain/pob/passive-data";
import { readArtwork, readBuildSnapshot } from "./character-state";
import { imageIndex } from "./item-art";
import { gearGuidance } from "./gear-focus";
import { inspectableItems, installedRunes, itemDetails } from "./item-details";
import { isGearSlot } from "./sheet-items";

export async function equipment(request:unknown) {
  const data=z.object({profileId:z.uuid(),importedAt:z.iso.datetime().optional(),effectiveRevision:z.uuid().optional()}).parse(request);
  const snapshot=await readBuildSnapshot(data.profileId,data.importedAt,data.effectiveRevision);
  const build=parsePob(snapshot.input);
  const tree=build.trees.find(t=>t.id===build.active.treeId);
  const {enabled:imagesEnabled,records}=await readArtwork(data.profileId,snapshot.effectiveRevision);
  const art=imageIndex(build,records);
  const {focusGear,priorities}=await gearGuidance(build,data.profileId,snapshot.effectiveRevision);
  if(imagesEnabled && focusGear) await Promise.all(focusGear.map(async entry=>{
    if(entry.status!=="ambiguous" && !entry.hasVariant) entry.art=await art.target(entry);
  }));
  const items=await Promise.all(inspectableItems(build).flatMap(({slot,nodeId,item})=>{
    if (!item) return [];
    const details=itemDetails(item);
    return [{slot:slot??"Jewel "+nodeId,nodeId,raw:item.raw,name:details.name,details,
      socketName:tree&&nodeId!==null?grantedSocket(tree,nodeId):undefined,
      corrected:snapshot.corrected.some(t=>t.kind==="gear"?t.slot===slot:t.nodeId===nodeId),
      runeSlots:installedRunes(build,slot)}];
  }).map(async entry=>({
    ...entry,
    art:entry.corrected ? undefined : await art.equipped(entry.raw),
    runeSlots:await Promise.all(entry.runeSlots.map(async rune=>({
      ...rune,art:entry.corrected ? undefined : await art.rune(entry.raw,rune.name,rune.socket),
    }))),
  })));
  const slots=build.itemSets.find(s=>s.id===build.active.itemSetId)?.slots??[];
  return {ok:true,items,imagesEnabled,focusGear,priorities,emptySlots:slots.filter(s=>!s.itemId&&isGearSlot(s.name)&&(!s.weaponSet||s.weaponSet===build.active.weaponSet)).map(s=>s.name)};
}
export type EquipmentResponse=Awaited<ReturnType<typeof equipment>>;

// Probe the actual executable beside this bridge. No character access or tunnel credentials needed.
async function probe(remote:boolean) {
  const client=new Client({name:"regexile-diagnostics",version:"1.0.0"});
  const transport=new StdioClientTransport({command:process.execPath,
    args:[join(__dirname,"mcp.cjs"),...(remote?["--remote",randomUUID()]:[])],stderr:"ignore"});
  try {
    await client.connect(transport,{timeout:6000});
    const {tools}=await client.listTools({},{timeout:6000});
    return {version:client.getServerVersion()?.version,names:tools.map(tool=>tool.name)};
  } finally { await client.close(); }
}
export async function catalog() {
  const [local,remote]=await Promise.all([probe(false),probe(true)]);
  return {ok:true,version:local.version===remote.version?local.version:"unknown",local:local.names,remote:remote.names};
}
