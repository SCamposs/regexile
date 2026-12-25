import { useId } from "react";
import { Tooltip } from "@base-ui/react/tooltip";
import type { EquipmentResponse } from "../../src/companion/inspection";
import { itemFacts } from "../../src/domain/items";
import { CopyButton } from "../../src/components/copy-button";
import { Disclosure } from "../../src/components/disclosure";
import { ItemArt, type Art } from "./item-art";
import type { FocusGear, GearPriority } from "../../src/companion/gear-focus";
import type { BuildMetrics } from "./protocol";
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

export type Gear = {slot:string; description:string; corrected?:boolean; item?:EquipmentResponse["items"][number];
  target?:FocusGear;priority?:GearPriority;absent?:boolean;art?:Art};
const statusLabels:Record<FocusGear["status"],string>={
  match:"Mesmo item",different:"Diferente",missing:"Falta equipar",guide:"Guia",unknown:"Incompleto",ambiguous:"Alternativas",
};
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
    const art=<ItemArt slot={slot} base={item?.details.base} art={item?.art}/>;
    if (!gear) return <div key={position} className="gear-tile" data-position={position} data-empty="">
      {art}<span>{label}</span><small>{emptySlots.includes(slot)?"Vazio":"Sem dados"}</small>
    </div>;
    const name=gear.absent?(emptySlots.includes(slot)?"Vazio":"Sem dados"):itemName(gear);
    const status=gear.target?.status;
    const priority=gear.priority?.priority;
    return <Tooltip.Root key={position}><Tooltip.Trigger type="button" className="gear-tile" data-position={position}
      data-rarity={item?.details.rarity?.toLowerCase()} aria-pressed={selected===slot}
      aria-label={[label,name,gear.corrected&&"Corrigido",priority&&"Prioridade "+priority,status&&statusLabels[status]].filter(Boolean).join(" · ")}
      onPointerEnter={event=>{if(event.pointerType==="mouse")onPreview(slot);}} onPointerLeave={()=>onPreview()}
      onFocus={event=>{if(event.currentTarget.matches(":focus-visible"))onPreview(slot);}} onBlur={()=>onPreview()}
      onClick={()=>{onSlot(slot);onPreview();}}>
      {art}<span>{label}</span><strong>{name}</strong>
      {priority&&<span className="gear-priority">{priority}</span>}
      {status&&<small className="gear-match" data-match={status}>{statusLabels[status]}</small>}
      {gear.corrected&&<small>Corrigido</small>}
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Positioner sideOffset={6} collisionPadding={12} className="gear-popover">
        <Tooltip.Popup role="tooltip" className="gear-hint">
          <strong>{name}</strong>
          {selected===slot?"Item fixado": "Clique ou use Enter para fixar · Esc volta ao atual"}
        </Tooltip.Popup>
      </Tooltip.Positioner>
    </Tooltip.Portal></Tooltip.Root>;
  }

  return <section className="equipment-map" aria-labelledby={title}>
    <div className="section-heading"><h2 id={title}>Equipamento atual</h2>
      {weaponSet!=null&&<small>Conjunto {weaponSet}</small>}
    </div>
    {gear.length ? <Tooltip.Provider delay={420}>
      <div className="gear-paperdoll">{positions.map(([position,names])=>
        tile(position,names.find(name=>lookup.has(name))??names[(weaponSet??1)-1]??names[0]))}</div>
      {!!extras.length&&<div className="gear-accessories">{extras.map(item=>tile(item.slot,item.slot))}</div>}
      {!!jewels.length&&<><h3>Joias na árvore</h3>
        <div className="gear-accessories jewels">{jewels.map(item=>tile(item.slot,item.slot))}</div></>}
    </Tooltip.Provider>:<p>A build importada está sem equipamento.</p>}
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
    // PoB also writes default ModRange entries (often 0.5) on fixed values.
    // Only a range next to an explicit inline roll describes this exact mod.
    const roll=mod.categories.find(key=>/^range:(?:0(?:\.\d+)?|1(?:\.0+)?)$/.test(key));
    if(roll&&mod.ranges.some(r=>r.startsWith("("))) {
      flags.push("Posição no intervalo "+Number(roll.slice(6)).toLocaleString("pt-BR",{style:"percent",maximumFractionDigits:2}));
    }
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

const attributeNames:Record<string,string>={Strength:"Força",Intelligence:"Inteligência",Dexterity:"Destreza"};
const focusStats:Record<string,string>={...attributeNames,"Fire Resistance":"Resistência a fogo","Cold Resistance":"Resistência a frio",
  "Lightning Resistance":"Resistência a raio","Chaos Resistance":"Resistência a caos","Maximum Life":"Vida",
  "Maximum Energy Shield":"Escudo de energia","Movement Speed":"Movimento","Item Rarity":"Raridade","Sockets":"Encaixes","Spirit":"Espírito"};

export function FocusInspector({target}:{target:FocusGear}) {
  const heading=useId();
  const range=typeof target.levels==="number" ? "A partir do nível "+target.levels :
    target.levels?.length===2?"Níveis "+target.levels.join("–"):undefined;
  return <article className="equipment-inspector" aria-labelledby={heading} data-rarity={target.rarity?.toLowerCase()}>
    <header>
      <ItemArt slot={target.slot} base={target.base} art={target.art}/>
      <div>
        <small>Referência · {statusLabels[target.status]}</small>
        <h3 id={heading}>{target.name||slotLabel(target.slot)}</h3>
        {target.base&&target.name!==target.base&&<p>{target.base}</p>}
      </div>
    </header>
    {range&&<p>{range}</p>}
    {!!target.requiredLevel&&<p>Nível {target.requiredLevel}</p>}
    {target.status==="match"&&<p>Os valores dos modificadores podem variar.</p>}
    {!!target.gaps?.length&&<section>
      <h4>Atributos diretos reconhecidos · atual → referência</h4>
      <dl>{target.gaps.map(g=><div key={g.stat}><dt>{focusStats[g.stat]??g.stat}</dt><dd>{g.current} → {g.target}</dd></div>)}</dl>
    </section>}
    {target.status==="unknown"&&!target.name&&!target.base&&target.details&&
      <p>Importe a referência novamente para atualizar os dados da peça.</p>}
    {target.details&&target.details!==target.name&&<section className="focus-details">{target.details}</section>}
  </article>;
}

export function ItemInspector({gear,caption,partial,level,metrics}:{gear:Gear;caption:string;partial?:boolean;level:number|null;metrics?:BuildMetrics|null}) {
  const {slot,item}=gear;
  const source=item?.raw??gear.description;
  const facts=itemFacts(source);
  const name=item ? itemName(gear) : facts.rarity ? facts.name : itemName(gear);
  const rarity=facts.rarity?.toLowerCase()??"";
  const info=[rarities[rarity],facts.itemLevel!==null&&"iLvl "+facts.itemLevel,
    facts.quality!==null&&"Qualidade "+facts.quality+"%",facts.corrupted&&"Corrompido"];
  const requirements=[{label:"Nível",need:facts.requiredLevel,have:level},
    ...Object.entries(facts.attributes).map(([key,need])=>({label:attributeNames[key],need,have:metrics?.[key.slice(0,3)]}))].filter(r=>r.need);
  const runes:{name:string;socket:string;art?:Art}[]=item?.runeSlots??facts.runes.flatMap((line,index)=>{
    const matched=/^Rune:\s*(.+)/i.exec(line);
    return matched&&!/^(none|empty)$/i.test(matched[1])?[{name:matched[1],socket:String(index)}]:[];
  });
  const extra=item?.details.properties.filter(p=>/^rune$/i.test(p.name)?
    !/^(none|empty)$/i.test(p.value)&&!runes.some(r=>r.name===p.value):
    /^(armour|evasion( rating)?|energy shield|block chance|critical hit chance|attacks per second|physical damage|elemental damage|selected variant.*|selected version|variant|base variant|talisman tier)$/i.test(p.name));
  const tiers=item?.details.ranges.filter(r=>r.tier&&(r.id||r.index))??[];
  const heading=useId();
  return <article className="equipment-inspector" aria-labelledby={heading} data-rarity={rarity}>
    <header>
      <ItemArt slot={slot} base={facts.base} art={item?.art??gear.art}/>
      <div><small>{caption} · {item?.socketName??slotLabel(slot)}</small>
        <h3 id={heading}>{name}</h3>
        {facts.base&&facts.base!==name&&<p>{facts.base}</p>}
      </div>
    </header>
    <div className="equipment-info">
      {info.filter(Boolean).map(value=><span key={String(value)}>{value}</span>)}
    </div>
    {partial&&<p className="equipment-caution">Cálculo parcial no PoB2</p>}
    {!!requirements.length&&<div className="equipment-info" aria-label="Requisitos">
      {requirements.map(({label,need,have})=>{
        const short=have!=null&&need!=null&&have<need;
        return <span key={label} className={short?"gear-shortfall":undefined}>{label} {need}
          {short&&" · faltam "+(need-have)}</span>;
      })}
    </div>}
    {!!extra?.length&&<dl>{extra.map(({name,value},i)=><div key={i}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
    {tiers.length>0&&<dl>{tiers.map((r,i)=><div key={i}><dt>Modificador #{r.id??r.index} · PoB2</dt><dd>Tier {r.tier}</dd></div>)}</dl>}
    {(facts.sockets||runes.length>0)&&<div className="gear-sockets">
      {facts.sockets&&<span>Encaixes · {facts.totals.Sockets??facts.sockets}</span>}
      {runes.map(r=><span className="gear-rune" key={r.socket}>
        <ItemArt slot="Jewel rune" art={r.art}/>{r.name}
      </span>)}
    </div>}
    {!facts.rarity ? <p>{source}</p> : [...modifiers(item,facts)].map(([category,lines])=>
      <section key={category}><h4>{category}</h4><ul>{lines.map((line,i)=><li key={i}>{line}</li>)}</ul></section>)}
    {item&&(item.details.omittedLines>0||item.details.truncated)&&<p>Há mais linhas no texto original.</p>}
    <Disclosure label="Texto original">
      <pre>{source}</pre>
      <CopyButton value={source} privateText label="Copiar item"/>
    </Disclosure>
  </article>;
}
