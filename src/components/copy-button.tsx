"use client";

import { Button } from "@base-ui/react/button";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Copy } from "lucide-react";

type CopyState = "idle" | "copied" | "error";

async function writeClipboard(value: string) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Some browsers block Clipboard API access but still allow a user-initiated copy.
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  const previousFocus = document.activeElement;
  try {
    textarea.select();
    if (!document.execCommand("copy")) throw new Error("Clipboard unavailable");
  } finally {
    textarea.remove();
    if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
  }
}

export function CopyButton({ value, label = "Copy", tone = "primary", privateText = false, keepLabel = false }: {
  value: string;
  label?: string;
  tone?: "primary" | "gold";
  privateText?: boolean;
  keepLabel?: boolean;
}) {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function handleCopy() {
    try {
      await writeClipboard(value);
      setState("copied");
    } catch {
      setState("error");
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 1800);
  }

  const text = keepLabel ? label : state === "copied" ? "Copied" : state === "error" ? "Copy failed" : label;
  const Icon = state === "copied" ? Check : state === "error" ? AlertCircle : Copy;

  return (
    <>
      <Button
        type="button"
        className="copy-button"
        data-tone={tone}
        data-state={state}
        onClick={handleCopy}
        aria-label={privateText ? label : `${label}: ${value}`}
      >
        <Icon size={14} strokeWidth={2} aria-hidden="true" />
        <span>{text}</span>
      </Button>
      <span className="sr-only" role="status">
        {state === "idle" ? "" : state === "copied"
          ? privateText ? "Text copied." : "Regex copied."
          : privateText ? "Copy failed. Select the text and copy it manually." : "Copy failed. Select and copy the regex manually."}
      </span>
    </>
  );
}
