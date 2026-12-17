"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import QRCode from "qrcode";
import { PiArrowDown, PiArrowLeft, PiArrowUp, PiCopy, PiDownloadSimple, PiPlus, PiStar, PiTrash, PiUserPlus, PiWhatsappLogo, PiX } from "react-icons/pi";
import { confirmDialog } from "@/components/admin/Dialogs";
import { PropertyPicker } from "@/components/admin/Pickers";
import Select from "@/components/admin/Select";
import Sheet from "@/components/admin/Sheet";
import { QUESTION_TYPES, answerText, newId, type Answers, type FormSettings, type Question } from "@/lib/forms";

interface FormRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  status: "draft" | "open" | "closed";
  questions: Question[];
  settings: FormSettings;
  property_id: string | null;
  property_title: string | null;
}
interface ResponseRow {
  id: string;
  answers: Answers;
  name: string | null;
  email: string | null;
  phone: string | null;
  score: string | null;
  status: "new" | "reviewed" | "actioned" | "archived";
  lead_id: string | null;
  note: string | null;
  created_at: string;
}

const FIELD = "min-h-11 w-full min-w-0 border border-white/15 bg-transparent px-3 text-base outline-none placeholder:text-white/30 focus:border-[#4f9d8f] sm:text-sm";
const LABEL = "mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-white/50";
const RESPONSE_STATUS = { new: "New", reviewed: "Reviewed", actioned: "Actioned", archived: "Archived" };

async function post(body: object) {
  const response = await fetch("/api/admin/forms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "That did not work.");
  return data;
}

export default function FormEditor({ id }: { id: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [form, setForm] = useState<FormRow | null>(null);
  const [saved, setSaved] = useState("");
  const [responses, setResponses] = useState<ResponseRow[]>([]);
  const [tab, setTab] = useState<"build" | "responses" | "share">(params.get("response") ? "responses" : "build");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<ResponseRow | null>(null);
  const [qr, setQr] = useState("");
  const [origin, setOrigin] = useState("");

  const load = useCallback(async () => {
    const response = await fetch(`/api/admin/forms?id=${id}`, { cache: "no-store" });
    if (!response.ok) { toast.error("That form was not found."); router.push("/admin/forms"); return; }
    const data = await response.json();
    setForm(data.form);
    setSaved(JSON.stringify(data.form));
    setResponses(data.responses);
    const wanted = params.get("response");
    if (wanted) setOpen(data.responses.find((row: ResponseRow) => row.id === wanted) ?? null);
  }, [id, router, params]);

  useEffect(() => { const timer = setTimeout(() => { setOrigin(window.location.origin); void load(); }, 0); return () => clearTimeout(timer); }, [load]);
  const link = form ? `${origin}/forms/${form.slug}` : "";
  useEffect(() => { if (link) QRCode.toDataURL(link, { margin: 1, width: 320, color: { dark: "#100b28", light: "#ffffff" } }).then(setQr).catch(() => setQr("")); }, [link]);

  const dirty = form ? JSON.stringify(form) !== saved : false;
  const summary = useMemo(() => {
    if (!form) return [];
    return form.questions.filter((question) => ["rating", "scale", "choice", "dropdown", "checkbox"].includes(question.type)).map((question) => {
      const values = responses.map((row) => row.answers[question.id]).filter((value) => value !== undefined);
      if (question.type === "rating" || question.type === "scale") {
        const numbers = values.map(Number).filter(Number.isFinite);
        return { question, average: numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : null, count: numbers.length, counts: null };
      }
      const counts = new Map<string, number>();
      for (const value of values) for (const item of Array.isArray(value) ? value : [value]) counts.set(String(item), (counts.get(String(item)) ?? 0) + 1);
      return { question, average: null, count: values.length, counts: [...counts].sort((a, b) => b[1] - a[1]) };
    });
  }, [form, responses]);

  if (!form) return <div className="h-40 animate-pulse bg-white/[0.04]" />;

  const set = (patch: Partial<FormRow>) => setForm({ ...form, ...patch });
  const setQuestion = (index: number, patch: Partial<Question>) => set({ questions: form.questions.map((question, position) => (position === index ? { ...question, ...patch } : question)) });
  const move = (index: number, delta: number) => { const list = [...form.questions]; const [item] = list.splice(index, 1); list.splice(index + delta, 0, item); set({ questions: list }); };

  async function save(status = form!.status) {
    setBusy(true);
    try {
      const data = await post({ op: "save", ...form, status, propertyId: form!.property_id, propertyTitle: form!.property_title });
      const next = { ...form!, status, slug: data.slug };
      setForm(next);
      setSaved(JSON.stringify(next));
      toast.success(status === "open" && form!.status !== "open" ? "The form is live" : "Saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function updateResponse(row: ResponseRow, patch: Record<string, unknown>) {
    try {
      await post({ op: "response", id: row.id, ...patch });
      if (patch.delete) { setResponses((list) => list.filter((item) => item.id !== row.id)); setOpen(null); toast.success("Response deleted"); return; }
      setResponses((list) => list.map((item) => (item.id === row.id ? { ...item, ...patch } as ResponseRow : item)));
      setOpen((current) => (current?.id === row.id ? { ...current, ...patch } as ResponseRow : current));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That did not work.");
    }
  }

  async function makeLead(row: ResponseRow) {
    try {
      const { leadId } = await post({ op: "lead", id: row.id });
      toast.success("Lead created", { action: { label: "Open", onClick: () => router.push(`/admin/leads/${leadId}`) } });
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The lead could not be created.");
    }
  }

  function exportCsv() {
    const questions = form!.questions.filter((question) => question.type !== "section");
    const escape = (text: string) => `"${text.replace(/"/g, '""')}"`;
    const lines = [["Submitted", "Status", "Score", ...questions.map((question) => question.label)].map(escape).join(",")];
    for (const row of responses) lines.push([new Date(row.created_at).toISOString(), row.status, row.score ?? "", ...questions.map((question) => answerText(question, row.answers[question.id]))].map((cell) => escape(String(cell))).join(","));
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${form!.slug}-responses.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="max-w-4xl pb-24">
      <Link href="/admin/forms" className="inline-flex min-h-11 items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#4f9d8f]"><PiArrowLeft size={13} aria-hidden="true" /> Forms</Link>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 break-words font-serif text-3xl">{form.title || "Untitled form"}</h1>
        <span className={`border px-2 py-1 text-[10px] font-bold uppercase tracking-[0.1em] ${form.status === "open" ? "border-[#4f9d8f]/60 text-[#7fd0c1]" : "border-white/20 text-white/55"}`}>{form.status === "open" ? "Live" : form.status === "closed" ? "Closed" : "Draft"}</span>
      </div>

      <div className="mt-5 grid grid-cols-3 border border-white/15" role="tablist" aria-label="Form sections">
        {(["build", "responses", "share"] as const).map((item) => (
          <button key={item} role="tab" aria-selected={tab === item} type="button" onClick={() => setTab(item)} className={`min-h-11 text-xs capitalize ${tab === item ? "bg-[#2e7d6f] text-white" : "text-white/60"}`}>
            {item === "responses" ? `Responses (${responses.length})` : item}
          </button>
        ))}
      </div>

      {tab === "build" && (
        <div className="mt-5 grid gap-4">
          <div className="grid gap-3 border border-white/10 bg-[#171232] p-4 sm:p-5">
            <div><label className={LABEL} htmlFor="f-title">Title</label><input id="f-title" value={form.title} onChange={(event) => set({ title: event.target.value })} className={FIELD} /></div>
            <div><label className={LABEL} htmlFor="f-desc">Introduction</label><textarea id="f-desc" rows={2} value={form.description} onChange={(event) => set({ description: event.target.value })} className={`${FIELD} resize-y py-2.5`} /></div>
            <div><span className={LABEL}>Property (optional)</span><PropertyPicker value={form.property_id ? { id: form.property_id, title: form.property_title ?? "" } : null} onChange={(property) => set({ property_id: property?.id ?? null, property_title: property?.title ?? null })} /></div>
          </div>

          {form.questions.map((question, index) => (
            <div key={question.id} className={`border bg-[#171232] p-4 ${question.type === "section" ? "border-[#4f9d8f]/30" : "border-white/10"}`}>
              <div className="flex items-start gap-2">
                <span className="mt-3 w-6 shrink-0 text-right text-xs tabular-nums text-white/35">{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <input value={question.label} onChange={(event) => setQuestion(index, { label: event.target.value })} aria-label={`Question ${index + 1}`} placeholder="Question" className={`${FIELD} ${question.type === "section" ? "font-serif !text-lg" : ""}`} />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <div className="w-48"><Select size="sm" value={question.type} onChange={(type) => setQuestion(index, { type: type as Question["type"], options: ["choice", "checkbox", "dropdown"].includes(type) ? question.options?.length ? question.options : ["Option 1"] : undefined })} options={QUESTION_TYPES} label="Answer type" /></div>
                    {question.type !== "section" && <label className="flex min-h-9 items-center gap-1.5 text-xs text-white/70"><input type="checkbox" checked={Boolean(question.required)} onChange={(event) => setQuestion(index, { required: event.target.checked })} className="h-4 w-4 accent-[#4f9d8f]" /> Required</label>}
                    {["short", "email", "phone"].includes(question.type) && (
                      <div className="w-40"><Select size="sm" value={question.role ?? ""} onChange={(role) => setQuestion(index, { role: (role || undefined) as Question["role"] })} options={[{ value: "", label: "Not contact info" }, { value: "name", label: "Is their name" }, { value: "email", label: "Is their email" }, { value: "phone", label: "Is their phone" }]} label="Contact field" /></div>
                    )}
                  </div>
                  {["choice", "checkbox", "dropdown"].includes(question.type) && (
                    <ul className="mt-3 grid gap-1.5">
                      {(question.options ?? []).map((option, position) => (
                        <li key={position} className="flex items-center gap-2">
                          <span className={`h-3.5 w-3.5 shrink-0 border border-white/30 ${question.type === "choice" ? "rounded-full" : ""}`} />
                          <input value={option} onChange={(event) => setQuestion(index, { options: question.options!.map((item, at) => (at === position ? event.target.value : item)) })} aria-label={`Option ${position + 1}`} className={`${FIELD} !min-h-9`} />
                          <button type="button" aria-label="Remove option" onClick={() => setQuestion(index, { options: question.options!.filter((_, at) => at !== position) })} className="flex h-9 w-9 shrink-0 items-center justify-center text-white/45"><PiX size={13} /></button>
                        </li>
                      ))}
                      <li><button type="button" onClick={() => setQuestion(index, { options: [...(question.options ?? []), `Option ${(question.options?.length ?? 0) + 1}`] })} className="min-h-9 text-xs text-[#7fd0c1]">+ Add option</button></li>
                    </ul>
                  )}
                </div>
                <div className="flex shrink-0 flex-col">
                  <button type="button" aria-label="Move up" disabled={index === 0} onClick={() => move(index, -1)} className="flex h-9 w-9 items-center justify-center text-white/50 disabled:opacity-25"><PiArrowUp size={13} /></button>
                  <button type="button" aria-label="Move down" disabled={index === form.questions.length - 1} onClick={() => move(index, 1)} className="flex h-9 w-9 items-center justify-center text-white/50 disabled:opacity-25"><PiArrowDown size={13} /></button>
                  <button type="button" aria-label="Delete question" onClick={() => set({ questions: form.questions.filter((_, position) => position !== index) })} className="flex h-9 w-9 items-center justify-center text-[#f0a08a]/80"><PiTrash size={14} /></button>
                </div>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => set({ questions: [...form.questions, { id: newId(), type: "short", label: "", required: false }] })} className="press inline-flex min-h-11 items-center gap-2 border border-white/20 px-4 text-[10px] font-bold uppercase tracking-[0.14em]"><PiPlus size={14} /> Question</button>
            <button type="button" onClick={() => set({ questions: [...form.questions, { id: newId(), type: "section", label: "New section" }] })} className="press inline-flex min-h-11 items-center gap-2 border border-white/12 px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-white/60"><PiPlus size={14} /> Section</button>
          </div>

          <div className="grid gap-3 border border-white/10 bg-[#171232] p-4 sm:p-5">
            <div><label className={LABEL} htmlFor="f-confirm">Thank-you message</label><input id="f-confirm" value={form.settings.confirmation ?? ""} onChange={(event) => set({ settings: { ...form.settings, confirmation: event.target.value } })} placeholder="Thank you. Your answers have been sent." className={FIELD} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.settings.leadCapture)} onChange={(event) => set({ settings: { ...form.settings, leadCapture: event.target.checked } })} className="h-4 w-4 accent-[#4f9d8f]" /> Offer to turn responses into leads</label>
          </div>
        </div>
      )}

      {tab === "responses" && (
        <div className="mt-5 grid gap-5">
          {responses.length === 0 ? (
            <p className="border border-white/10 bg-[#171232] px-6 py-12 text-center text-sm text-white/50">No responses yet. Share the link from the Share tab.</p>
          ) : (
            <>
              <div className="flex justify-end"><button type="button" onClick={exportCsv} className="press inline-flex min-h-10 items-center gap-2 border border-white/20 px-3 text-[10px] font-bold uppercase tracking-[0.14em]"><PiDownloadSimple size={14} /> Export CSV</button></div>
              <div className="grid gap-3 sm:grid-cols-2">
                {summary.map(({ question, average, count, counts }) => (
                  <div key={question.id} className="border border-white/10 bg-[#171232] p-4">
                    <p className="text-sm">{question.label}</p>
                    {average !== null ? (
                      <p className="mt-2 flex items-baseline gap-2"><span className="font-serif text-3xl tabular-nums">{average.toFixed(1)}</span><span className="text-xs text-white/45">/ {question.type === "rating" ? 5 : 10} · {count} answers</span></p>
                    ) : (
                      <ul className="mt-2 grid gap-1.5">
                        {(counts ?? []).slice(0, 6).map(([label, value]) => (
                          <li key={label} className="text-xs">
                            <div className="flex justify-between gap-2"><span className="truncate text-white/75">{label}</span><span className="tabular-nums text-white/45">{value}</span></div>
                            <div className="mt-1 h-1 bg-white/10"><div className="h-full bg-[#4f9d8f]" style={{ width: `${(value / Math.max(1, count)) * 100}%` }} /></div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
              <ul className="divide-y divide-white/[0.06] border border-white/10 bg-[#171232]">
                {responses.map((row) => (
                  <li key={row.id}>
                    <button type="button" onClick={() => setOpen(row)} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/[0.03]">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${row.status === "new" ? "bg-[#7fd0c1]" : "bg-white/20"}`} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{row.name || row.email || row.phone || "Anonymous"}</span>
                        <span className="block text-xs text-white/45">{new Date(row.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} · {RESPONSE_STATUS[row.status]}{row.lead_id ? " · Lead" : ""}</span>
                      </span>
                      {row.score && <span className="flex items-center gap-1 text-sm text-[#d8c07a]"><PiStar size={13} aria-hidden="true" />{Number(row.score).toFixed(1)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {tab === "share" && (
        <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto]">
          <div className="grid content-start gap-3 border border-white/10 bg-[#171232] p-4 sm:p-5">
            {form.status !== "open" && <p className="border border-[#d8c07a]/40 bg-[#d8c07a]/10 p-3 text-sm text-[#e8d9a6]">The form is not live yet. Open it to start taking responses.</p>}
            <span className={LABEL}>Link</span>
            <div className="flex gap-2"><input readOnly value={link} aria-label="Form link" className={FIELD} /><button type="button" aria-label="Copy link" onClick={() => { void navigator.clipboard.writeText(link); toast.success("Link copied"); }} className="press flex h-11 w-11 shrink-0 items-center justify-center border border-white/20"><PiCopy size={16} /></button></div>
            <div><label className={LABEL} htmlFor="f-slug">Link name</label><input id="f-slug" value={form.slug} onChange={(event) => set({ slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} className={FIELD} /></div>
            <a href={`https://wa.me/?text=${encodeURIComponent(`${form.title}\n${link}`)}`} target="_blank" rel="noopener noreferrer" className="press inline-flex min-h-11 items-center justify-center gap-2 border border-[#4f9d8f] bg-[#2e7d6f] text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8]"><PiWhatsappLogo size={16} /> Send on WhatsApp</a>
          </div>
          {qr && (
            <div className="flex flex-col items-center gap-2 border border-white/10 bg-[#171232] p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt={`QR code for ${form.title}`} className="h-44 w-44 bg-white p-2" />
              <a href={qr} download={`${form.slug}-qr.png`} className="text-xs text-[#7fd0c1]">Download QR for print</a>
            </div>
          )}
        </div>
      )}

      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-white/10 bg-[#100b28]/95 px-4 py-3 backdrop-blur-md lg:bottom-0 lg:left-60">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-2">
          <button type="button" onClick={async () => { if (await confirmDialog({ title: "Delete this form?", body: `All ${responses.length} responses are deleted too.`, confirmLabel: "Delete", danger: true })) { await post({ op: "delete", id }); router.push("/admin/forms"); } }} className="press min-h-11 border border-[#f0a08a]/40 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f0a08a]">Delete</button>
          <span className="flex-1" />
          {form.status === "open" && <button type="button" disabled={busy} onClick={() => void save("closed")} className="press min-h-11 border border-white/20 px-4 text-[10px] font-bold uppercase tracking-[0.14em]">Close</button>}
          <button type="button" disabled={busy || !dirty} onClick={() => void save()} className="press min-h-11 border border-white/20 px-4 text-[10px] font-bold uppercase tracking-[0.14em] disabled:opacity-40">Save</button>
          {form.status !== "open" && <button type="button" disabled={busy} onClick={() => void save("open")} className="press min-h-11 border border-[#4f9d8f] bg-[#2e7d6f] px-5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8]">Save and go live</button>}
        </div>
      </div>

      {open && (
        <Sheet open wide onOpenChange={(next) => { if (!next) setOpen(null); }} title={open.name || open.email || open.phone || "Response"} description={new Date(open.created_at).toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short" })}
          footer={
            <div className="flex flex-wrap gap-2">
              {form.settings.leadCapture && !open.lead_id && (open.phone || open.email) && <button type="button" onClick={() => void makeLead(open)} className="press inline-flex min-h-11 flex-1 items-center justify-center gap-2 border border-[#4f9d8f] bg-[#2e7d6f] px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8]"><PiUserPlus size={15} /> Make a lead</button>}
              {open.lead_id && <Link href={`/admin/leads/${open.lead_id}`} className="press inline-flex min-h-11 flex-1 items-center justify-center border border-[#4f9d8f] px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#7fd0c1]">Open lead</Link>}
              <div className="w-40"><Select value={open.status} onChange={(status) => void updateResponse(open, { status })} options={Object.entries(RESPONSE_STATUS).map(([value, label]) => ({ value, label }))} label="Status" /></div>
              <button type="button" aria-label="Delete response" onClick={async () => { if (await confirmDialog({ title: "Delete this response?", body: "This cannot be undone.", confirmLabel: "Delete", danger: true })) void updateResponse(open, { delete: true }); }} className="press inline-flex min-h-11 items-center border border-[#f0a08a]/40 px-3 text-[#f0a08a]"><PiTrash size={15} /></button>
            </div>
          }
        >
          <dl className="grid gap-4">
            {form.questions.filter((question) => question.type !== "section").map((question) => (
              <div key={question.id}>
                <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/45">{question.label}</dt>
                <dd className={`mt-1 whitespace-pre-wrap text-sm ${question.type === "rating" ? "text-[#d8c07a]" : ""}`}>{answerText(question, open.answers[question.id]) || <span className="text-white/30">No answer</span>}</dd>
              </div>
            ))}
          </dl>
          <label className={`${LABEL} mt-5`} htmlFor="r-note">Team note</label>
          <textarea id="r-note" rows={2} defaultValue={open.note ?? ""} onBlur={(event) => { if (event.target.value !== (open.note ?? "")) void updateResponse(open, { note: event.target.value }); }} className={`${FIELD} resize-y py-2.5`} />
          {open.status === "new" && <button type="button" onClick={() => void updateResponse(open, { status: "reviewed" })} className="mt-3 text-xs text-[#7fd0c1]">Mark as reviewed</button>}
        </Sheet>
      )}
    </div>
  );
}
