import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FarmWorkspace } from "@/src/components/farm-workspace";
import { findArchivedFarm, technicalFarms } from "@/src/content/farm-archive";

export function generateStaticParams() {
  return technicalFarms.map(({ guide }) => ({ slug: guide.slug }));
}

type FarmPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: FarmPageProps): Promise<Metadata> {
  const { slug } = await params;
  const archived = findArchivedFarm("1.0.0", slug);
  if (!archived) return {};
  return { title: archived.guide.title, description: archived.guide.description, alternates: { canonical: archived.path } };
}

export default async function FarmPage({ params }: FarmPageProps) {
  const { slug } = await params;
  const archived = findArchivedFarm("1.0.0", slug);
  if (!archived) notFound();
  return <FarmWorkspace guide={archived.guide} archived={archived} />;
}
