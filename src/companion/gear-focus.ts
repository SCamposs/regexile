import type { PobBuild } from "../domain/pob";
import { readGearPlan } from "./character-state";
import { compareGear, type GearPriority } from "./gear-plan";

export type { FocusGear, GearPriority } from "./gear-plan";

export async function gearGuidance(build:PobBuild,profileId:string,effectiveRevision:string) {
  const {focus,plan}=await readGearPlan(profileId,effectiveRevision);
  const priorities:GearPriority[]|undefined=plan?.gear.map((item,index)=>({
    ...item,priority:index+1,strategy:plan.strategy,
  }));
  return {focusGear:focus?compareGear(build,focus):undefined,priorities};
}
