import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BuildsWorkspace } from "@/src/components/builds/workspace";
import "./builds.css";

export const metadata: Metadata = {
  title:"Builds & plans", robots:{index:false,follow:false},
  description:"Inspect your private Path of Building 2 snapshots, compare equipment and export plans.",
};

export default async function BuildsPage() {
  await connection();
  if (process.env.REGEXILE_ENABLE_BUILDS_WORKSPACE !== "1") notFound();
  return <BuildsWorkspace />;
}
