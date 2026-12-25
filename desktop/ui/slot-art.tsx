import categories from "../../src/domain/item-classes.json";

// Original slot glyphs, not item portraits. Resolve only the imported base class.
const glyphs = {
  Helmet: ["M6 24 9 13 19 6l5-3 5 3 10 7 3 11-5-2 2 15-10 6V27l8-5-10 1-3 9-3-9-10-1 8 5v16L9 37l2-15Z","M24 4v15M10 14l9 4m10 0 9-4M10 36l5-5m23 5-5-5"],
  "Body Armour": ["m18 5-9 3-6 10 8 3 5 10-2 8 10 6 10-6-2-8 5-10 8-3-6-10-9-3-6 7Z","M10 9l2 10 12 8 12-8 2-10M13 8l11 10L35 8M17 31l7 4 7-4m-15 6 8 4 8-4M24 18v17"],
  Gloves: ["m9 18 6-2 5 7-4-15 5-2 5 14-2-16 5-1 3 17 1-13 5 1v16l-4 9-14 3-8-9Z M17 37l19-4 2 8-19 4Z","m19 24 5 3 9-4-3 6-6 2ZM25 37l4 5"],
  Boots: ["m20 4 19 3-3 10-2 13 4 6v6H9l-3-5 13-9 4-12Z","m22 11 15 3m-16 6 10 4m-11 1 11 4m-17 4 7 5 15-2M9 38h12"],
  Amulet: ["M24 15 36 26 24 45 12 26Z M24 20l6 7-6 10-6-10Z","M5 5l6 10 9 4M43 5l-6 10-9 4M10 4l5 8 9 3 9-3 5-8M24 21v15"],
  Ring: ["M12 16a16 16 0 1 0 24 0l-4 6a10 10 0 1 1-16 0Z M10 12l7-7h14l7 7-14 11Z","M11 12h26M18 5l-1 7 7 11 7-11-1-7 M12 18l4 4m20-4-4 4"],
  Belt: ["m2 14 12 3v14L2 34ZM46 14l-12 3v14l12 3ZM14 15l10-5 10 5v18l-10 5-10-5Z","m18 18 6-3 6 3v12l-6 3-6-3ZM23 24h10M7 16v16m34-16v16"],
  Flask: ["M17 5h14v5l-3 2v7l9 8-2 12-6 5H19l-6-5-2-12 9-8v-7l-3-2Z","M20 12h8m-8 6h8M12 28l7-1 10 3 7-2M17 32l2 5 4 2"],
  Charm: ["M24 4l5 6-5 6-5-6ZM14 20l10-4 10 4v12l-10 6-10-6Z","M24 21l5 5-5 6-5-6ZM18 35l-3 6m9-3v7m6-10 3 6"],
  Jewel: ["M8 17 16 6h16l8 11-4 16-12 10-12-10Z","M8 17l9 1 7-12 7 12 9-1m-28 16 6-5 6 15 6-15 6 5M17 18l1 10h12l1-10Z"],
  Main: ["m10 29 4 1L36 5l7-1-1 8-24 22 1 4-3 1-8-8ZM5 41l8-8 3 3-8 8Z","M16 31l21-21M5 39l5 5"],
  Offhand: ["M24 4 6 11l3 17 6 10 9 7 9-7 6-10 3-17Z","M24 10l-12 5 2 11 10 13 10-13 2-11ZM24 10v29M14 24l10-7 10 7"],
  Wand: ["M5 42 27 16l5 5L8 45ZM25 15l1-8 6 4L44 4l-7 12 4 6-8 1Z","M13 36l16-17m2-4 9-8M11 34l5 5"],
  Bow: ["M5 6q18 1 24 13l-4 4q19 5 17 20l-4-1q-1-13-16-14l-3-3Q15 11 6 10Z","M5 6l37 37M7 40 41 6m-8 1 8-1-1 8M10 31l1 5 6 1"],
  Quiver: ["m9 15 23 9-13 20-11-4Z M9 15l2-5 24 9-3 5Z","m16 16 5-13m3 15 6-14m0 17 7-11M10 35l11 5m-7-4 6-15"],
  Staff: ["M5 42 28 17l4 4L8 45ZM24 12l5-8 10 1 5 7-4 10-8-1Z","m29 12 5-5 6 5-5 6ZM10 35l5 5"],
  Unknown: ["m24 7 17 17-17 17L7 24Z","M24 17v10m0 4v1"],
} as const;

const classes=new Map(Object.entries(categories).flatMap(([kind,names])=>names.map(base=>[base,kind] as const)));

export function SlotArt({slot,base}:{slot:string;base?:string|null}) {
  const kind=base && classes.get(base);
  const key=kind==="Bow" || kind==="Wand" || kind==="Quiver" || kind==="Staff" ? kind :
    slot.startsWith("Weapon 1") ? "Main" : slot.startsWith("Weapon 2") ? "Offhand" :
    slot.startsWith("Ring ") ? "Ring" : slot.startsWith("Jewel ") ? "Jewel" :
    slot.startsWith("Charm ") ? "Charm" : slot.startsWith("Flask ") ? "Flask" :
    Object.hasOwn(glyphs,slot) ? slot as keyof typeof glyphs : "Unknown";
  const [outline, detail]=glyphs[key];
  return <svg className="slot-art" width="42" height="42" viewBox="0 0 48 48" aria-hidden="true"
    stroke="currentColor" fill="none" strokeLinejoin="round" strokeLinecap="round">
    <path d={outline} strokeWidth="2" fill="currentColor" fillOpacity=".12" fillRule="evenodd"/>
    <path d={detail} strokeWidth="1.65" />
  </svg>;
}
