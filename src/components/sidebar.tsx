import Link from "next/link";
import Image from "next/image";
import { Archive, Swords, Layers3 } from "lucide-react";

import { Logo } from "@/src/components/logo";
import { GAME_CLIENT, GAME_LABEL } from "@/src/config/game";
import type { FarmGuide } from "@/src/content/farms";
import { farmNavigationAssets, mechanicIcons, regexSectionAssets, type GameAsset } from "@/src/content/game-assets";
import type { RegexSection } from "@/src/content/regex";
import { expeditionTopic } from "@/src/content/reference-topics";

function NavigationArtwork({ asset }: { asset?: GameAsset }) {
  if (!asset) {
    return <Swords aria-hidden="true" size={16} strokeWidth={1.8} />;
  }

  return (
    <span className="sidebar-game-icon" aria-hidden="true">
      <Image src={asset.src} alt="" width={28} height={28} sizes="28px" />
    </span>
  );
}

type SidebarProps = {
  sections: RegexSection[];
  farms?: FarmGuide[];
  activePath: string;
  mobile?: boolean;
  onNavigate?: () => void;
};

function NavItem({ section, active, onNavigate }: {
  section: RegexSection;
  active: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={section.path}
      className="sidebar-link"
      data-active={active || undefined}
      aria-current={active ? "page" : undefined}
      onNavigate={onNavigate}
    >
      <NavigationArtwork asset={regexSectionAssets[section.slug]} />
      <span>{section.navigationLabel}</span>
      <span className="sidebar-count" aria-hidden="true">
        {section.entries.length}
      </span>
    </Link>
  );
}

export function Sidebar({ sections, farms = [], activePath, mobile = false, onNavigate }: SidebarProps) {
  const mapSections = sections.filter((section) => section.group === "maps");
  const tabletSections = sections.filter((section) => section.group === "tablets");

  return (
    <aside className={mobile ? "sidebar sidebar-mobile" : "sidebar"}>
      <div className="sidebar-brand-row">
        <Logo />
      </div>

      <nav className="sidebar-nav" aria-label="Regexile navigation">
        <div className="nav-group">
          <p className="nav-group-label">Core</p>
          {mapSections.map((section) => (
            <NavItem key={section.slug} section={section} active={activePath === section.path} onNavigate={onNavigate} />
          ))}
          <Link href="/builds" prefetch={false} onNavigate={onNavigate} className="sidebar-link"
            data-active={activePath==="/builds" || undefined} aria-current={activePath==="/builds"?"page":undefined}>
            <span className="sidebar-game-icon"><Layers3 size={18} aria-hidden="true"/></span>
            <span>Builds &amp; plans</span>
          </Link>
        </div>

        <div className="nav-group">
          <p className="nav-group-label">Tablets</p>
          {tabletSections.map((section) => (
            <NavItem key={section.slug} section={section} active={activePath === section.path} onNavigate={onNavigate} />
          ))}
        </div>

        <div className="nav-group">
          <p className="nav-group-label">Reference</p>
          <Link href={expeditionTopic.path} className="sidebar-link" onNavigate={onNavigate}
            data-active={activePath === expeditionTopic.path || undefined}
            aria-current={activePath === expeditionTopic.path ? "page" : undefined}>
            <NavigationArtwork asset={mechanicIcons.expedition} />
            <span>{expeditionTopic.title}</span>
          </Link>
        </div>
        <div className="nav-group">
          <p className="nav-group-label">Farms</p>
          <Link href="/farms" className="sidebar-link" onNavigate={onNavigate}
            data-active={activePath === "/farms" || undefined} aria-current={activePath === "/farms" ? "page" : undefined}>
            <span className="sidebar-game-icon"><Swords size={18} aria-hidden="true" /></span>
            <span>Current farms</span>
          </Link>
          <Link href="/farms/archive" className="sidebar-link" onNavigate={onNavigate}
            data-active={activePath.startsWith("/farms/archive") || undefined}
            aria-current={activePath === "/farms/archive" ? "page" : undefined}>
            <span className="sidebar-game-icon"><Archive size={18} aria-hidden="true" /></span>
            <span>Archive</span>
          </Link>
            {farms.map((farm) => (
              <Link
                key={farm.id}
                href={farm.path}
                className="sidebar-link sidebar-link-farm"
                data-active={activePath === farm.path || undefined}
                aria-current={activePath === farm.path ? "page" : undefined}
                onNavigate={onNavigate}
              >
                <NavigationArtwork asset={farmNavigationAssets[farm.slug]} />
                <span>{farm.navigationLabel}</span>
              </Link>
            ))}
        </div>
      </nav>

      <div className="sidebar-footer">
        {GAME_LABEL} · {GAME_CLIENT}
      </div>
    </aside>
  );
}
