"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { mechanicIcons } from "@/src/content/game-assets";
import type { findReferenceTopic } from "@/src/lib/search";
import styles from "./guide-search-results.module.css";

export function ReferenceSearchResult({ match }: { match: ReturnType<typeof findReferenceTopic> }) {
  if (!match) return null;
  return (
    <section className={styles.guides} aria-label="Reference topics">
      <h2>Reference</h2>
      <Link href={match.href} className={styles.guideLink} onNavigate={event => {
        if (window.location.pathname !== match.path) return;
        event.preventDefault();
        window.history.pushState(null, "", match.href);
        window.dispatchEvent(new Event("regexile-query"));
        if (!match.section) window.scrollTo(0, 0);
      }}>
        <Image src={mechanicIcons.expedition.src} width={40} height={40} alt="" />
        <strong>{match.title}<small>{match.section?.title ?? match.description}</small></strong>
        <ArrowRight size={16} aria-hidden />
      </Link>
    </section>
  );
}
