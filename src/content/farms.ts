import type { GameAsset } from "@/src/content/game-assets";
import { ritualGuide } from "@/src/content/ritual";
import type { MechanicTreeData } from "@/src/domain/mechanic-tree";

export type { GameAsset } from "@/src/content/game-assets";

export type FarmStep = {
  id: string;
  label: string;
};

export type FarmSource = {
  name: string;
  url: string;
  verifiedAt: string;
};

export type FarmType = "city" | "transit" | "map-spam" | "mechanic" | "boss";

export type FarmRegexGroup = {
  label: string;
  entryIds: string[];
};

export type FarmChecklistItem = {
  id: string;
  label: string;
  detail?: string;
  asset?: GameAsset;
  searches?: { entryId: string; label: string }[];
};

export type FarmMasterNode = {
  id: string;
  name: string;
  summary: string;
  asset: GameAsset;
};

export type FarmSection =
  | {
      type: "ritual-setup" | "ritual-route" | "ritual-cities";
      title: string;
      description: string;
    }
  | {
      type: "atlas-priorities";
      title: string;
      description: string;
      groups: { label: string; nodes: { name: string; detail: string }[] }[];
      tree?: MechanicTreeData;
    }
  | {
      type: "master";
      title: string;
      description?: string;
      name: string;
      portrait: GameAsset;
      required: FarmMasterNode[];
      optional?: FarmMasterNode[];
    }
  | {
      type: "summary";
      title: string;
      description?: string;
      items: { label: string; value: string; tone?: "default" | "value" | "warning" }[];
    }
  | {
      type: "checklists";
      title: string;
      description?: string;
      columns: { title: string; tone: "required" | "recommended"; items: FarmChecklistItem[] }[];
    }
  | {
      type: "callout";
      title: string;
      paragraphs: string[];
      sequence?: string[];
    }
  | {
      type: "tablets";
      title: string;
      description: string;
      status?: string;
      asset?: GameAsset;
      requirements: {
        id: string;
        count: string;
        label: string;
        range: string;
        recommendation: string;
        purpose: string;
      }[];
      note?: string;
      extras?: { title: string; items: string[] };
    }
  | {
      type: "ranked";
      title: string;
      description: string;
      asset?: GameAsset;
      items: { rank: number; label: string; reason: string; asset?: GameAsset }[];
      extras?: { title: string; items: string[]; note?: string };
    }
  | {
      type: "cards";
      title: string;
      description?: string;
      items: { label: string; detail: string; tone?: "value" | "warning" | "neutral" }[];
    }
  | {
      type: "tree";
      title: string;
      description: string;
      treeId: string;
      warning: string;
      asset?: GameAsset;
      nodes: { id: string; name: string; priority: "required" | "recommended"; note: string }[];
    }
  | {
      type: "regex";
      title: string;
      description: string;
      groups: FarmRegexGroup[];
    }
  | {
      type: "rewards";
      title: string;
      description: string;
      items: string[];
      note?: string;
      asset?: GameAsset;
    }
  | {
      type: "tags";
      title: string;
      description?: string;
      items: string[];
    }
  | {
      type: "links";
      title: string;
      description?: string;
      links: { label: string; url: string; note?: string; external?: boolean }[];
    }
  | {
      type: "notes";
      title: string;
      items: string[];
    };

export type FarmGuide = {
  id: string;
  slug: string;
  path: string;
  navigationLabel: string;
  title: string;
  mechanic: string;
  gameVersion: string;
  strategyVersion?: string;
  recipeVersion?: string;
  description: string;
  difficulty?: string;
  investment?: string;
  farmTypes: FarmType[];
  artwork: GameAsset;
  heroArtwork?: GameAsset;
  flow: FarmStep[];
  sections: FarmSection[];
  sources: FarmSource[];
};

// New, approved guides belong here. Archive each revision with its own data.
export const farmGuides: FarmGuide[] = [ritualGuide];
export const getFarmGuide = (slug: string) => farmGuides.find((guide) => guide.slug === slug);
