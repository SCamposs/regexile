import type { Metadata } from "next";
import { BuildsWorkspace } from "@/src/components/builds/workspace";
import "./builds.css";

export const metadata: Metadata = {
  title:"Builds & plans", robots:{index:false,follow:false},
  description:"Inspect your private Path of Building 2 snapshots, compare equipment and export plans.",
};

export default function BuildsPage() { return <BuildsWorkspace/>; }
