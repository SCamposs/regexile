import { useId } from "react";
import { Button } from "@base-ui/react/button";
import type { EquipmentResponse } from "../../src/companion/inspection";
import { itemFacts } from "../../src/domain/items";
import { CopyButton } from "../../src/components/copy-button";
import { Disclosure } from "../../src/components/disclosure";
import { SlotArt } from "./slot-art";
import "./equipment.css";
const slots = {
  "Weapon 1": "Arma principal", "Weapon 2": "Mão secundária",
  "Weapon 1 Swap": "Arma principal", "Weapon 2 Swap": "Mão secundária",
  "Weapon 1 Set 3": "Arma principal", "Weapon 2 Set 3": "Mão secundária",
  Helmet: "Elmo", "Body Armour": "Armadura", Gloves: "Luvas", Boots: "Botas",
  Amulet: "Amuleto", "Ring 1": "Anel 1", "Ring 2": "Anel 2", Belt: "Cinto",
} as Record<string, string>;

export function slotLabel(slot: string) {
  return slots[slot] ?? slot.replace(/^Flask (?=\d)/, "Frasco ")
    .replace(/^Charm (?=\d)/, "Amuleto de defesa ").replace(/^Jewel (?=\d)/, "Joia ");
}

export type Gear = {slot:string; description:string; corrected?:boolean; item?:EquipmentResponse["items"][number]};
const positions = [
  ["main", ["Weapon 1", "Weapon 1 Swap", "Weapon 1 Set 3"]], ["head", ["Helmet"]], ["secondary", ["Weapon 2", "Weapon 2 Swap", "Weapon 2 Set 3"]],
  ["gloves", ["Gloves"]], ["body", ["Body Armour"]], ["boots", ["Boots"]],
  ["ring1", ["Ring 1"]], ["belt", ["Belt"]], ["ring2", ["Ring 2"]], ["amulet", ["Amulet"]],
] as const;

const rarities:Record<string,string>={normal:"Normal",magic:"Mágico",rare:"Raro",unique:"Único",relic:"Relíquia"};
function itemName(gear:Gear) {
  return gear.item?.name || gear.item?.details.base || gear.description.split(" · ")[0] || "Item sem nome";
}

export function EquippedGear({ gear, emptySlots, weaponSet, onSlot, selected, onPreview }: {
  gear: Gear[]; emptySlots:string[]; weaponSet:number|null; onSlot(slot:string):void; selected?:string;
  onPreview(slot?:string):void;
}) {
  const title=useId();
  const lookup=new Map(gear.map(item=>[item.slot,item]));
  const positioned=new Set<string>(positions.flatMap(([,names])=>[...names]));
  const extras=gear.filter(item=>!positioned.has(item.slot)&&!item.item?.nodeId);
  const jewels=gear.filter(item=>item.item?.nodeId);
  function tile(position:string, slot:string) {
    const gear=lookup.get(slot);
    const item=gear?.item;
    const label=item?.socketName || (/^Charm /.test(slot)?slot:slotLabel(slot));
    const art=<SlotArt slot={slot} base={item?.details.base}/>;
    if (!gear) return <div key={position} className="gear-tile" data-position={position} data-empty="">
      {art}<span>{label}</span><small>{emptySlots.includes(slot)?"Vazio":"Sem dados"}</small>
    </div>;
    const name=itemName(gear);
    return <Button type="button" key={position} className="gear-tile" data-position={position}
      data-rarity={item?.details.rarity?.toLowerCase()} aria-pressed={selected===slot}
      aria-label={label+" · "+name+(gear.corrected?" · Corrigido":"")}
      onPointerEnter={event=>{if(event.pointerType==="mouse")onPreview(slot);}} onPointerLeave={()=>onPreview()}
      onFocus={event=>{if(event.currentTarget.matches(":focus-visible"))onPreview(slot);}} onBlur={()=>onPreview()}
      onClick={()=>{onSlot(slot);onPreview();}}>
      {art}<span>{label}</span><strong>{name}</strong>
      {gear.corrected&&<small>Corrigido</small>}
    </Button>;
  }

  return <section className="equipment-map" aria-labelledby={title}>
    <div className="section-heading"><h2 id={title}>Equipamento atual</h2>
      {weaponSet!=null&&<small>Conjunto {weaponSet}</small>}
    </div>
    {gear.length ? <>
      <div className="gear-paperdoll">{positions.map(([position,names])=>
        tile(position,names.find(name=>lookup.has(name))??names[(weaponSet??1)-1]??names[0]))}</div>
      {!!extras.length&&<div className="gear-accessories">{extras.map(item=>tile(item.slot,item.slot))}</div>}
      {!!jewels.length&&<><h3>Joias na árvore</h3>
        <div className="gear-accessories jewels">{jewels.map(item=>tile(item.slot,item.slot))}</div></>}
    </>:<p>A build importada está sem equipamento.</p>}
  </section>;
}

const categoryLabels:Record<string,string>={
  implicit:"Implícitos",rune:"Runas",enchant:"Encantamentos",fractured:"Fraturados",corrupted:"Corrupção",
  crafted:"Fabricados",desecrated:"Profanados","granted-skill":"Habilidades",prefix:"Prefixos",suffix:"Sufixos",
};
function modifiers(item:Gear["item"],facts:ReturnType<typeof itemFacts>) {
  const grouped=new Map<string,string[]>();
  function add(category:string,text:string) {
    const values=grouped.get(category)??[];
    values.push(text);
    grouped.set(category,values);
  }
  if(item) for(const mod of item.details.modifiers) {
    const category=Object.keys(categoryLabels).find(key=>mod.categories.includes(key));
    const flags=mod.categories.filter(key=>/^(variant:|disabled|version:)/i.test(key));
    add(category ? categoryLabels[category] : "Modificadores",mod.text+(flags.length?" · "+flags.join(" · "):""));
  }
  else {
    for (const line of [...facts.modifiers,...facts.unknown]) {
      const category=line.match(/ \((implicit|enchant|rune|fractured|desecrated|corrupted|crafted|prefix|suffix)\)$/i);
      const label=category ? categoryLabels[category[1].toLowerCase()] :
        /^Grants? Skills?:/i.test(line) ? "Habilidades" :
        facts.modifiers.includes(line) ? "Modificadores" : "Outras linhas";
      add(label,category ? line.slice(0,-category[0].length) : line);
    }
  }
  return grouped;
}

export function ItemInspector({gear,caption,partial}:{gear:Gear;caption:string;partial?:boolean}) {
  const {slot,item}=gear;
  const source=item?.raw??gear.description;
  const facts=itemFacts(source);
  const name=item ? itemName(gear) : facts.rarity ? facts.name : itemName(gear);
  const rarity=facts.rarity?.toLowerCase()??"";
  const info=[rarities[rarity],facts.itemLevel!==null&&"iLvl "+facts.itemLevel,
    facts.quality!==null&&"Qualidade "+facts.quality+"%",facts.corrupted&&"Corrompido"];
  const requirements=[facts.requiredLevel && "Nível "+facts.requiredLevel,
    ...Object.entries(facts.attributes).map(([key,value])=>value&&value+" "+key.slice(0,3))].filter(Boolean);
  const extra=item?.details.properties.filter(p=>/^(armour|evasion( rating)?|energy shield|block chance|critical hit chance|attacks per second|physical damage|elemental damage|selected variant.*|selected version|variant|base variant|rune)$/i.test(p.name));
  const runeNames=item?.runeSlots?.map(r=>r.name)??[];
  const heading=useId();
  return <article className="equipment-inspector" aria-labelledby={heading} data-rarity={rarity}>
    <header>
      <SlotArt slot={slot} base={facts.base}/>
      <div><small>{caption} · {item?.socketName??slotLabel(slot)}</small>
        <h3 id={heading}>{name}</h3>
        {facts.base&&facts.base!==name&&<p>{facts.base}</p>}
      </div>
    </header>
    <div className="equipment-info">
      {info.filter(Boolean).map(value=><span key={String(value)}>{value}</span>)}
    </div>
    {partial&&<p className="equipment-caution">Cálculo parcial no PoB2</p>}
    {!!requirements.length&&<p>Requer {requirements.join(" · ")}</p>}
    {!!extra?.length&&<dl>{extra.map(({name,value},i)=><div key={i}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
    {facts.sockets&&<p>Encaixes · {facts.totals.Sockets??facts.sockets}</p>}
    {runeNames.length>0&&<p>Runas · {runeNames.join(", ")}</p>}
    {!facts.rarity ? <p>{source}</p> : [...modifiers(item,facts)].map(([category,lines])=>
      <section key={category}><h4>{category}</h4><ul>{lines.map((line,i)=><li key={i}>{line}</li>)}</ul></section>)}
    {item&&(item.details.omittedLines>0||item.details.truncated)&&<p>Há mais linhas no texto original.</p>}
    <Disclosure label="Texto original">
      <pre>{source}</pre>
      <CopyButton value={source} privateText label="Copiar item"/>
    </Disclosure>
  </article>;
}
