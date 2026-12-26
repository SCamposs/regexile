import type { ComponentProps } from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";
import { Select } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import { CopyButton as SharedCopyButton } from "../../src/components/copy-button";

// Keep the action in place while the status icon and live region change.
export function CopyButton(props: ComponentProps<typeof SharedCopyButton>) {
  return <SharedCopyButton {...props} keepLabel />;
}

export function Input({ className, ...props }: ComponentProps<typeof InputPrimitive>) {
  return <InputPrimitive {...props} data-slot="input" className={className ?? "control-input"} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea {...props} data-slot="textarea" className={className ?? "control-textarea"} />;
}

export type Choice = { value: string; label: string };

export function ChoiceSelect({ label, value, items, disabled, onChange, placeholder = "Selecione" }: {
  label: string;
  value: string | null;
  items: readonly Choice[];
  disabled?: boolean;
  onChange(value: string): void;
  placeholder?: string;
}) {
  return <Select.Root items={items} value={value} disabled={disabled} onValueChange={next => {
    if (next !== null && next !== value) onChange(next);
  }}>
    <Select.Trigger className="select-trigger" aria-label={label}>
      <Select.Value placeholder={placeholder} />
      <Select.Icon className="select-chevron"><ChevronDown size={15} aria-hidden /></Select.Icon>
    </Select.Trigger>
    <Select.Portal>
      <Select.Positioner sideOffset={5} alignItemWithTrigger={false} className="select-positioner">
        <Select.Popup className="select-popup">
          <Select.List>
            {items.map(item => <Select.Item value={item.value} key={item.value} className="select-option">
              <Select.ItemText>{item.label}</Select.ItemText>
              <Select.ItemIndicator><Check size={14} aria-hidden /></Select.ItemIndicator>
            </Select.Item>)}
          </Select.List>
        </Select.Popup>
      </Select.Positioner>
    </Select.Portal>
  </Select.Root>;
}
