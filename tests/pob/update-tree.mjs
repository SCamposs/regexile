// Generate only from the pinned public GGG export. Avoid shipping the full raw dataset.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? ".local/ggg";
function checked(path, expected) {
  const bytes = readFileSync(join(dir, path));
  const source = path.endsWith(".json") ? bytes.toString("utf8").replaceAll("\r\n", "\n") : bytes;
  const normalized = path === "assets/skills.json" ? source.trim() : source;
  if (createHash("sha256").update(normalized).digest("hex") !== expected) throw new Error("Unexpected GGG source " + path);
  return path.endsWith(".json") ? JSON.parse(source) : bytes;
}

const data = checked("data.json", "765bcfa6f95d7361d8f0dbd820a38b32fe0a02ecf616bfbac75eba4b8e0f5966");
const atlas = checked("assets/skills.json", "2b574f280e3dbf6090392ea3e615e96524fd4f32e0893cd7354a58ab5b97e2ac");
const webp = checked("assets/skills.webp", "776d36e936e8b4fc2583b6a35376d24aeed3abc2dcc8b2c0dd7321b1d00d0e06");
const ranks = ["normal", "notable", "keystone"];
function iconFor(n) {
  const rank = n.isKeystone ? "keystone" : n.isNotable ? "notable" : "normal";
  for (const prefix of [rank, ...ranks]) {
    const entry = atlas.frames[prefix + "Active:" + n.icon];
    if (!entry) continue;
    const { x, y, w, h } = entry.frame;
    return [x, y, w, h];
  }
  return undefined;
}

function kind(n) {
  if (n.classStartIndex) return "Class start";
  if (n.isAscendancyStart) return "Ascendancy";
  if (n.isKeystone) return "Keystone";
  if (n.isNotable) return "Notable";
  if (n.isJewelSocket) return "Jewel socket";
  if (n.isMastery) return "Mastery";
  return "Passive";
}

const nodes = Object.values(data.nodes).filter(n => n.id && Number.isFinite(n.x) && Number.isFinite(n.y));
const projected = nodes.map(n => ({
  id: n.skill,
  name: n.name || n.id,
  key: n.id,
  x: n.x, y: n.y,
  type: kind(n),
  icon: iconFor(n),
  stats: n.stats.flatMap(s => s.replace(/\[(?:[^\]|]+\|)?([^\]]+)\]/g, "$1").split("\n")),
  out: n.hideConnection ? [] : n.out.filter(id => {
    const target = data.nodes[id];
    return target?.id && !target.hideConnection && n.ascendancyId === target.ascendancyId;
  }).map(Number),
}));
const file = { version: "1.0.0", width: atlas.meta.size.w, height: atlas.meta.size.h, nodes: projected };
if (projected.length !== 5422 || !projected.find(n => n.id === 30)?.icon) throw new Error("Unexpected tree coverage");
const target = new URL("../../public/game-assets/", import.meta.url);
writeFileSync(new URL("poe2-tree-1-0.json", target), JSON.stringify(file) + "\n");
writeFileSync(new URL("poe2-passives-1-0.webp", target), webp);
console.log(`${projected.length} nodes, ${projected.filter(n => n.icon).length} mapped icons, ${projected.reduce((n, node) => n + node.out.length, 0)} edges`);
