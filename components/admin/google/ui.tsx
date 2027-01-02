"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { HelpTip } from "@/components/admin/Tooltip";

/** Shared pieces for the Search, Google Ads and Google connection pages, in the workspace's own style. */
export const FIELD =
  "min-h-11 w-full min-w-0 border border-white/15 bg-transparent px-3 text-base outline-none placeholder:text-white/30 focus:border-[#4f9d8f] disabled:opacity-50 sm:text-sm";
export const LABEL = "text-xs font-bold uppercase tracking-[0.12em] text-white/55";
const BUTTON = "press inline-flex min-h-11 items-center justify-center gap-2 px-4 text-[10px] font-bold uppercase tracking-[0.14em] disabled:opacity-40";
export const PRIMARY = `${BUTTON} border border-[#4f9d8f] bg-[#2e7d6f] text-[#f4faf8]`;
export const SECONDARY = `${BUTTON} border border-white/20`;
export const DANGER = `${BUTTON} border border-[#f0a08a]/40 text-[#f0a08a]`;

export function PageHead({ title, lead, actions }: { title: string; lead?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-serif text-3xl">{title}</h1>
        {lead && <p className="mt-1 max-w-2xl text-sm text-white/55">{lead}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, help, children, aside, className = "" }: { title?: string; help?: ReactNode; children: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <section className={`mt-5 border border-white/10 bg-[#171232] p-4 sm:p-5 ${className}`}>
      {(title || aside) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && (
            <h2 className={`${LABEL} flex items-center gap-1`}>
              {title}
              {help && <HelpTip label={title.toLowerCase()}>{help}</HelpTip>}
            </h2>
          )}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, help }: { label: string; value: ReactNode; hint?: ReactNode; help?: ReactNode }) {
  return (
    <div className="min-w-0 border border-white/10 bg-[#171232] p-3">
      <p className={`${LABEL} flex items-center gap-1`}>
        {label}
        {help && <HelpTip label={label.toLowerCase()}>{help}</HelpTip>}
      </p>
      <p className="mt-1 truncate font-serif text-2xl tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-white/45">{hint}</p>}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error" | "ok"; children: ReactNode }) {
  const tones = {
    info: "border-white/15 bg-white/[0.03] text-white/75",
    warn: "border-[#d8c07a]/40 bg-[#d8c07a]/10 text-[#eadcae]",
    error: "border-[#f0a08a]/50 bg-[#f0a08a]/10 text-[#f6c6b8]",
    ok: "border-[#4f9d8f]/50 bg-[#2e7d6f]/15 text-[#a9e3d8]",
  };
  return (
    <div role={tone === "error" ? "alert" : undefined} className={`mt-4 border p-3 text-sm leading-relaxed ${tones[tone]}`}>
      {children}
    </div>
  );
}

/** Shown wherever a Google service is not connected yet, with the way to fix it. */
export function NotConnected({ message, canFix }: { message: string; canFix: boolean }) {
  return (
    <Notice tone="warn">
      {message}{" "}
      {canFix ? (
        <Link href="/admin/google" className="underline underline-offset-2">
          Open Google connection
        </Link>
      ) : (
        "Ask someone with Manage on Search or Google Ads to connect it."
      )}
    </Notice>
  );
}

export function Pill({ children, tone = "neutral", wrap = false }: { children: ReactNode; tone?: "neutral" | "good" | "bad" | "warn"; wrap?: boolean }) {
  const tones = { neutral: "bg-white/10 text-white/70", good: "bg-[#2e7d6f]/25 text-[#7fd0c1]", bad: "bg-[#f0a08a]/15 text-[#f0a08a]", warn: "bg-[#d8c07a]/15 text-[#d8c07a]" };
  // Sentence case: the first letter is raised, so "not set" and "approved" read as "Not set" and "Approved".
  return <span className={`inline-block ${wrap ? "" : "whitespace-nowrap"} px-2 py-0.5 text-xs font-semibold first-letter:uppercase ${tones[tone]}`}>{children}</span>;
}

export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (id: T) => void }) {
  return (
    <div className="mt-5 flex overflow-x-auto border border-white/15" role="tablist">
      {options.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={value === o.id} onClick={() => onChange(o.id)} className={`min-h-11 flex-1 whitespace-nowrap px-3 text-[10px] font-bold uppercase tracking-[0.14em] ${value === o.id ? "bg-[#2e7d6f] text-white" : "text-white/55"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A small dependency-free line chart. */
export function Spark({ points, height = 120, label }: { points: { x: string; y: number }[]; height?: number; label: string }) {
  if (points.length < 2) return <p className="text-sm text-white/50">Not enough data yet.</p>;
  const max = Math.max(...points.map((p) => p.y), 1);
  const w = 600;
  const step = w / (points.length - 1);
  const d = points.map((p, i) => `${i ? "L" : "M"}${(i * step).toFixed(1)},${(height - (p.y / max) * (height - 8) - 4).toFixed(1)}`).join(" ");
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${height}`} className="h-32 w-full" role="img" aria-label={label} preserveAspectRatio="none">
        <path d={`${d} L${w},${height} L0,${height} Z`} fill="#4f9d8f" opacity="0.18" />
        <path d={d} fill="none" stroke="#7fd0c1" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="mt-1 flex justify-between text-xs text-white/45">
        <span>{points[0].x}</span>
        <span>{points[points.length - 1].x}</span>
      </figcaption>
    </figure>
  );
}

export const n0 = (v: number) => Math.round(v).toLocaleString("en-KE");
export const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
export const money = (v: number, currency = "KES") => `${currency} ${v.toLocaleString("en-KE", { maximumFractionDigits: v < 100 ? 2 : 0 })}`;

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    method: init?.method ?? (init?.json !== undefined ? "POST" : "GET"),
    headers: init?.json !== undefined ? { "content-type": "application/json" } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok && data?.error) throw new Error(data.error);
  return data;
}
