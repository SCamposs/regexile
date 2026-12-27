import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ListChecks } from "lucide-react";
import { FarmBrowseWorkspace } from "@/src/components/farm-workspace";
import { farmGuides } from "@/src/content/farms";
import { farmNavigationAssets } from "@/src/content/game-assets";
import styles from "@/src/components/guide-search-results.module.css";

export const metadata: Metadata = { title: "Current farms" };

export default function FarmsPage() {
  return (
    <FarmBrowseWorkspace activePath="/farms">
      <section className="section-header" aria-labelledby="page-title">
        <div>
          <h1 id="page-title">Current farms</h1>
          {farmGuides.length === 0 && <p>No recipes have been validated for the current game version yet.</p>}
        </div>
      </section>
      <div className={styles.farmIndex}>
        {farmGuides.length > 0 && <ul aria-label="Current farm guides" className={styles.farmList}>
          {farmGuides.map(guide => (
            <li key={guide.id} className={styles.farmFeature}>
              {guide.heroArtwork && <Image className={styles.farmArt} src={guide.heroArtwork.src} alt="" width={180} height={180} />}
              <div>
                <Link href={guide.path} className={styles.guideLink}>
                  <Image src={(farmNavigationAssets[guide.slug] ?? guide.artwork).src} width={32} height={32} alt="" />
                  <strong>{guide.title}<small>PoE2 {guide.gameVersion}{guide.strategyVersion && ` · Strategy v${guide.strategyVersion}`}</small></strong>
                  <ArrowRight size={16} aria-hidden />
                </Link>
                <p>{guide.description}</p>
                {guide.recipeVersion && <Link href={guide.path + "#session"} className="action"><ListChecks size={16} aria-hidden />Plan a session</Link>}
              </div>
            </li>
          ))}
        </ul>}
        <Link href="/farms/archive" className={styles.archiveLink}>Browse archive <ArrowRight size={15} aria-hidden /></Link>
      </div>
    </FarmBrowseWorkspace>
  );
}
