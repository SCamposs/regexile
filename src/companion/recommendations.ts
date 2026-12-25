import { z } from "zod";

// Keep Unicode checks in the runtime. JSON Schema patterns lose the JS /u flag
// and some MCP consumers cannot compile Unicode property escapes.
export const plainText = (max: number) => z.string().trim().min(1).max(max)
  .refine(value => /^[^\p{Cc}\p{Cf}]+$/u.test(value), "Use plain text without control or format characters.");
const passive = z.strictObject({
  nodeId: z.number().int().min(1).max(65_535),
  name: plainText(80),
  reason: plainText(360),
});
const gear = z.strictObject({
  slot: plainText(40),
  upgrade: plainText(140),
  reason: plainText(360),
});
export const recommendationContent = z.strictObject({
  summary: plainText(500),
  passives: z.array(passive).max(8),
  gear: z.array(gear).max(8),
});
export const recommendationSubmission = recommendationContent.extend({ revision: z.uuid() });
export const recommendationRecord = recommendationContent.extend({ importedAt: z.iso.datetime(), createdAt: z.iso.datetime() });
export type RecommendationReport = z.infer<typeof recommendationRecord>;
