import Image from "next/image";
import Link from "next/link";
import { guideAnchor } from "@/src/lib/search";
import { ArrowRight } from "lucide-react";
import type { FarmGuide } from "@/src/content/farms";
import { farmNavigationAssets } from "@/src/content/game-assets";
import styles from "./guide-search-results.module.css";

export function SearchJumps({ regexes, current, archived }: { regexes: number; current: number; archived: number }) {
  if (!regexes || !(current + archived)) return null;
  return <nav className={styles.jumps} aria-label="Jump to results">
    <a href="#regex-results">Regexes</a>
    {current > 0 && <a href="#guide-results">Guides</a>}
    {archived > 0 && <a href="#archived-results">Archived guides</a>}
  </nav>;
}

export function GuideSearchResults({ guides, query, archived = false }: { guides: FarmGuide[]; query:string; archived?: boolean }) {
  if (!guides.length) return null;
  return (
    <section id={archived ? "archived-results" : "guide-results"} tabIndex={-1}
      aria-label={archived ? "Matching archived farm guides" : "Matching farm guides"} className={styles.guides}>
      <h2>{archived ? "Archived farm guides" : "Farm guides"}</h2>
      {guides.map((guide) => {
        const match=guideAnchor(guide,query);
        const href=guide.path+(match?.hash??"");
        const artwork=(!archived && farmNavigationAssets[guide.slug]) || guide.heroArtwork || guide.artwork;
        return <Link key={guide.id} href={href} className={styles.guideLink} onNavigate={event=>{
          if(window.location.pathname!==guide.path) return;
          event.preventDefault();
          window.history.pushState(null,"",href);
          window.dispatchEvent(new Event("regexile-query"));
          if(!match) window.scrollTo(0,0);
        }}>
          <Image src={artwork.src} width={40} height={40} alt="" />
          <strong>{guide.title}{archived && <small>Archived · PoE2 {guide.gameVersion}</small>}{match && <small>{match.title}</small>}</strong>
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      })}
    </section>
  );
}
