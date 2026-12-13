import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const raw=readFileSync(process.argv[2]??".local/farms/base_items.min.json");
if(createHash("sha256").update(raw).digest("hex")!=="cf6aed517c5380a1db83e53ca60b4f90dccfcfbffa70f2017b65788e7ce6617c")
  throw new Error("Review changed RePoE 1.0.0.2.4 data first.");
const groups={};
for(const item of Object.values(JSON.parse(raw))){
  if(item.release_state!=="released"||!item.name||!item.inherits_from?.match(/^Metadata\/Items\/(Armours|Weapons|Wands|Staves|Sceptres|Rings|Belts|Amulets|Quivers|Flasks|Charms|Foci)/)) continue;
  (groups[item.item_class]??=new Set()).add(item.name);
}
const entries=Object.entries(groups).map(([key,names])=>[key,[...names].sort()]);
writeFileSync("src/domain/item-classes.json",JSON.stringify(Object.fromEntries(entries),null,2)+"\n");
console.log(Object.keys(groups));
