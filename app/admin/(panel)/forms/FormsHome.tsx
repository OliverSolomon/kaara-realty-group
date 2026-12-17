"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PiClipboardText, PiFilePlus, PiHouseLine, PiListMagnifyingGlass, PiPersonSimpleWalk, PiStar, PiSuitcaseRolling, PiThumbsUp } from "react-icons/pi";
import type { FormTemplate } from "@/lib/forms";

interface Row {
  id: string;
  slug: string;
  title: string;
  kind: string;
  status: "draft" | "open" | "closed";
  responses: number;
  fresh: number;
  average: string | null;
  property_title: string | null;
}

const ICONS: Record<string, typeof PiStar> = {
  "viewing-feedback": PiPersonSimpleWalk,
  "stay-review": PiSuitcaseRolling,
  "seller-intake": PiHouseLine,
  "buyer-requirements": PiListMagnifyingGlass,
  "client-satisfaction": PiThumbsUp,
  "scout-report": PiClipboardText,
};
const STATUS = { draft: "Draft", open: "Taking responses", closed: "Closed" };

export default function FormsHome() {
  const router = useRouter();
  const [forms, setForms] = useState<Row[] | null>(null);
  const [templates, setTemplates] = useState<FormTemplate[]>([]);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    fetch("/api/admin/forms", { cache: "no-store" }).then((response) => response.json()).then((data) => { setForms(data.forms ?? []); setTemplates(data.templates ?? []); }).catch(() => setForms([]));
  }, []);

  async function create(template?: string) {
    setBusy(template ?? "blank");
    try {
      const response = await fetch("/api/admin/forms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "create", template }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      router.push(`/admin/forms/${data.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The form could not be created.");
      setBusy("");
    }
  }

  return (
    <div className="max-w-5xl">
      <h1 className="font-serif text-3xl">Forms</h1>
      <p className="mt-1 text-sm text-white/55">Questionnaires and reviews for clients, guests and owners. Every answer lands here, and can become a lead.</p>

      <section className="mt-6">
        <h2 className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">Start from a template</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((template) => {
            const Icon = ICONS[template.id] ?? PiClipboardText;
            return (
              <li key={template.id}>
                <button type="button" disabled={Boolean(busy)} onClick={() => void create(template.id)} className="press group flex h-full w-full flex-col gap-3 border border-white/10 bg-[#171232] p-4 text-left transition-colors hover:border-[#4f9d8f]/60 disabled:opacity-60">
                  <span className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center bg-[#2e7d6f]/20 text-[#7fd0c1]"><Icon size={20} aria-hidden="true" /></span>
                    <span className="border border-white/12 px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-white/50">{template.kind}</span>
                  </span>
                  <span>
                    <span className="block font-medium">{busy === template.id ? "Creating…" : template.name}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-white/50">{template.blurb}</span>
                  </span>
                  <span className="mt-auto text-[11px] text-white/35">{template.questions.length} questions</span>
                </button>
              </li>
            );
          })}
          <li>
            <button type="button" disabled={Boolean(busy)} onClick={() => void create()} className="press flex h-full min-h-40 w-full flex-col items-center justify-center gap-2 border border-dashed border-white/20 text-sm text-white/65 hover:border-white/40">
              <PiFilePlus size={24} aria-hidden="true" /> Blank form
            </button>
          </li>
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">Your forms</h2>
        {forms === null ? (
          <div className="h-24 animate-pulse bg-white/[0.04]" />
        ) : forms.length === 0 ? (
          <p className="border border-white/10 bg-[#171232] px-6 py-10 text-center text-sm text-white/50">No forms yet. Pick a template above.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06] border border-white/10 bg-[#171232]">
            {forms.map((form) => (
              <li key={form.id}>
                <Link href={`/admin/forms/${form.id}`} className="flex min-h-16 items-center gap-4 px-4 py-3 hover:bg-white/[0.03]">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{form.title}</span>
                    <span className="mt-0.5 block truncate text-xs text-white/45">{[STATUS[form.status], form.property_title].filter(Boolean).join(" · ")}</span>
                  </span>
                  {form.average && <span className="hidden items-center gap-1 text-sm text-[#d8c07a] sm:flex"><PiStar size={14} aria-hidden="true" />{form.average}</span>}
                  <span className="text-right">
                    <span className="block font-serif text-xl tabular-nums">{form.responses}</span>
                    <span className="block text-[10px] uppercase tracking-[0.1em] text-white/40">{form.fresh ? `${form.fresh} new` : "responses"}</span>
                  </span>
                  <span className={`h-2 w-2 shrink-0 rounded-full ${form.status === "open" ? "bg-[#7fd0c1]" : form.status === "closed" ? "bg-white/25" : "bg-[#d8c07a]"}`} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
