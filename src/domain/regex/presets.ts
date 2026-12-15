import { TARGET_PATCH } from "@/src/config/game";
import { compose, type FilterCatalogue, type Preset } from "./index";

export const maxSaved = 20;
export const maxPresetBytes = 32 * 1024;

function object(value:unknown, fields:string[]): value is Record<string,unknown> {
  return !!value && typeof value==="object" && !Array.isArray(value) &&
    Object.keys(value).every(key=>fields.includes(key));
}

// Only IDs, enumerated choices and integer thresholds enter the compiler.
// Untrusted saved searches are never copied or executed.
function readDefinition(value:unknown, catalogue?: FilterCatalogue):Preset {
  if(!object(value,["entryIds","minimums","mode"]) ||
    !Array.isArray(value.entryIds) || value.entryIds.length>20 ||
    !value.entryIds.every(id=>typeof id==="string") ||
    new Set(value.entryIds).size!==value.entryIds.length ||
    (value.mode!==undefined && value.mode!=="and" && value.mode!=="or") ||
    (value.minimums!==undefined && (!value.minimums || typeof value.minimums!=="object" || Array.isArray(value.minimums)))) {
    throw new Error("Use an exported Regexile preset with distinct catalogue filters.");
  }
  const preset:Preset={entryIds:value.entryIds,mode:value.mode??"and",minimums:value.minimums as Preset["minimums"]};
  compose(preset, undefined, catalogue);
  return preset;
}

export function readSaved(raw:string, catalogue?: FilterCatalogue) {
  const saved:Preset[]=[];
  let invalid=false;
  if (raw) {
    try {
      if (raw.length>maxPresetBytes*2) throw new Error();
      const records:unknown=JSON.parse(raw);
      if(!Array.isArray(records) || records.length>maxSaved) throw new Error();
      for(const value of records) {
        try { saved.push(readDefinition(value, catalogue)); }
        catch { invalid=true; }
      }
    } catch { invalid=true; }
  }
  return {saved,invalid};
}

export function presetKey(preset:Preset) {
  return JSON.stringify([preset.mode??"and",[...preset.entryIds].sort(),Object.entries(preset.minimums??{}).sort()]);
}

export function updateSaved(raw:string, preset:Preset, remove=false, catalogue?: FilterCatalogue) {
  const {saved,invalid}=readSaved(raw, catalogue);
  if (invalid) throw new Error("Some saved presets cannot be read. Export your current preset instead.");
  const valid=readDefinition(preset, catalogue);
  const key=presetKey(valid);
  const remaining=saved.filter(p=>presetKey(p)!==key);
  if (remove) return JSON.stringify(remaining);
  if (remaining.length>=maxSaved) throw new Error("All 20 slots are in use. Load a saved preset and remove it to free a slot.");
  return JSON.stringify([valid,...remaining]);
}

export function exportPreset(preset:Preset, catalogue?: FilterCatalogue) {
  const definition=readDefinition(preset, catalogue);
  return JSON.stringify({version:1,targetPatch:catalogue?.patch ?? TARGET_PATCH,preset:definition,searches:compose(definition, undefined, catalogue).searches},null,2);
}

export function importPreset(text:string, catalogue?: FilterCatalogue) {
  if (text.length>maxPresetBytes || new TextEncoder().encode(text).length>maxPresetBytes)
    throw new Error("Preset exceeds 32 KiB.");
  let file:unknown;
  try { file=JSON.parse(text); }
  catch { throw new Error("Invalid JSON. Select an exported Regexile preset."); }
  if (!object(file,["version","targetPatch","preset","searches"]) || file.version!==1 ||
    typeof file.targetPatch!=="string" || !/^\d+(?:\.\d+){1,3}$/.test(file.targetPatch) ||
    !Array.isArray(file.searches) || !file.searches.length || !file.searches.every(value=>typeof value==="string"))
    throw new Error("Unsupported file. Select a version 1 Regexile preset.");
  const preset=readDefinition(file.preset, catalogue);
  const current=compose(preset, undefined, catalogue).searches;
  const changed=file.targetPatch!==(catalogue?.patch ?? TARGET_PATCH) || JSON.stringify(file.searches)!==JSON.stringify(current);
  return {preset,changed,patch:file.targetPatch,current};
}
