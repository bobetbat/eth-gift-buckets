"use client";

import Link from "next/link";
import { type ComponentProps, type ReactNode, useState } from "react";
import { readableError } from "@/lib/errors";
import { useLang } from "./language";

const base =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 text-base font-semibold transition-colors duration-150 disabled:cursor-not-allowed";
const variants = {
  primary: "bg-brand text-on-brand hover:bg-brand-hover disabled:bg-sunken disabled:text-muted",
  secondary: "border border-field-line bg-surface text-ink hover:bg-sunken disabled:text-muted",
  danger: "bg-danger text-page hover:opacity-90 disabled:opacity-60",
};
type Variant = keyof typeof variants;

export function Button({
  variant = "primary",
  busy,
  children,
  className = "",
  disabled,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || busy}
      aria-busy={busy}
      className={`${base} ${variants[variant]} ${className}`}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link {...props} className={`${base} ${variants[variant]} ${className}`} />;
}

export function Spinner() {
  return (
    <span
      aria-hidden
      className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
    />
  );
}

export function Notice({ tone = "note", children }: { tone?: "note" | "error"; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      className={`rounded-xl px-4 py-3 text-base ${tone === "error" ? "bg-danger-soft" : "bg-note-soft"}`}
    >
      {children}
    </div>
  );
}

/** Turned into words here, so an error on screen follows the language switch. */
export function ErrorNotice({ error }: { error: unknown }) {
  return <Notice tone="error">{readableError(error, useLang().t)}</Notice>;
}

export function CopyButton({ value, label, className }: { value: string; label: string; className?: string }) {
  const { t } = useLang();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <Button
      variant="secondary"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setState("copied");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState("idle"), 2_000);
      }}
    >
      <span aria-live="polite">
        {state === "copied" ? t.copied : state === "failed" ? t.copyFailed : label}
      </span>
    </Button>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-xl bg-sunken ${className}`} />;
}

/** One slot per gift, filled as gifts are claimed. Large buckets use a single bar. */
export function GiftSlots({ total, claimed, closed }: { total: number; claimed: number; closed?: boolean }) {
  const label = useLang().t.giftsClaimedOf(claimed, total);
  if (total > 24) {
    return (
      <div role="img" aria-label={label} className="h-3 overflow-hidden rounded-full bg-sunken">
        <div className="h-full bg-brand" style={{ width: `${(claimed / total) * 100}%` }} />
      </div>
    );
  }
  return (
    <div role="img" aria-label={label} className="flex gap-1">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`h-3 min-w-1 flex-1 rounded-sm ${i < claimed ? "bg-brand" : closed ? "bg-sunken" : "bg-ribbon"}`}
        />
      ))}
    </div>
  );
}

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2 text-lg font-bold">
      <svg viewBox="0 0 32 32" aria-hidden className="size-7">
        <path d="M5 11h22l-2.6 15.2A2.2 2.2 0 0 1 22.2 28H9.8a2.2 2.2 0 0 1-2.2-1.8Z" className="fill-brand" />
        <path d="M14 11h4v17h-4z" className="fill-ribbon" />
        <path
          d="M16 10.500C12 10.500 9 8.500 10 6s5-1.500 6 4.500c1-6 5-7 6-4.500s-2 4.500-6 4.500Z"
          className="fill-none stroke-ribbon"
          strokeWidth="2.200"
          strokeLinejoin="round"
        />
      </svg>
      Gift Buckets
    </span>
  );
}
