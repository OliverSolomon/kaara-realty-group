import Link from "next/link";
import { checkToken } from "@/lib/auth/invites";
import SetPasswordForm from "./SetPasswordForm";

export const metadata = { title: "Set your password", referrer: "no-referrer" as const };
export const dynamic = "force-dynamic";

const REASONS = {
  invalid: { title: "This link doesn't work", body: "It may have been copied incompletely. Open the link from your email again, or ask the person who invited you for a new one." },
  used: { title: "This link was already used", body: "Each link works once. If you've set your password, sign in with it. If not, ask an admin on your team to send you a new link." },
  expired: { title: "This link has expired", body: "Links work for 72 hours, and a newer link replaces an older one. Ask an admin on your team to send you a new link." },
} as const;

/** Public: where an invite or reset link lands (lib/auth/invites.ts). */
export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const state = await checkToken(token).catch(() => ({ ok: false as const, reason: "invalid" as const }));
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm border border-white/10 bg-[#171232] p-6 sm:p-8">
        <p className="font-serif text-sm uppercase tracking-[0.24em]">
          Kaara <span className="text-white/50">&amp; Co</span>
        </p>
        {state.ok ? (
          <>
            <h1 className="mt-6 font-serif text-3xl">{state.purpose === "invite" ? "Set your password" : "Set a new password"}</h1>
            <p className="mt-2 text-sm text-white/60">Choose the password you’ll use to sign in to the Kaara workspace.</p>
            <SetPasswordForm token={token} email={state.email} />
          </>
        ) : (
          <>
            <h1 className="mt-6 font-serif text-3xl">{REASONS[state.reason].title}</h1>
            <p className="mt-3 text-sm leading-relaxed text-white/70">{REASONS[state.reason].body}</p>
            <Link href="/admin/login" className="press mt-6 inline-flex min-h-12 w-full items-center justify-center border border-[#4f9d8f] bg-[#2e7d6f] text-[10px] font-bold uppercase tracking-[0.22em] text-[#f4faf8] hover:bg-[#256257]">
              Go to sign in
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
