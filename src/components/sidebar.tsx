import Link from "next/link";
import Image from "next/image";
import type { ReactNode } from "react";
import { Collapsible } from "@base-ui/react/collapsible";
import { Archive, ChevronRight, Layers3, PanelsTopLeft, Swords } from "lucide-react";

import { Logo } from "@/src/components/logo";
import { GAME_CLIENT, GAME_LABEL } from "@/src/config/game";
import { mechanicIcons, regexSectionAssets, type GameAsset } from "@/src/content/game-assets";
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
  activePath: string;
  mobile?: boolean;
  onNavigate?: () => void;
};

function NavLink({ href, label, icon, activePath, inSection, onNavigate }: {
  href: string;
  label: string;
  icon: ReactNode;
  activePath: string;
  inSection?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      prefetch={href === "/builds" ? false : undefined}
      className="sidebar-link"
      data-active={activePath === href || inSection || undefined}
      aria-current={activePath === href ? "page" : undefined}
      onNavigate={onNavigate}
    >
      {icon}
      <span>{label}</span>
    </Link>
  );
}

export function Sidebar({ sections, activePath, mobile = false, onNavigate }: SidebarProps) {
  const mapSections = sections.filter((section) => section.group === "maps");
  const tabletSections = sections.filter((section) => section.group === "tablets");
  const inTablets = tabletSections.some(section => activePath === section.path);
  const inArchive = activePath === "/farms/archive" || activePath.startsWith("/farms/archive/") ||
    /^\/farms\/[^/]+$/.test(activePath);
  const navProps = { activePath, onNavigate };

  return (
    <aside className={mobile ? "sidebar sidebar-mobile" : "sidebar"}>
      <div className="sidebar-brand-row">
        <Link href="/maps" onNavigate={onNavigate} className="sidebar-brand"><Logo /></Link>
      </div>

      <nav className="sidebar-nav" aria-label="Regexile navigation">
        <div className="nav-group">
          <p className="nav-group-label">Regex library</p>
          {mapSections.map((section) => (
            <NavLink key={section.slug} href={section.path} label={section.navigationLabel}
              icon={<NavigationArtwork asset={regexSectionAssets[section.slug]} />} {...navProps} />
          ))}
          {tabletSections.length > 0 && <Collapsible.Root defaultOpen={inTablets} className="sidebar-categories">
            <Collapsible.Trigger className="sidebar-link sidebar-branch" data-current-group={inTablets || undefined}>
              <PanelsTopLeft size={17} aria-hidden="true" />
              <span>Tablets</span>
              <ChevronRight className="sidebar-chevron" size={14} aria-hidden="true" />
            </Collapsible.Trigger>
            <Collapsible.Panel className="sidebar-sublinks">
              {tabletSections.map((section) => (
                <NavLink key={section.slug} href={section.path} label={section.navigationLabel}
                  icon={<NavigationArtwork asset={regexSectionAssets[section.slug]} />} {...navProps} />
              ))}
            </Collapsible.Panel>
          </Collapsible.Root>}
        </div>

        <div className="nav-group">
          <p className="nav-group-label">Guides</p>
          <NavLink href="/farms" label="Current farms" inSection={activePath.startsWith("/farms/current/")}
            icon={<Swords size={17} aria-hidden="true" />} {...navProps} />
          <NavLink href={expeditionTopic.path} label={expeditionTopic.title}
            icon={<NavigationArtwork asset={mechanicIcons.expedition} />} {...navProps} />
        </div>
        <div className="nav-group">
          <p className="nav-group-label">Workspace</p>
          <NavLink href="/builds" label="Builds & plans" icon={<Layers3 size={17} aria-hidden="true" />} {...navProps} />
        </div>
        <div className="sidebar-archive">
          <NavLink href="/farms/archive" label="Archive" inSection={inArchive}
            icon={<Archive size={17} aria-hidden="true" />} {...navProps} />
        </div>
      </nav>

      <div className="sidebar-footer">
        {GAME_LABEL} · {GAME_CLIENT}
      </div>
    </aside>
  );
}
