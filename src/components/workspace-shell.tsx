"use client";

import { Input } from "@base-ui/react/input";
import { Button } from "@base-ui/react/button";

import type { ReactNode, RefObject } from "react";
import { useEffect, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { CodeXml, Menu, Search, X } from "lucide-react";

import { Sidebar } from "@/src/components/sidebar";
import { REPOSITORY_URL } from "@/src/config/game";
import type { RegexSection } from "@/src/content/regex";

type WorkspaceShellProps = {
  sections: RegexSection[];
  activePath: string;
  query: string;
  onQueryChange: (value: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  children: ReactNode;
};

export function WorkspaceShell({
  sections,
  activePath,
  query,
  onQueryChange,
  inputRef,
  children,
}: WorkspaceShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const desktop = window.matchMedia("(width > 70rem)");
    const closeDrawer = () => { if (desktop.matches) setMobileOpen(false); };
    closeDrawer();
    desktop.addEventListener("change", closeDrawer);
    return () => desktop.removeEventListener("change", closeDrawer);
  }, [mobileOpen]);

  useEffect(() => {
    function handleSearchShortcut(event: KeyboardEvent) {
      const input = inputRef.current;
      if (!input || mobileOpen || event.defaultPrevented || event.isComposing || document.querySelector("dialog[open]")) return;

      if (event.key === "Escape" && document.activeElement === input) {
        if (input.value) onQueryChange("");
        else input.blur();
        return;
      }

      const target = event.target;
      if (target instanceof HTMLElement &&
          (target.isContentEditable || target.closest("input, textarea, select"))) return;

      const slash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey;
      const commandK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
      if (slash || commandK) {
        event.preventDefault();
        input.focus();
      }
    }

    const search = inputRef.current;
    if (!search || mobileOpen) return;
    window.addEventListener("keydown", handleSearchShortcut);
    search.setAttribute("aria-keyshortcuts", "/ Control+k Meta+k");
    return () => {
      window.removeEventListener("keydown", handleSearchShortcut);
      search.removeAttribute("aria-keyshortcuts");
    };
  }, [inputRef, mobileOpen, onQueryChange]);
  function handleNavigation() {
    // The outgoing public route owns its query. Preserve it in browser history.
    if(activePath==="/builds") onQueryChange("");
    setMobileOpen(false);
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <Sidebar sections={sections} activePath={activePath} onNavigate={handleNavigation} />

      <div className="workspace">
        <header className="workspace-header">
          <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
            <Dialog.Trigger className="mobile-menu-button" aria-label="Open navigation"><Menu size={19} aria-hidden="true" /></Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Backdrop className="mobile-nav-backdrop" />
              <Dialog.Viewport className="mobile-nav-viewport">
                <Dialog.Popup className="mobile-nav-popup"
                  finalFocus={() => window.matchMedia("(width > 70rem)").matches ? inputRef.current : true}>
                  <Dialog.Title className="sr-only">Regexile navigation</Dialog.Title>
                  <Dialog.Description className="sr-only">Browse regexes, guides, your workspace and the archive.</Dialog.Description>
                  <Dialog.Close className="mobile-nav-close" aria-label="Close navigation"><X size={18} aria-hidden="true" /></Dialog.Close>
                  <Sidebar sections={sections} activePath={activePath} mobile onNavigate={handleNavigation} />
                </Dialog.Popup>
              </Dialog.Viewport>
            </Dialog.Portal>
          </Dialog.Root>

          <div className="global-search">
            <Search size={17} aria-hidden="true" />
            <Input
              aria-label="Search regexes and farm guides"
              ref={inputRef}
              type="search"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Search Regexile…"
              autoComplete="off"
              spellCheck={false}
            />
            {query ? <Button className="search-reset" aria-label="Clear search text" onClick={() => {
              onQueryChange("");
              inputRef.current?.focus();
            }}><X size={17} aria-hidden /></Button> : <kbd>/</kbd>}
          </div>

          {REPOSITORY_URL ? (
            <div className="header-actions">
              <a href={REPOSITORY_URL} target="_blank" rel="noreferrer" className="github-link"><CodeXml size={15} aria-hidden="true" /> GitHub</a>
            </div>
          ) : null}
        </header>

        <main className="main-content" id="main-content" tabIndex={-1}>
          <div className="content-inner">{children}</div>
        </main>
      </div>
    </div>
  );
}
