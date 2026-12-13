import { z } from "zod";
import ids from "../domain/pob/planner-ids.json";

const specs = {
  level: ["Level", "Nível"],
  strength: ["Strength", "Força"],
  dexterity: ["Dexterity", "Destreza"],
  intelligence: ["Intelligence", "Inteligência"],
  life: ["Life", "Vida"],
  maximumLife: ["Maximum Life", "Vida Máxima"],
  mana: ["Mana"],
  maximumMana: ["Maximum Mana", "Mana Máxima"],
  energyShield: ["Energy Shield", "Escudo de Energia"],
  maximumEnergyShield: ["Maximum Energy Shield", "Escudo de Energia Máximo"],
  spirit: ["Spirit", "Espírito"],
  armour: ["Armour", "Armadura"],
  evasion: ["Evasion", "Evasão"],
  evasionRating: ["Evasion Rating", "Índice de Evasão"],
  blockChance: ["Block", "Block Chance", "Chance de Bloqueio"],
  fireResistance: ["Fire Resistance", "Resistência a Fogo"],
  coldResistance: ["Cold Resistance", "Resistência a Gelo", "Resistência a Frio"],
  lightningResistance: ["Lightning Resistance", "Resistência a Raio"],
  chaosResistance: ["Chaos Resistance", "Resistência a Caos"],
  maximumFireResistance: ["Maximum Fire Resistance"],
  maximumColdResistance: ["Maximum Cold Resistance"],
  maximumLightningResistance: ["Maximum Lightning Resistance"],
  maximumChaosResistance: ["Maximum Chaos Resistance"],
  uncappedFireResistance: ["Uncapped Fire Resistance"],
  uncappedColdResistance: ["Uncapped Cold Resistance"],
  uncappedLightningResistance: ["Uncapped Lightning Resistance"],
  uncappedChaosResistance: ["Uncapped Chaos Resistance"],
  armourPercent: [],
  evasionPercent: [],
  class: [],
  ascendancy: [],
} as const;

export type Field = keyof typeof specs;
const displayLabels: Partial<Record<Field,string>> = {
  armourPercent:"Armadura (%)", evasionPercent:"Evasão (%)", class:"Classe", ascendancy:"Ascendência",
};
export const fieldLabels = Object.fromEntries(Object.entries(specs).map(([field,names])=>
  [field, names.at(-1) ?? displayLabels[field as Field] ?? field])) as Record<Field,string>;
export const panelFields = Object.keys(specs) as Field[];
export const fieldSchema = z.enum(panelFields as [Field, ...Field[]]);
export const valueSchema = z.strictObject({
  value:z.union([z.number().finite().min(-1_000_000_000).max(1_000_000_000),z.string().min(1).max(80)]),
  unit:z.enum(["percent","points"]).optional(),
});
export type PanelValue = z.infer<typeof valueSchema>;

const levels = new Set<string>(Object.values(ids.classes));
const ascendancies = new Set<string>(Object.values(ids.ascendancies).map(p => p.name));
const canonical = (s:string) => s.normalize("NFKC").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
const knownNames = new Map([...levels,...ascendancies].map(name => [canonical(name),name]));
const knownLabels = panelFields.flatMap(key => specs[key].map(label => [canonical(label),key] as const))
  .sort(([a],[b]) => b.length-a.length);

const resistances: Record<string,Field> = {
  fire:"fireResistance", fogo:"fireResistance", cold:"coldResistance", gelo:"coldResistance", frio:"coldResistance",
  lightning:"lightningResistance", raio:"lightningResistance", chaos:"chaosResistance", caos:"chaosResistance",
};
const maximumResource: Partial<Record<Field, Field>> = {
  life:"maximumLife",mana:"maximumMana",energyShield:"maximumEnergyShield",
};
const headings = new Set(["character","character sheet","character panel","personagem","ficha do personagem"]);

export const panelLinesSchema = z.array(z.string().max(512)).max(256);
export const profileNameSchema = z.string().trim().min(1).max(48)
  .regex(/^[\p{L}\p{N}_][\p{L}\p{N}_ -]*$/u);
export const identityKey = (name:string) => name.normalize("NFKC").toLowerCase();

function scalar(text:string, allowPercent:boolean) {
  const parsed = /^([+-]?)(\d{1,9}|\d{1,3}(?:[., ]\d{3}){1,2})(?:[.,](\d{1,2}))?\s*(%)?$/.exec(text);
  if(!parsed || (!allowPercent && parsed[4]) || (parsed[2].includes(".") && parsed[2].includes(","))
      || (parsed[3] && !parsed[4])) return null;
  const value = Number(parsed[1]+parsed[2].replace(/[., ]/g,"")+(parsed[3]?"."+parsed[3]:""));
  if(!Number.isFinite(value)) return null;
  return { value, unit:parsed[4]?"percent" as const:"points" as const };
}

function observation(key:Field, raw:string): [Field,PanelValue][] {
  const value = raw.trim();
  const pair = /^(.+?)\s*\/\s*(.+)$/.exec(value);
  if(pair && maximumResource[key]) {
    const current = scalar(pair[1],false), cap = scalar(pair[2],false);
    return current && cap && current.value >= 0 && cap.value >= current.value
      ? [[key,current],[maximumResource[key],cap]] : [];
  }
  if(key.endsWith("Resistance")) {
    const match = /^(.*?%)(?:\s*\(\s*(.*?%)\s*\))?$/.exec(value);
    const parsed = match && scalar(match[1],true);
    if(!parsed || parsed.value < -1000 || parsed.value > 10000) return [];
    const values: [Field, PanelValue][] = [[key,parsed]];
    // The unlabeled parenthetical value in the overview has no guaranteed
    // meaning across panels. Capture the explicitly labeled Uncapped row only.
    return values;
  }
  const parsed = scalar(value,["armour","evasion","blockChance"].includes(key));
  if(!parsed || parsed.value < 0 || (key==="level" && (parsed.value < 1 || parsed.value > 100))
      || (key==="blockChance" && (parsed.unit!=="percent" || parsed.value>100))) return [];
  if(parsed.unit==="percent" && parsed.value>100) return [];
  if(parsed.unit==="percent" && key==="armour") return [["armourPercent",parsed]];
  if(parsed.unit==="percent" && key==="evasion") return [["evasionPercent",parsed]];
  return [[key,parsed]];
}

export interface PanelRead {
  recognized: boolean;
  name: string | null;
  identityAmbiguous: boolean;
  fields: Partial<Record<Field,PanelValue>>;
  conflicts: Field[];
}

export function parsePanel(lines: string[]): PanelRead {
  const groups = new Map<Field,PanelValue>();
  const conflicts = new Set<Field>();
  const names = new Map<string,string>();
  let hasTitle = false, hasLevelClass = false, inResistances = false;
  const put = (key:Field, value:PanelValue) => {
    const old = groups.get(key);
    if(old && (old.value!==value.value || old.unit!==value.unit)) conflicts.add(key);
    else groups.set(key,value);
  };
  const cleaned = lines.map(line=>line.normalize("NFKC").replace(/[−–]/g,"-").trim());
  for(let i=0;i<cleaned.length;i++){
    const line = cleaned[i];
    const key = canonical(line);
    if(!key) continue;
    if(headings.has(key)) { hasTitle=true; inResistances=false; continue; }
    if(/^(?:resistances|resistencias)$/.test(key)) { inResistances=true; continue; }
    const name = /^(?:character name|nome do personagem)\s*:\s*(.*)$/u.exec(key);
    if(name) {
      const value=profileNameSchema.safeParse(line.slice(line.indexOf(":")+1));
      if(value.success) names.set(identityKey(value.data),value.data);
      continue;
    }
    const levelClass = /^(?:level|nivel)\s+(\d{1,3})\s+(.+)$/u.exec(key);
    if(levelClass){
      const name = knownNames.get(levelClass[2]);
      const level = observation("level",levelClass[1]);
      if(name && level.length){
        hasLevelClass=true;
        put(level[0][0],level[0][1]);
        put(levels.has(name)?"class":"ascendancy",{value:name});
        inResistances=false;
        continue;
      }
    }
    const labeledClass = /^(class|classe|ascendancy|ascendencia)\s*:\s*(.+)$/u.exec(key);
    if(labeledClass) {
      const className=knownNames.get(labeledClass[2]);
      if(className) put(levels.has(className)?"class":"ascendancy",{value:className});
      continue;
    }
    const label = knownLabels.find(([word])=>key===word || key.startsWith(word+" ") || key.startsWith(word+":"));
    const shortRes = inResistances ? /^([\p{L}]+)(?:\s+|:\s*)(.*)$/u.exec(key) : null;
    const shortKey = shortRes && Object.hasOwn(resistances,shortRes[1]) ? resistances[shortRes[1]] : null;
    if(!label && !shortKey) { inResistances=false; continue; }
    const field = label?.[1] ?? shortKey!;
    let raw = label ? key.slice(label[0].length).trim().replace(/^:\s*/, "") : shortRes![2];
    if(!raw && i+1<cleaned.length && /^[+-]?\d[\d .,/%()+-]*$/u.test(cleaned[i+1])) raw=cleaned[++i];
    for(const [observedField,value] of observation(field,raw)) put(observedField,value);
    if(!field.endsWith("Resistance")) inResistances=false;
  }
  for(const conflict of conflicts) groups.delete(conflict);
  const recognized = hasTitle ? groups.size>=1 : hasLevelClass && groups.size>=3;
  return {
    recognized,
    name:names.size===1 ? [...names.values()][0] : null,
    identityAmbiguous:names.size>1,
    fields:recognized ? Object.fromEntries(groups) : {},
    conflicts:[...conflicts],
  };
}
