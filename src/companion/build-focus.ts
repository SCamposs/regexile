import { z } from "zod";
import { createHash } from "node:crypto";
import { equippedItems, parsePob, selectContext } from "../domain/pob";
import ids from "../domain/pob/planner-ids.json";
import { checkSecrets } from "../domain/pob/xml";
import { gameName, isGearSlot, itemSummary } from "./sheet-items";
import { itemFacts, stats } from "../domain/items";

// A matching description can omit mods. Compare complete PoB item lines
// without the instance ID, keeping the raw reference out of the profile.
export function gearSignature(raw:string) {
  const lines=raw.split(/\r?\n/).map(s=>s.trim()).filter(s=>s && !/^Unique ID:/i.test(s));
  return createHash("sha256").update(lines.join("\n")).digest("hex");
}

const level = z.number().int().min(1).max(100);
const plannerLevel = z.number().int().min(0).max(100);
// Homogeneous ranges need only "items" and length bounds in MCP output.
const interval = z.union([plannerLevel, z.array(plannerLevel).length(2)
  .refine((range): range is [number, number] => range[0] <= range[1])]);
const passiveId = z.string().regex(/^[A-Za-z0-9_]+$/).max(100);
const gemId = z.string().regex(/^Metadata\/Items\/[a-z0-9_/]+$/i).max(160);
const position = z.number().int().nonnegative().max(100);
const plannerPassive = z.object({
  id: passiveId, weapon_set: z.number().int().min(0).max(2).optional(), level_interval: interval.optional(),
});
const plannerGemEntry = z.object({ id: gemId, level_interval: interval.optional() });
const plannerSupport = z.union([gemId.transform(id => ({ id, level_interval: undefined })), plannerGemEntry]);
const planner = z.object({
  name: z.string().trim().min(1).max(160),
  ascendancy: passiveId.optional(),
  inventory_slots: z.array(z.object({
    inventory_id: passiveId, additional_text: z.string().trim().max(1000).nullish(),
    unique_name: z.string().trim().max(100).optional(),
    level_interval: interval.optional(), slot_x: position.optional(), slot_y: position.optional(),
  })).max(100).default([]),
  passives: z.array(z.union([passiveId.transform(id => ({ id })), plannerPassive])).max(400).default([]),
  skills: z.array(z.union([
    gemId.transform(id => ({ id, level_interval: undefined, support_skills: [] })),
    plannerGemEntry.extend({ support_skills: z.array(plannerSupport).max(12).default([]) }),
  ])).max(80).default([]),
});

const passiveHashes = new Map(Object.entries(ids.passive).map(([hash, id]) => [id, Number(hash)]));
const summary = z.object({
  label: z.string().max(160),
  ascendancy: z.string().max(100).nullable(),
  targetLevel: level.nullable(),
  equipment: z.array(z.object({
    slot: z.string().max(80), details: z.string().max(1000), levels: interval.optional(),
    slotX: position.optional(), slotY: position.optional(),
    name:z.string().max(72).optional(), base:z.string().max(72).optional(),
    rarity:z.enum(["Normal","Magic","Rare","Unique","Relic"]).optional(),
    hasVariant:z.boolean().optional(),
    signature:z.string().regex(/^[0-9a-f]{64}$/).optional(),
    requirements:z.object({Strength:z.number().nullable(),Dexterity:z.number().nullable(),Intelligence:z.number().nullable()}).optional(),
    requiredLevel:z.int().min(0).max(100).optional(),
    stats:z.array(z.object({stat:z.enum(stats),value:z.number()})).max(stats.length).optional(),
  })).max(50),
  skills: z.array(z.object({
    name: z.string().max(160), supports: z.array(z.string().max(160)).max(16), levels: interval.optional(),
    supportProgression: z.array(z.object({ name: z.string().max(160), levels: interval })).max(16).optional(),
  })).max(80),
});

export const buildFocus = z.discriminatedUnion("source", [
  summary.extend({ source: z.literal("planner"),
    passives: z.array(plannerPassive.extend({ nodeId: z.number().int().optional() })).max(400) }),
  summary.extend({ source: z.literal("pob"), treeVersion: z.string().max(40).nullable(),
    nodes: z.array(z.number().int()).max(500),
    weaponNodes: z.array(z.object({ id: z.number().int(), weaponSet: z.number().int().min(1).max(3) })).max(500) }),
]);

export type BuildFocus = z.infer<typeof buildFocus>;

function plannerGem(id: string) {
  return (id.split("/").at(-1) ?? id).replace(/^(?:MetaSkillGem|SkillGem|SupportGem|BuffGem)/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2");
}

export const focusChoice=z.strictObject({variant:z.string().min(1).max(128).optional(),stage:level.optional()});
export type FocusChoice=z.infer<typeof focusChoice>;
export function previewFocus(text:string,choice:FocusChoice={}){
  const focus=parseBuildFocus(text,undefined,choice);
  const variants=focus.source==="pob"?parsePob(text.trim()).loadouts.map(l=>({value:l.id,label:l.title||l.id})):[];
  return {label:focus.label,variants,source:focus.source,skills:focus.skills.map(g=>g.name),equipment:focus.equipment.length,
    nodes:focus.source==="planner"?focus.passives.length:focus.nodes.length};
}
export function parseBuildFocus(input: string, label?: string, choice:FocusChoice={}): BuildFocus {
  const content = input.trim();
  if (content.startsWith("{")) {
    checkSecrets(content);
    if(choice.variant)throw new Error("Variante inválida.");
    const data = planner.parse(JSON.parse(content));
    const stage=choice.stage;
    if(stage){
      const applies=(range?:number|number[])=>range===undefined||(typeof range==="number"?stage>=range:stage>=range[0]&&stage<=range[1]);
      data.passives=data.passives.filter(p=>!("level_interval" in p)||applies(p.level_interval)).map(p=>({...p,level_interval:undefined}));
      data.inventory_slots=data.inventory_slots.filter(p=>applies(p.level_interval)).map(p=>({...p,level_interval:undefined}));
      data.skills=data.skills.filter(p=>applies(p.level_interval)).map(p=>({...p,level_interval:undefined,
        support_skills:p.support_skills.filter(g=>applies(g.level_interval)).map(g=>({...g,level_interval:undefined}))}));
    }
    if (!data.passives.length && !data.skills.length && !data.inventory_slots.some(slot => slot.additional_text || slot.unique_name))
      throw new Error("Plano vazio.");
    return buildFocus.parse({
      source: "planner", label: stage?(data.name.slice(0,145)+" · Nível "+stage):data.name, ascendancy: data.ascendancy ?? null, targetLevel: stage??null,
      equipment: data.inventory_slots.flatMap(slot => {
        const details = [slot.unique_name, slot.additional_text].filter(Boolean).join("\n").slice(0, 1000);
        return details ? [{
          slot: slot.inventory_id, details, levels: slot.level_interval, slotX: slot.slot_x, slotY: slot.slot_y,
          name:gameName(slot.unique_name??null)??undefined, rarity:slot.unique_name?"Unique":undefined,
        }] : [];
      }).slice(0, 50),
      skills: data.skills.map(skill => {
        const progression = skill.support_skills.flatMap(gem => gem.level_interval === undefined ? [] :
          [{ name: plannerGem(gem.id), levels: gem.level_interval }]);
        return {
          name: plannerGem(skill.id), supports: skill.support_skills.map(gem => plannerGem(gem.id)),
          levels: skill.level_interval, supportProgression: progression.length ? progression : undefined,
        };
      }),
      passives: data.passives.map(passive => ({ ...passive, nodeId: passiveHashes.get(passive.id) })),
    });
  }

  if(choice.stage)throw new Error("Use a variante do PoB2.");
  const imported=parsePob(content);
  const pob=choice.variant?selectContext(imported,{loadoutId:choice.variant}):imported;
  const tree = pob.trees.find(spec => spec.id === pob.active.treeId);
  const skillSet = pob.skillSets.find(set => set.id === pob.active.skillSetId);
  const slots = pob.itemSets.find(set => set.id === pob.active.itemSetId)?.slots;
  const visibleSlots = new Set(slots?.filter(slot => !slot.weaponSet || slot.weaponSet === pob.active.weaponSet).map(slot => slot.name));
  const equipment = equippedItems(pob).filter(item => isGearSlot(item.slot) && visibleSlots.has(item.slot));
  if(!tree||tree.version!=="1_0"||!skillSet||!slots)throw new Error("Referência incompleta ou incompatível.");
  const name = choice.variant?pob.loadouts.find(l=>l.id===choice.variant)?.title||choice.variant:label?.trim();
  if (name) checkSecrets(name);
  return buildFocus.parse({
    source: "pob",
    label: name || [pob.ascendancy || pob.className, skillSet?.title].filter(Boolean).join(" · ").slice(0, 160) || "Build do PoB2",
    ascendancy: pob.ascendancy, targetLevel: pob.level,
    equipment: equipment.slice(0, 50).map(item => {
      const facts=itemFacts(item.raw);
      const rarity=facts.rarity?.toLowerCase();
      const requiredLevel=facts.requiredLevel;
      return {
        slot:item.slot,details:itemSummary(item.raw).slice(0,1000),
        signature:gearSignature(item.raw),requirements:facts.attributes,
        name:gameName(facts.name)??undefined,base:gameName(facts.base)??undefined,
        rarity:["Normal","Magic","Rare","Unique","Relic"].find(r=>r.toLowerCase()===rarity),
        hasVariant:/^(?:(?:Selected |Base )*Variant|Selected Version|Version)(?: \d+)?:/im.test(item.raw)||undefined,
        requiredLevel:requiredLevel && requiredLevel<=100 ? requiredLevel : undefined,
        stats:stats.flatMap(stat=>{
          const value=facts.totals[stat];
          return value===undefined ? [] : [{stat,value}];
        }),
      };
    }),
    skills: skillSet?.groups.filter(group => group.enabled).flatMap(group => {
      const gems = group.gems.filter(gem => gem.enabled);
      const [main, ...supports] = gems;
      return main ? [{ name: main.name.slice(0, 160), supports: supports.slice(0, 16).map(gem => gem.name.slice(0, 160)) }] : [];
    }).slice(0, 80) ?? [],
    treeVersion: tree?.version ?? null, nodes: tree?.nodes ?? [],
    weaponNodes: [1, 2, 3].flatMap(weaponSet => (tree?.weapons[weaponSet as 1 | 2 | 3] ?? [])
      .map(id => ({ id, weaponSet }))),
  });
}
