"use client";

import { useState } from "react";
import type { Question } from "@/lib/forms";
import { trackLead } from "@/lib/dataLayer";

const FIELD = "mt-2 w-full border border-white/20 bg-transparent px-4 py-3 text-base text-[#efebe3] outline-none placeholder:text-white/30 focus:border-[#4f9d8f]";

export function QuestionInput({ question, value, onChange, invalid }: { question: Question; value: unknown; onChange: (value: unknown) => void; invalid?: boolean }) {
  const id = `q-${question.id}`;
  const border = invalid ? "!border-[#f0a08a]" : "";
  switch (question.type) {
    case "paragraph":
      return <textarea id={id} rows={4} value={String(value ?? "")} onChange={(event) => onChange(event.target.value)} className={`${FIELD} resize-y ${border}`} />;
    case "choice":
      return (
        <div role="radiogroup" aria-labelledby={`${id}-label`} className="mt-3 grid gap-2">
          {question.options?.map((option) => (
            <label key={option} className={`flex min-h-12 cursor-pointer items-center gap-3 border px-4 text-sm transition-colors ${value === option ? "border-[#4f9d8f] bg-[#2e7d6f]/15" : "border-white/15 hover:border-white/30"}`}>
              <input type="radio" name={id} checked={value === option} onChange={() => onChange(option)} className="h-4 w-4 accent-[#4f9d8f]" />
              {option}
            </label>
          ))}
        </div>
      );
    case "checkbox": {
      const list = Array.isArray(value) ? (value as string[]) : [];
      return (
        <div role="group" aria-labelledby={`${id}-label`} className="mt-3 grid gap-2 sm:grid-cols-2">
          {question.options?.map((option) => {
            const on = list.includes(option);
            return (
              <label key={option} className={`flex min-h-12 cursor-pointer items-center gap-3 border px-4 text-sm transition-colors ${on ? "border-[#4f9d8f] bg-[#2e7d6f]/15" : "border-white/15 hover:border-white/30"}`}>
                <input type="checkbox" checked={on} onChange={() => onChange(on ? list.filter((item) => item !== option) : [...list, option])} className="h-4 w-4 accent-[#4f9d8f]" />
                {option}
              </label>
            );
          })}
        </div>
      );
    }
    case "dropdown":
      return (
        <select id={id} value={String(value ?? "")} onChange={(event) => onChange(event.target.value)} className={`${FIELD} bg-[#0d0a22] ${border}`}>
          <option value="">Choose</option>
          {question.options?.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      );
    case "rating":
      return (
        <div role="radiogroup" aria-labelledby={`${id}-label`} className="mt-3 flex gap-1.5">
          {[1, 2, 3, 4, 5].map((score) => (
            <button key={score} type="button" role="radio" aria-checked={value === score} aria-label={`${score} out of 5`} onClick={() => onChange(score)} className={`flex h-12 w-12 items-center justify-center text-2xl transition-transform active:scale-95 ${Number(value) >= score ? "text-[#d8c07a]" : "text-white/25 hover:text-white/50"}`}>★</button>
          ))}
        </div>
      );
    case "scale":
      return (
        <div>
          <div role="radiogroup" aria-labelledby={`${id}-label`} className="mt-3 grid grid-cols-11 gap-1">
            {Array.from({ length: 11 }, (_, score) => (
              <button key={score} type="button" role="radio" aria-checked={value === score} onClick={() => onChange(score)} className={`flex h-11 items-center justify-center border text-sm tabular-nums transition-colors ${value === score ? "border-[#4f9d8f] bg-[#2e7d6f] text-white" : "border-white/15 text-white/70 hover:border-white/35"}`}>{score}</button>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-white/40"><span>Not likely</span><span>Very likely</span></div>
        </div>
      );
    default:
      return (
        <input
          id={id}
          type={question.type === "email" ? "email" : question.type === "phone" ? "tel" : question.type === "number" ? "text" : question.type === "date" ? "date" : "text"}
          inputMode={question.type === "number" ? "decimal" : question.type === "phone" ? "tel" : undefined}
          autoComplete={question.role === "name" ? "name" : question.role === "email" ? "email" : question.role === "phone" ? "tel" : undefined}
          value={String(value ?? "")}
          onChange={(event) => onChange(event.target.value)}
          className={`${FIELD} [color-scheme:dark] ${border}`}
        />
      );
  }
}

export default function FormClient({ slug, questions, confirmation, source }: { slug: string; questions: Question[]; confirmation: string; source: string | null }) {
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [done, setDone] = useState(false);
  const [trap, setTrap] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/forms/${encodeURIComponent(slug)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers, website: trap, source }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError({ text: data.error || "Your answers could not be sent. Please try again.", field: data.field });
        if (data.field) document.getElementById(`block-${data.field}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      trackLead(slug);
      setDone(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError({ text: "Your connection dropped. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div role="status" className="mt-10 border border-[#4f9d8f]/50 bg-[#2e7d6f]/15 p-8 text-center">
        <p className="font-serif text-2xl">Sent</p>
        <p className="mt-2 text-white/70">{confirmation}</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="mt-10 grid gap-8">
      {questions.map((question) =>
        question.type === "section" ? (
          <h2 key={question.id} className="border-t border-white/10 pt-8 font-serif text-2xl">{question.label}</h2>
        ) : (
          <div key={question.id} id={`block-${question.id}`} className="scroll-mt-28">
            <label id={`q-${question.id}-label`} htmlFor={`q-${question.id}`} className="block text-sm font-semibold">
              {question.label}{question.required && <span className="text-[#f0a08a]"> *</span>}
            </label>
            {question.help && <p className="mt-1 text-xs text-white/45">{question.help}</p>}
            <QuestionInput question={question} value={answers[question.id]} invalid={error?.field === question.id} onChange={(value) => { setAnswers((current) => ({ ...current, [question.id]: value })); if (error?.field === question.id) setError(null); }} />
            {error?.field === question.id && <p role="alert" className="mt-2 text-sm text-[#f0a08a]">{error.text}</p>}
          </div>
        )
      )}
      <input tabIndex={-1} autoComplete="off" aria-hidden="true" value={trap} onChange={(event) => setTrap(event.target.value)} name="website" className="absolute left-[-9999px] h-px w-px opacity-0" />
      {error && !error.field && <p role="alert" className="text-sm text-[#f0a08a]">{error.text}</p>}
      <button type="submit" disabled={busy} className="press min-h-14 border border-[#4f9d8f] bg-[#2e7d6f] text-[11px] font-bold uppercase tracking-[0.2em] text-[#f4faf8] disabled:opacity-60">{busy ? "Sending" : "Send"}</button>
      <p className="text-center text-xs text-white/40">Your answers go only to Kaara Realty Group and are used to help you.</p>
    </form>
  );
}
