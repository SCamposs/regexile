"use client";

import { Popover } from "@base-ui/react/popover";
import { X } from "lucide-react";
import { useRef } from "react";
import styles from "./expedition.module.css";

export function ExplainTerm({ label, definition, href, link }: {
  label: string;
  definition: string;
  href: string;
  link: string;
}) {
  const actions = useRef<Popover.Root.Actions>(null);
  const destination = useRef<HTMLElement | null>(null);
  return (
    <Popover.Root actionsRef={actions} onOpenChange={open => { if (open) destination.current = null; }}>
      <Popover.Trigger className={styles.term}>{label}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className={styles.termPositioner} sideOffset={8}>
          <Popover.Popup className={styles.termPopup} finalFocus={() => destination.current ?? true}>
            <div className={styles.termHeading}>
              <Popover.Title>{label}</Popover.Title>
              <Popover.Close className="action" aria-label="Close definition"><X size={16} aria-hidden /></Popover.Close>
            </div>
            <Popover.Description>{definition}</Popover.Description>
            <a href={href} className={styles.textLink} onClick={event => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              destination.current = document.getElementById(href.slice(1));
              actions.current?.close();
            }}>{link}</a>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
