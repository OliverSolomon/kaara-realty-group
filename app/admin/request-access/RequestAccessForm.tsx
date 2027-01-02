"use client";

import { useState } from "react";

const LABEL = "text-[10px] font-bold uppercase tracking-[0.22em] text-white/55";
const FIELD = "mt-2 w-full border border-white/15 bg-transparent px-4 py-3 text-sm text-[#efebe3] outline-none focus:border-[#4f9d8f]";
const BUTTON =
  "press mt-6 min-h-12 w-full border border-[#4f9d8f] bg-[#2e7d6f] text-[10px] font-bold uppercase tracking-[0.22em] text-[#f4faf8] hover:bg-[#256257] disabled:opacity-60";

export default function RequestAccessForm() {
  const [form, setForm] = useState({ name: "", email: "", message: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/staff-access/request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error || "Your request could not be sent. Please try again.");
      setSent(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Your request could not be sent. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <p role="status" className="mt-6 border border-[#4f9d8f]/50 bg-[#2e7d6f]/15 p-4 text-sm leading-relaxed">
        Request sent. You’ll get an email once it’s approved.
      </p>
    );
  }

  return (
    <>
      {error && (
        <p role="alert" className="mt-5 border border-[#f0a08a]/40 bg-[#f0a08a]/10 p-3 text-sm text-[#f0a08a]">
          {error}
        </p>
      )}
      <form onSubmit={submit} className="mt-6">
        <label htmlFor="request-name" className={LABEL}>Your name</label>
        <input id="request-name" required maxLength={80} autoComplete="name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className={FIELD} />
        <label htmlFor="request-email" className={`${LABEL} mt-5 block`}>Email</label>
        <input id="request-email" type="email" required maxLength={200} autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className={FIELD} />
        <label htmlFor="request-message" className={`${LABEL} mt-5 block`}>Your role or a message <span className="normal-case tracking-normal text-white/40">(optional)</span></label>
        <textarea id="request-message" rows={3} maxLength={1000} value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} placeholder="For example: sales agent, Westlands office" className={`${FIELD} resize-y`} />
        {/* Left empty by people; bots that fill every field are ignored. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor="request-website">Website</label>
          <input id="request-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(event) => setForm({ ...form, website: event.target.value })} />
        </div>
        <button type="submit" disabled={busy} className={BUTTON}>
          {busy ? "Sending" : "Send request"}
        </button>
      </form>
    </>
  );
}
