import { useId, useState } from "react";
import { Button } from "@base-ui/react/button";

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

type Gear = { slot: string; description: string; corrected?: boolean };
const positions = [
  ["main", ["Weapon 1", "Weapon 1 Swap", "Weapon 1 Set 3"]], ["head", ["Helmet"]], ["secondary", ["Weapon 2", "Weapon 2 Swap", "Weapon 2 Set 3"]],
  ["gloves", ["Gloves"]], ["body", ["Body Armour"]], ["boots", ["Boots"]],
  ["ring1", ["Ring 1"]], ["belt", ["Belt"]], ["ring2", ["Ring 2"]], ["amulet", ["Amulet"]],
] as const;

export function EquippedGear({ gear, weaponSet, onSlot, selected }: {
  gear: Gear[]; weaponSet: number | null; onSlot(slot: string): void; selected?: string;
}) {
  const title = useId();
  const [viewed, setViewed] = useState<string>();
  const lookup = new Map(gear.map(item => [item.slot, item]));
  const positioned = new Set<string>(positions.flatMap(([, names]) => [...names]));
  const details = viewed ? lookup.get(viewed) : undefined;
  function tile(position: string, fallback: string, item?: Gear) {
    const label = slotLabel(item?.slot ?? fallback);
    const name = item?.description.split(" · ")[0];
    return item ? <Button key={position} className="gear-tile" data-position={position}
      aria-label={`${label} · ${name}`} aria-pressed={selected === item.slot}
      onClick={() => { setViewed(item.slot); onSlot(item.slot); }}>
      <span>{label}</span><strong>{name}</strong>
      {item.corrected && <small>Corrigido</small>}
    </Button> : <div key={position} className="gear-tile" data-position={position} data-empty="">
      <span>{label}</span><small>Sem dados</small>
    </div>;
  }

  return <section className="build-card gear-loadout" aria-labelledby={title}>
    <div className="section-heading"><h2 id={title}>Equipamento atual</h2>
      {weaponSet != null && <small>Conjunto {weaponSet}</small>}
    </div>
    {gear.length ? <>
      <div className="gear-paperdoll">{positions.map(([position, names]) =>
        tile(position, names[0], names.map(name => lookup.get(name)).find(Boolean)))}</div>
      {gear.some(item => !positioned.has(item.slot)) && <div className="gear-accessories">
        {gear.filter(item => !positioned.has(item.slot)).map(item => tile(item.slot, item.slot, item))}
      </div>}
      {details && <p className="gear-details" aria-live="polite">{details.description}</p>}
    </> : <p>A build importada está sem equipamento.</p>}
  </section>;
}
