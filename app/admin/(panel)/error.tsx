"use client";

import { useEffect } from "react";
import { PiArrowClockwise, PiCloudWarning } from "react-icons/pi";

/** Any workspace page that fails to load. Nothing is lost; usually the database is waking up. */
export default function AdminError({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  useEffect(() => {
    console.error("Workspace page failed:", error);
  }, [error]);
  return (
    <div role="alert" className="mx-auto max-w-lg border border-white/10 bg-[#171232] px-6 py-14 text-center">
      <PiCloudWarning size={30} aria-hidden="true" className="mx-auto text-[#d8c07a]" />
      <h1 className="mt-3 font-serif text-2xl">This page could not load</h1>
      <p className="mt-2 text-sm leading-relaxed text-white/55">Nothing you saved was lost. The database may be waking up, or your connection dropped. Try again in a moment.</p>
      <button
        type="button"
        onClick={() => unstable_retry()}
        className="press mt-6 inline-flex min-h-11 items-center gap-2 border border-[#4f9d8f] bg-[#2e7d6f] px-6 text-[10px] font-bold uppercase tracking-[0.18em] text-[#f4faf8]"
      >
        <PiArrowClockwise size={14} aria-hidden="true" />
        Try again
      </button>
      {error.digest && <p className="mt-4 text-[10px] text-white/30">Reference {error.digest}</p>}
    </div>
  );
}
