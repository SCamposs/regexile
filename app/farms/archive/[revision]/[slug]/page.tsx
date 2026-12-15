import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FarmWorkspace } from "@/src/components/farm-workspace";
import { archivedFarms, findArchivedFarm } from "@/src/content/farm-archive";

type Params = { params: Promise<{ revision: string; slug: string }> };

export function generateStaticParams() {
  return archivedFarms.map(({ revision, guide }) => ({ revision: revision.key, slug: guide.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { revision, slug } = await params;
  const farm = findArchivedFarm(revision, slug);
  if (!farm) return {};
  return { title: `${farm.guide.title} · Archive`, description: farm.guide.description,
    alternates: { canonical: farm.path } };
}

export default async function ArchivedFarmPage({ params }: Params) {
  const { revision, slug } = await params;
  const farm = findArchivedFarm(revision, slug);
  if (!farm) notFound();
  return <FarmWorkspace guide={farm.guide} archived={farm} />;
}
