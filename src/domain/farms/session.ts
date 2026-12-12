import { z } from "zod";
import { logSchema } from "@/src/domain/economy/log";
import { farmInputSchema, farmRecipeSchema, type FarmRecipe } from "./recipes";

const marks = z.array(z.string().min(1).max(96)).max(32);

export const sessionDraftSchema = z.strictObject({
  slug: farmRecipeSchema.shape.slug,
  name: z.string().trim().min(1).max(100),
  context: z.string().max(2000),
  recipe: farmRecipeSchema,
  input: farmInputSchema,
  prepared: marks,
  completed: marks,
  maps: z.int().min(0).max(1e7),
  mode: z.enum(["prepare", "run"]),
  log: logSchema.optional(),
}).superRefine((session, ctx) => {
  if (session.slug !== session.recipe.slug) {
    ctx.addIssue({ code: "custom", path: ["recipe"], message: "The recipe belongs to a different farm." });
  }
  if (session.log && session.maps !== session.log.maps) {
    ctx.addIssue({ code: "custom", path: ["log", "maps"], message: "Use the same map count in the session and log." });
  }
  const sets = [
    ["prepared", session.prepared, session.recipe.preparation],
    ["completed", session.completed, session.recipe.execution],
    ["extraRequirements", session.input.extraRequirements ?? [], session.recipe.requirements.filter(r => !r.required)],
  ] as const;
  for (const [key, ids, choices] of sets) {
    if (new Set(ids).size !== ids.length || ids.some(id => !choices.some(row => row.id === id))) {
      ctx.addIssue({ code: "custom", path: [key], message: "Select each available option at most once." });
    }
  }
});

export const sessionSchema = sessionDraftSchema.safeExtend({
  id: z.uuid(),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type SessionDraft = z.infer<typeof sessionDraftSchema>;
export type Session = z.infer<typeof sessionSchema>;

export function createSession(recipe: FarmRecipe): SessionDraft {
  return {
    name: recipe.title, slug: recipe.slug, recipe, context: "",
    input: { tablets: ["", "", ""], waystone: "" },
    mode: "prepare", prepared: [], completed: [], maps: 0,
  };
}

// An edit to a step's meaning invalidates its tick. Keep existing item pastes,
// completed map count and accounting intact, including on a recipe upgrade.
export function updateRecipe(draft: SessionDraft, next: FarmRecipe): SessionDraft {
  if (draft.slug !== next.slug) throw new Error("Select a revision of the same farm.");
  const keep = (ids: string[], section: "preparation" | "execution") =>
    ids.filter(id => {
      const old = draft.recipe[section].find(row => row.id === id);
      return old && next[section].some(row => row.id === id && row.label === old.label);
    });
  return {
    ...draft,
    recipe: next,
    mode: "prepare",
    prepared: keep(draft.prepared, "preparation"),
    completed: keep(draft.completed, "execution"),
    input: draft.input.extraRequirements ? {
      ...draft.input,
      extraRequirements: draft.input.extraRequirements.filter(id =>
        next.requirements.some(r => r.id === id && !r.required)),
    } : draft.input,
  };
}
