import { Accordion } from "@base-ui/react/accordion";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

export function BuildContextItem({ name, label, children }: {
  name: "focus" | "changes";
  label: string;
  children: ReactNode;
}) {
  return <Accordion.Item className="context-item" value={name}>
    <Accordion.Header className="context-header" render={<h2 />}>
      <Accordion.Trigger className="disclosure-trigger">
        <ChevronRight size={16} aria-hidden />
        {label}
      </Accordion.Trigger>
    </Accordion.Header>
    <Accordion.Panel className="disclosure-panel">{children}</Accordion.Panel>
  </Accordion.Item>;
}
