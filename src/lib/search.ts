import type { RegexEntry, RegexSection } from "@/src/content/regex";
import type { FarmGuide } from "@/src/content/farms";

const normalize = (value: string) => value.toLocaleLowerCase("en").normalize("NFD").replace(/\p{M}/gu,"").trim();
const aliases:Record<string,string> = {
  raridade:"rarity", itens:"item", monstros:"monster", mapas:"map", mapa:"map", abismo:"abyss",
  catalisador:"catalyst", tributo:"tribute", pressagio:"omen", pressagios:"omen", expedicao:"expedition",
};
function keywords(query:string) {
  return normalize(query).split(/\s+/).filter(Boolean).map(term=>Object.hasOwn(aliases,term)?aliases[term]:term);
}
function body(value:unknown):string {
  if (typeof value==="string") return value;
  if (!value || typeof value!=="object") return "";
  return Object.entries(value).filter(([k])=>!["src","url","id","type","tone"].includes(k)).map(([,v])=>body(v)).join(" ");
}

export function guideAnchor(guide: FarmGuide, query: string) {
  const terms=keywords(query);
  if(!terms.length) return;
  const index=guide.sections.findIndex(section=>{
    if(section.type==="regex") return false;
    const text=normalize(body(section));
    return terms.every(term=>text.includes(term));
  });
  if(index>=0) return {hash:"#farm-section-"+index,title:guide.sections[index].title};
}

export function filterFarmGuides(guides: FarmGuide[], query: string) {
  const terms = keywords(query);
  return guides.filter((guide) => {
    const text = normalize([
      guide.title, guide.navigationLabel, guide.mechanic, guide.description,
      ...guide.flow.map((step) => step.label),
      body(guide.sections),
    ].join(" "));
    return terms.every((term) => text.includes(term));
  });
}

export function entrySearchText(entry: RegexEntry, section: RegexSection) {
  return normalize(
    [
      entry.title,
      entry.description,
      entry.category,
      section.title,
      section.navigationLabel,
      entry.combinedPattern,
      ...entry.patterns.flatMap((pattern) => [pattern.value, pattern.label, pattern.sourceText]),
      ...(entry.tags ?? []),
      ...(entry.notes ?? []),
    ]
      .filter(Boolean)
      .join(" "),
  );
}

export function filterEntries(
  sections: RegexSection[],
  query: string,
): Array<{ entry: RegexEntry; section: RegexSection }> {
  const terms = keywords(query);

  return sections.flatMap((section) =>
    section.entries
      .filter((entry) => {
        const haystack = entrySearchText(entry, section);
        return terms.every((term) => haystack.includes(term));
      })
      .map((entry) => ({ entry, section })),
  );
}
