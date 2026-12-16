import type { Metadata } from "next";
import { ExpeditionGuide } from "@/src/components/expedition/expedition-guide";
import { FarmBrowseWorkspace } from "@/src/components/farm-workspace";
import { expeditionTopic } from "@/src/content/reference-topics";

export const metadata: Metadata = {
  title: expeditionTopic.title,
  description: expeditionTopic.description,
};

export default function ExpeditionPage() {
  return (
    <FarmBrowseWorkspace activePath={expeditionTopic.path}>
      <ExpeditionGuide />
    </FarmBrowseWorkspace>
  );
}
