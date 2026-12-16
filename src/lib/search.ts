import type { RegexEntry, RegexSection } from "@/src/content/regex";
import type { FarmGuide } from "@/src/content/farms";
import { expeditionTopic } from "@/src/content/reference-topics";

const normalize = (value: string) => value.toLocaleLowerCase("en").normalize("NFD").replace(/\p{M}/gu,"").trim();
const aliases:Record<string,string> = {
  raridade:"rarity", itens:"item", monstros:"monster", monstro:"monster", mapas:"map", mapa:"map", abismo:"abyss",
  catalisador:"catalyst", tributo:"tribute", pressagio:"omen", pressagios:"omen", expedicao:"expedition",
  historico:"history", removido:"retired", removidos:"retired",
};
function keywords(query:string) {
  const words=normalize(query).replace(/\btamanho (?:do |de )?grupo\b/g,"pack size").split(/\s+/).filter(Boolean);
  const portuguese=words.some(word=>Object.hasOwn(aliases,word));
  return words.filter(word=>!portuguese || !["de","do","da","dos","das"].includes(word))
    .map(term=>Object.hasOwn(aliases,term)?aliases[term]:term);
}
function includes(text:string,term:string) {
  // "+2" is a legacy modifier. "+25%" is a distinct roll.
  if(term==="+2") return /\+2(?!\d)/.test(text);
  if(term==="+1") return /\+1(?!\d)/.test(text);
  return text.includes(term);
}
function body(value:unknown):string {
  if (typeof value==="string") return value;
  if (!value || typeof value!=="object") return "";
  return Object.entries(value).filter(([k])=>!["src","url","id","type","tone"].includes(k)).map(([,v])=>body(v)).join(" ");
}

// Catalogue records and guide sections are immutable for a given content revision.
// Keep only static text, never query strings or user input, between searches.
const guideIndex = new WeakMap<FarmGuide, {text:string; sections:string[]}>();
function guideText(guide:FarmGuide) {
  let indexed=guideIndex.get(guide);
  if(!indexed) {
    const sections=guide.sections.map(section=>normalize(body(section)));
    const text=normalize([
      guide.title, guide.navigationLabel, guide.mechanic, guide.description,
      ...guide.flow.map(step=>step.label), ...sections,
    ].join(" "));
    indexed={text,sections};
    guideIndex.set(guide,indexed);
  }
  return indexed;
}

export function guideAnchor(guide: FarmGuide, query: string) {
  const terms=keywords(query);
  if(!terms.length) return;
  const index=guideText(guide).sections.findIndex((text,i)=>
    guide.sections[i].type!=="regex" && terms.every(term=>includes(text,term)));
  if(index>=0) return {hash:"#farm-section-"+index,title:guide.sections[index].title};
}

export function filterFarmGuides(guides: FarmGuide[], query: string) {
  const terms = keywords(query);
  return guides.filter(guide=>terms.every(term=>includes(guideText(guide).text,term)));
}

export function findReferenceTopic(query: string) {
  const terms = keywords(query);
  if (!terms.length) return;
  const title = normalize(expeditionTopic.title);
  const section = terms.every(term => includes(title, term)) && terms.length === 1 && terms[0] === "expedition"
    ? undefined
    : expeditionTopic.sections.find(item => terms.every(term => includes(normalize(title + " " + item.terms), term)));
  if (!section && !terms.every(term => includes(title, term))) return;
  return { ...expeditionTopic, section, href: expeditionTopic.path + (section ? "#" + section.id : "") };
}

const entryIndex = new WeakMap<RegexEntry,{section:RegexSection;text:string}>();
export function entrySearchText(entry: RegexEntry, section: RegexSection) {
  const cached=entryIndex.get(entry);
  if(cached?.section===section) return cached.text;
  const text=normalize(
    [
      entry.id,
      entry.verification==="historical" ? "history retired +2" : undefined,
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
  entryIndex.set(entry,{section,text});
  return text;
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
        return terms.every((term) => includes(haystack,term));
      })
      .map((entry) => ({ entry, section })),
  );
}
