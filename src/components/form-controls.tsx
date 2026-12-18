"use client";

import { useCallback, useId, useState, type ComponentProps, type ReactNode } from "react";
import { Checkbox } from "@base-ui/react/checkbox";
import { Input } from "@base-ui/react/input";
import { NumberField } from "@base-ui/react/number-field";
import { Select } from "@base-ui/react/select";
import { Slider } from "@base-ui/react/slider";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import styles from "./form-controls.module.css";

type Option = { value: string; label: string; disabled?: boolean };
type Options = (Option | { label: string; items: Option[] })[];

export function Textarea(props: ComponentProps<"textarea">) {
  return <Input render={<textarea {...props} />} value={props.value} defaultValue={props.defaultValue} />;
}

const numberFormat = { useGrouping: false, maximumSignificantDigits: 21 } satisfies Intl.NumberFormatOptions;

export function NumericField({ label, value, onChange, min, max, step, placeholder, disabled }: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number | "any";
  placeholder?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return <NumberField.Root id={id} className={styles.field} value={value}
    onValueChange={onChange} min={min} max={max} step={step} allowOutOfRange disabled={disabled} format={numberFormat}>
    <label className={styles.label} htmlFor={id}>{label}</label>
    <NumberField.Group className={styles.numberGroup}>
      <NumberField.Input className={styles.numberInput} data-number-field-input=""
        inputMode={step === "any" || (step !== undefined && !Number.isInteger(step)) ? "decimal" : "numeric"}
        placeholder={placeholder} />
      <NumberField.Decrement className={styles.numberStep} aria-label={`Decrease ${label}`}>
        <ChevronDown size={15} aria-hidden />
      </NumberField.Decrement>
      <NumberField.Increment className={styles.numberStep} aria-label={`Increase ${label}`}>
        <ChevronUp size={15} aria-hidden />
      </NumberField.Increment>
    </NumberField.Group>
  </NumberField.Root>;
}

export function SelectField({ label, hideLabel, value, options, onChange, disabled, className }: {
  label: string;
  hideLabel?: boolean;
  value: string | number;
  options: Options;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const anchor = useCallback((node: HTMLElement | null) => {
    setDialog(node?.closest("dialog") ?? null);
  }, []);
  function renderOption(option: Option) {
    return <Select.Item key={option.value} value={option.value} data-value={option.value} disabled={option.disabled} className={styles.item}>
      <Select.ItemText>{option.label}</Select.ItemText>
      <Select.ItemIndicator><Check size={15} aria-hidden /></Select.ItemIndicator>
    </Select.Item>;
  }
  return <div className={className ? `${styles.field} ${className}` : styles.field}>
    <Select.Root value={String(value)} onValueChange={next => { if (next !== null) onChange(next); }}
      items={options.flatMap(option => "items" in option ? option.items : [option])} disabled={disabled}>
      <Select.Label className={hideLabel ? "sr-only" : styles.label}>{label}</Select.Label>
      <Select.Trigger ref={anchor} className={styles.select} data-value={String(value)}>
        <Select.Value className={styles.selection} />
        <Select.Icon className={styles.selectIcon}><ChevronDown size={15} aria-hidden /></Select.Icon>
      </Select.Trigger>
      <Select.Portal container={dialog ?? undefined}>
        <Select.Positioner className={styles.positioner} positionMethod="fixed" alignItemWithTrigger={false} sideOffset={6} collisionPadding={8}>
          <Select.Popup className={styles.popup}>
            <Select.ScrollUpArrow className={styles.scrollArrow}><ChevronUp size={14} aria-hidden /></Select.ScrollUpArrow>
            <Select.List className={styles.list}>
              {options.map(option => "items" in option
                ? <Select.Group key={option.label}><Select.GroupLabel className={styles.groupLabel}>{option.label}</Select.GroupLabel>{option.items.map(renderOption)}</Select.Group>
                : renderOption(option))}
            </Select.List>
            <Select.ScrollDownArrow className={styles.scrollArrow}><ChevronDown size={14} aria-hidden /></Select.ScrollDownArrow>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  </div>;
}

export function CheckboxField({ checked, onChange, children, className }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  className?: string;
}) {
  return <Checkbox.Root checked={checked} onCheckedChange={onChange} nativeButton render={<button type="button" />}
    className={className ? `${styles.checkbox} ${className}` : styles.checkbox}>
    <span className={styles.checkMark} aria-hidden>
      <Checkbox.Indicator><Check size={12} strokeWidth={2.5} /></Checkbox.Indicator>
    </span>
    <span>{children}</span>
  </Checkbox.Root>;
}

export function SliderField({ label, value, max, onChange }: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const labelId = useId();
  return <div className={styles.field}>
    <div className={styles.sliderLabel}><span id={labelId}>{label}</span><span aria-hidden>{value}%</span></div>
    <Slider.Root value={value} max={max} onValueChange={next => { if (typeof next === "number") onChange(next); }}>
      <Slider.Control className={styles.sliderControl}>
        <Slider.Track className={styles.sliderTrack}>
          <Slider.Indicator className={styles.sliderFill} />
          <Slider.Thumb className={styles.sliderThumb} aria-labelledby={labelId} aria-valuetext={`${value}%`} />
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
  </div>;
}
