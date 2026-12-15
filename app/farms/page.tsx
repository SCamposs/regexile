import type { Metadata } from "next";
import Link from "next/link";
import { FarmBrowseWorkspace } from "@/src/components/farm-workspace";
import { farmGuides } from "@/src/content/farms";

export const metadata: Metadata = { title: "Current farms" };

export default function FarmsPage() {
  return (
    <FarmBrowseWorkspace activePath="/farms">
      <section className="section-header" aria-labelledby="page-title">
        <div>
          <p className="breadcrumb">Farms</p>
          <h1 id="page-title">Current farms</h1>
          {farmGuides.length === 0 && <p>No recipes have been validated for the current game version yet.</p>}
        </div>
      </section>
      {farmGuides.length > 0 && <ul className="farm-archive-list">
        {farmGuides.map(guide => <li key={guide.id}><Link href={guide.path}>{guide.title}</Link></li>)}
      </ul>}
      <Link href="/farms/archive" className="action">Browse archive</Link>
    </FarmBrowseWorkspace>
  );
}
