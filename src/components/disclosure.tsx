import type { ReactNode } from "react";
import { Collapsible } from "@base-ui/react/collapsible";
import { ChevronRight } from "lucide-react";

export function Disclosure({ label, className, children }: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Collapsible.Root className={className}>
      <Collapsible.Trigger className="disclosure-trigger">
        <ChevronRight size={16} aria-hidden="true" />
        {label}
      </Collapsible.Trigger>
      <Collapsible.Panel className="disclosure-panel">{children}</Collapsible.Panel>
    </Collapsible.Root>
  );
}
