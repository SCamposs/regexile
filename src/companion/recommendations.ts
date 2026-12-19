import { z } from "zod";

const plainText = (max: number) => z.string().trim().min(1).max(max)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u);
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
