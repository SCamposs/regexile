"use client";

import { Popover } from "@base-ui/react/popover";
import { Regex } from "lucide-react";
import { CopyButton } from "./copy-button";
import styles from "./recipe-regex.module.css";

export type RecipeSearch = { label: string; value: string };

export function RecipeRegex({ title, searches }: { title: string; searches: readonly RecipeSearch[] }) {
  return (
    <Popover.Root>
      <Popover.Trigger className={styles.trigger} aria-label={`${title} regex`}>
        <Regex size={14} aria-hidden />
        Regex
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className={styles.positioner} align="end" sideOffset={7} collisionPadding={12}>
          <Popover.Popup className={styles.popup}>
            <Popover.Title className={styles.title}>{title}</Popover.Title>
            {searches.map(search => (
              <div key={search.value} className={styles.search}>
                <span>{search.label}</span>
                <div className={styles.expression}>
                  <code>{search.value}</code>
                  <CopyButton value={search.value} label={searches.length === 1 ? "Copy regex" : `Copy ${search.label}`} privateText keepLabel />
                </div>
              </div>
            ))}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
