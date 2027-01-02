"use client";

import { useState } from "react";
import { PiEye, PiEyeSlash } from "react-icons/pi";
import { MIN_PASSWORD_LENGTH, passwordProblem } from "@/lib/auth/passwords";

const LABEL = "text-[10px] font-bold uppercase tracking-[0.22em] text-white/55";
const FIELD = "mt-2 w-full border border-white/15 bg-transparent px-4 py-3 text-sm text-[#efebe3] outline-none focus:border-[#4f9d8f]";
const BUTTON =
  "press mt-6 min-h-12 w-full border border-[#4f9d8f] bg-[#2e7d6f] text-[10px] font-bold uppercase tracking-[0.22em] text-[#f4faf8] hover:bg-[#256257] disabled:opacity-60";

export default function SetPasswordForm({ token, email }: { token: string; email: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const problem = password ? passwordProblem(password) : null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const issue = passwordProblem(password) ?? (password !== confirm ? "The two passwords don't match." : null);
    if (issue) {
      setError(issue);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/staff-access/set-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const body = (await response.json().catch(() => ({}))) as { email?: string; error?: string };
      if (!response.ok || !body.email) throw new Error(body.error || "Your password could not be set. Please try again.");
      window.location.assign(`/admin/login?${new URLSearchParams({ email: body.email, set: "1" })}`);
    } catch (failure) {
      setBusy(false);
      setError(failure instanceof Error ? failure.message : "Your password could not be set. Please try again.");
    }
  }

  return (
    <>
      {error && (
        <p role="alert" className="mt-5 border border-[#f0a08a]/40 bg-[#f0a08a]/10 p-3 text-sm text-[#f0a08a]">
          {error}
        </p>
      )}
      <form onSubmit={submit} className="mt-6">
        <label htmlFor="set-email" className={LABEL}>Work email</label>
        <input id="set-email" type="email" readOnly value={email} autoComplete="username" className={`${FIELD} text-white/70`} />
        <label htmlFor="set-password" className={`${LABEL} mt-5 block`}>New password</label>
        <div className="relative">
          <input
            id="set-password"
            type={visible ? "text" : "password"}
            required
            autoFocus
            minLength={MIN_PASSWORD_LENGTH}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-describedby="set-password-rule"
            className={`${FIELD} pr-12`}
          />
          <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide password" : "Show password"} className="absolute right-1 top-[calc(50%+4px)] flex h-10 w-10 -translate-y-1/2 items-center justify-center text-white/55 hover:text-white">
            {visible ? <PiEyeSlash size={17} /> : <PiEye size={17} />}
          </button>
        </div>
        <p id="set-password-rule" className={`mt-1.5 text-xs ${problem ? "text-[#f0a08a]" : "text-white/55"}`}>{problem ?? `At least ${MIN_PASSWORD_LENGTH} characters.`}</p>
        <label htmlFor="set-confirm" className={`${LABEL} mt-5 block`}>Type it again</label>
        <input
          id="set-confirm"
          type={visible ? "text" : "password"}
          required
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          className={FIELD}
        />
        <button type="submit" disabled={busy} className={BUTTON}>
          {busy ? "Saving" : "Set password"}
        </button>
      </form>
    </>
  );
}
