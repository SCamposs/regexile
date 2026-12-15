import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FarmBrowseWorkspace } from "@/src/components/farm-workspace";
import { farmArchivePath, findArchivedFarm, historicalFarms } from "@/src/content/farm-archive";

export const metadata: Metadata = { title: "Farm archive" };

export default function FarmArchivePage() {
  return (
    <FarmBrowseWorkspace activePath={farmArchivePath}>
      <section className="section-header" aria-labelledby="page-title">
        <div>
          <p className="breadcrumb"><Link href="/farms">Farms</Link></p>
          <h1 id="page-title">Archive</h1>
          <p>Original farm guides from before PoE2 1.0. Find the later technical revisions and their session planners alongside each guide.</p>
        </div>
      </section>
      <ul className="farm-archive-list" aria-label="Archived farms">
        {historicalFarms.map(({ guide, path, inGame, revision }) => {
          const technical = findArchivedFarm("1.0.0", guide.slug);
          return <li key={guide.id}>
            <Image src={guide.artwork.src} width={44} height={44} alt="" />
            <div>
              <h2><Link href={path}>{guide.title} <ArrowRight size={16} aria-hidden="true" /></Link></h2>
              <p>Archived · PoE2 {guide.gameVersion} · {revision.label} · <time dateTime={revision.date}>{revision.date}</time></p>
              <p>{inGame}</p>
              {technical && <Link href={technical.path} className="farm-archive-secondary"
                aria-label={`${guide.navigationLabel} 1.0.0 technical revision and saved sessions`}>
                1.0.0 technical revision &amp; saved sessions
              </Link>}
            </div>
          </li>;
        })}
      </ul>
    </FarmBrowseWorkspace>
  );
}
