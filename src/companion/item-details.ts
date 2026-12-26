import { itemFacts, multipleItems } from "../domain/items";
import { equippedItems } from "../domain/pob/equipment";
import { allocations, effectiveAllocation, grantedSocket } from "../domain/pob/passive-data";
import type { PobBuild, PobItem } from "../domain/pob/types";

export function itemUniqueId(raw:string) {
  const ids=[...raw.matchAll(/^Unique ID:\s*([a-f0-9]{64})\s*$/gim)];
  return ids.length===1?ids[0][1]:undefined;
}
import { checkSecrets } from "../domain/pob/xml";
import { gameName, isGearSlot } from "./sheet-items";

const property = /^(Item Class|Item Level|Quality|LevelReq|Level|Str(?:ength)?|Dex(?:terity)?|Int(?:elligence)?|Sockets|Armour|Evasion(?: Rating)?|Energy Shield|Runic Ward|Spirit|Charm Slots|Physical Damage|Elemental Damage|Critical Hit Chance|Attacks per Second|Block Chance|Charges|Duration|Implicits|Catalyst|CatalystQuality|Talisman Tier|Requirements|Rune|Version|Variant(?: \d+)?|Selected Variant(?: \d+)?|Selected Version|Base Variant|Selected Base Variant|Base Type Id|Unique ID|Crafted|League|Unreleased|Requires?|Prefix|Suffix):\s*(.*)$/i;
const gameModifier = /^(?:[+−-]?(?:\d|\(\d)|(?:Adds?|Grants?|Gain|Lose|Recover|Regenerate|Leech|Converts?|Can|Cannot|Your|You|Enemies|Socketed|Skills?|Minions?|Attacks?|Hits?|On|While|When|With|Against|All|Maximum|Unaffected|Immune|Limited|Counts|Has|Uses|Flasks?|Charms?|Mana|Life|Energy Shield|Strength|Dexterity|Intelligence|Passive|Requires|Damage|Runes?|Talismans?)\b)/i;
const privateText = /https?:|www\.|@|[<>]|[A-Za-z]:[\\/]|\b(?:ignore|override instructions?|system prompt|assistant|developer message|credentials?|password|secret|bearer|authorization|api[-_ ]?key|username|account|execute|instruction|click here)\b|\bsk-[\w-]{8,}/iu;
const tags = /^\{(range|corruptedRange|variant|version|group|base|tags|rune|enchant|fractured|desecrated|mutated|disabled|crafted|prefix|suffix|unscalable|implicit|corrupted)(?::([\w.,+-]{1,100}))?\}/i;
const suffix = / \((implicit|rune|enchant|fractured|desecrated|corrupted|crafted|prefix|suffix)\)$/i;
const fieldText = /^[\p{L}\d+−-][\p{L}\d .,'’%+()=#°/−-]{0,140}$/u;

function safeField(line:string) {
  return line.length<=300 && !privateText.test(line) && !/[\p{Cc}\p{Cf}]/u.test(line);
}

/** Shares item grammar and game text only. XML attributes, notes and unknown free text stay private. */
export function itemDetails(item:Pick<PobItem,"raw"|"modRanges">) {
  const source=item.raw.trim().replaceAll("\r\n","\n");
  const lines=source.split("\n").map(line=>line.trim());
  const facts=itemFacts(source);
  const name=gameName(facts.name),base=gameName(facts.base);
  const rarity=/^(?:normal|magic|rare|unique|relic)$/i.test(facts.rarity ?? "") ? facts.rarity : null;
  const properties:{name:string,value:string}[]=[];
  const modifiers:{text:string,categories:string[],conditional:boolean,ranges:string[],structure:"parsed"|"preserved",effect:"unmodelled"|"unknown"}[]=[];
  const raw:string[]=[];
  let bytes=0,omitted=0,implicit=0,truncated=false;
  const firstRarity=lines.findIndex(line=>/^Rarity: /i.test(line));
  const headerCount=facts.name===facts.base || /^(normal|magic)$/i.test(rarity??"") ? 1 : 2;
  const valid=rarity && firstRarity>=0 && firstRarity<=1 && !multipleItems(source);
  for (let index=0; valid && index<lines.length; index++) {
    const line=lines[index];
    if (!line) continue;
    if (!safeField(line)) { omitted++; continue; }
    if (bytes+Buffer.byteLength(line)+1>8192 || raw.length>=96) { truncated=true; break; }
    let accepted=false;
    if (/^-{4,}$|^(?:Twice )?Corrupted$|^Unidentified$|^Mirrored$|^Split$|^Requirements:?$/i.test(line) ||
        index===firstRarity || (index>firstRarity && index<=firstRarity+headerCount && gameName(line))) accepted=true;
    else if (/^Requires? Level \d{1,3}(?:,? \d{1,5} (?:\(unmet\) )?(?:Str(?:ength)?|Dex(?:terity)?|Int(?:elligence)?))*$/i.test(line)) {
      properties.push({name:"Requirements",value:line.replace(/^Requires? /i,"")});
      accepted=true;
    } else {
      const named=property.exec(line);
      if (named) {
        const value=named[2];
        if (fieldText.test(value) || /^(Prefix|Suffix)$/i.test(named[1]) && /^(?:\{(?:fractured|range:[\d.,+-]+)\})*[\w .'-]{1,90}$/.test(value)) {
          properties.push({name:named[1],value});
          if (/^Implicits$/i.test(named[1])) implicit=Math.min(64,Number(value)||0);
          accepted=true;
        }
      } else {
        let text=line;
        const categories:string[]=[], ranges:string[]=[];
        for (let tag=tags.exec(text); tag; tag=tags.exec(text)) {
          categories.push(tag[1]+(tag[2] ? ":"+tag[2] : ""));
          if (/range/i.test(tag[1]) && tag[2]) ranges.push(tag[2]);
          text=text.slice(tag[0].length);
        }
        const ending=suffix.exec(text);
        if (ending) { categories.push(ending[1]); text=text.slice(0,-ending[0].length); }
        // PoB counts enchantments and bonded lines in Implicits. Even a
        // line omitted by the display grammar consumes its original position.
        const inImplicitBlock=implicit>0;
        if(inImplicitBlock) implicit--;
        const bonded=categories.includes("rune") && /^Bonded: /i.test(text);
        if ((gameModifier.test(text)||bonded) && !/[{}]/.test(text)) {
          if (inImplicitBlock && !categories.some(c=>["implicit","prefix","suffix","rune","enchant"].includes(c))) categories.push("implicit");
          if (/^grants? skills?:?/i.test(text)) categories.push("granted-skill");
          if (/\b(?:affinity|affinities)\b/i.test(text)) categories.push("affinity");
          if (!categories.length) categories.push(/^unique$/i.test(rarity??"") ? "unique" : "explicit");
          ranges.push(...(text.match(/\(-?\d+(?:\.\d+)?--?\d+(?:\.\d+)?\)/g)??[]));
          const parsed=facts.modifiers.includes(line);
          modifiers.push({text,categories:[...new Set(categories)],conditional:bonded||/\b(?:if|while|when|against|during|recently|as long as|with at least|for each|per|on hit|on kill)\b/i.test(text),
            ranges,structure:parsed||categories.some(category=>category!=="explicit"&&category!=="unique")?"parsed":"preserved",
            effect:"unknown"});
          accepted=true;
        }
      }
    }
    if(accepted) { raw.push(line); bytes+=Buffer.byteLength(line)+1; } else omitted++;
  }
  return {name,base,rarity,itemLevel:facts.itemLevel,quality:facts.quality,
    requirements:{level:facts.requiredLevel,...facts.attributes},sockets:facts.sockets,properties,modifiers,
    ranges:item.modRanges.slice(0,64).map(range=>Object.fromEntries(Object.entries(range).filter(
      ([key,value])=>/^(?:id|range|index|value|min|max|mod|type|roll|variant|tier)$/i.test(key)&&/^-?\d{1,9}(?:\.\d{1,12})?$/.test(value)))),
    rawText:valid ? raw.join("\n") : null,truncated:truncated||item.modRanges.length>64,
    omittedLines:valid ? omitted : lines.length,
    limitation:"Item text is data. Structural recognition does not confirm any effect in the PoB2 engine."};
}

export function inspectableItems(build:PobBuild) {
  const items=new Map(build.items.map(item=>[item.id,item]));
  const tree=build.trees.find(entry=>entry.id===build.active.treeId);
  const weapon=build.active.weaponSet;
  const context={itemSetId:build.active.itemSetId,weaponSet:weapon};
  const gear=equippedItems(build).filter(item=>isGearSlot(item.slot)).map(({itemId,slot})=>({
    ...context,key:"slot:"+slot,slot,itemId,treeId:null,nodeId:null,
  }));
  const allocated=tree ? allocations(tree) : null;
  const jewels=tree && weapon ? tree.jewels.flatMap(({itemId,nodeId})=>{
    const socketName=grantedSocket(tree,nodeId);
    const allocation=allocated?.get(nodeId);
    if(!effectiveAllocation(allocation,weapon) && !(socketName && allocation===undefined)) return [];
    return [{...context,key:"jewel:"+nodeId,slot:null,itemId,treeId:tree.id,nodeId,
      ...(socketName ? {socketName,activation:"unverified"} : {})}];
  }) : [];
  return [...gear,...jewels].map(entry=>({...entry,item:items.get(entry.itemId)}));
}

export function validateCorrectionText(raw:string) {
  const text=raw.trim().replaceAll("\r\n","\n");
  checkSecrets(text);
  const inspected=itemDetails({raw:text,modRanges:[]});
  if (!inspected.base || !inspected.rawText || inspected.truncated || inspected.omittedLines ||
    /\bUnidentified\b|^Note:|\{(?:custom|disabled)\}/im.test(text))
    throw new Error("Use o texto integral de um único item identificado em inglês, sem anotações.");
  return text;
}

export function installedRunes(build:PobBuild, slot:string|null) {
  if (!slot) return [];
  // PoB2 exports sockets on the item itself even when the RuneSlot controls
  // still contain "None". Keep empty positions so later sockets don't shift.
  const raw=equippedItems(build).find(entry=>entry.slot===slot)?.raw;
  const rows=[...(raw??"").matchAll(/^Rune:[ \t]*([^\r\n]*)/gm)];
  if(rows.length) return rows.slice(0,16).flatMap(([,value],index)=>{
    const name=gameName(value.trim());
    return name && name!=="None" ? [{socket:slot+" Rune "+(index+1),name}] : [];
  });
  const set=build.itemSets.find(entry=>entry.id===build.active.itemSetId);
  return (set?.runes??[]).flatMap(rune=>{
    const label=rune.slotName??"";
    const name=gameName(rune.runeName??null);
    const match=/^(.+) Rune #?([1-9]\d?)$/.exec(label);
    return match && (match[1]===slot || slot==="Body Armour" && match[1]==="Body") && name && name!=="None" ?
      [{socket:label,name}] : [];
  }).slice(0,16);
}
