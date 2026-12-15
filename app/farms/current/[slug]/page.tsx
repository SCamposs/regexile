import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FarmWorkspace } from "@/src/components/farm-workspace";
import { farmGuides, getFarmGuide } from "@/src/content/farms";

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return farmGuides.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const guide = getFarmGuide((await params).slug);
  return guide ? { title: guide.title, description: guide.description } : {};
}

export default async function CurrentFarmPage({ params }: Params) {
  const guide = getFarmGuide((await params).slug);
  if (!guide) notFound();
  return <FarmWorkspace guide={guide} />;
}
