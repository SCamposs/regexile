// Reproducible projection of 1.0.0 GGG identifiers and PoB2 v0.25.0 gem roles.
// Run explicitly from the repository root with the two pinned source checkouts.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [ggg = ".local/ggg", pob = ".local/pob/poe2"] = process.argv.slice(2);
function checked(path, sha256) {
  const raw = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
  if (createHash("sha256").update(raw).digest("hex") !== sha256) throw new Error(`Review new source before upgrading ${path}`);
  return raw;
}

const { classes, nodes } = JSON.parse(checked(join(ggg, "data.json"), "765bcfa6f95d7361d8f0dbd820a38b32fe0a02ecf616bfbac75eba4b8e0f5966"));
const gems = checked(join(pob, "src/Data/Gems.lua"), "28649ca509d1356fc44be7c020611c09bd189e385e6908955ae92d8855cf5ff6");
const slots = checked(join(pob, "src/Data/InventorySlots.lua"), "0eb01cba23b9e0d97bf25a08bf319e56b66ccf0f535d0f6f4cd4ed0f30dbf251");

// Inspect known literal fields only. Never load or evaluate the Lua source.
const roles = new Map();
for (const block of gems.split(/^\t\["/m).slice(1)) {
  const id = block.match(/\bgameId = "([^"]+)"/)[1];
  const role = /\bmeta = true/.test(block) ? "meta" : /\bsupport = true/.test(block) ? "support" : "active";
  roles.set(id, roles.has(id) && roles.get(id) !== role ? "ambiguous" : role);
}
const data = {
  passive: Object.fromEntries(Object.entries(nodes).filter(([, n]) => n.id).map(([key, n]) => [key, n.id])),
  classes: Object.fromEntries(Object.entries(classes).map(([key, value]) => [key, value.name])),
  ascendancies: Object.fromEntries(Object.values(classes).flatMap(c => c.ascendancies.filter(a => a.name).map(a => [a.id, { name: a.name, className: c.name }]))),
  gems: Object.fromEntries([...roles].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)),
  slots: Object.fromEntries([...slots.matchAll(/\["([^"]+)"\] = \{ id = "([^"]+)", slot_x = (\d+) \}/g)].map(([, key, id, x]) => [key, { inventory_id: id, slot_x: Number(x) }])),
};
if (Object.keys(data.passive).length !== 5422 || roles.size < 900 || Object.keys(data.slots).length !== 21) {
  throw new Error("Unexpected coverage. Check upstream data format.");
}
writeFileSync(new URL("../../src/domain/pob/planner-ids.json", import.meta.url), JSON.stringify(data, null, 2) + "\n");
