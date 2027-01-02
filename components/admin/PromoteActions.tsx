"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PiArrowSquareOut, PiLightning, PiMagnifyingGlass, PiMegaphone, PiShareNetwork } from "react-icons/pi";

type Access = { send: boolean; inspect: boolean; ads: boolean; posts: boolean };

const BUTTON = "press inline-flex min-h-11 items-center gap-2 border border-white/20 px-3 text-xs text-[#efebe3] hover:border-[#4f9d8f] disabled:opacity-40";

/**
 * "Get it seen": quick actions for a published listing or Market Insights article, wherever it is worked on (its
 * Indexing to-do, its editor). Send it to search engines now, see how Google sees it, promote it with Google Ads, or
 * share it on the connected social accounts. Links open the right workspace page already filled in. Only the actions
 * this person's access allows are shown.
 */
export default function PromoteActions({ type, id, url, onSent }: { type: "property" | "post"; id: string; url?: string | null; onSent?: () => void }) {
  const [access, setAccess] = useState<Access | null>(null);
  const [busy, setBusy] = useState<"send" | "inspect" | null>(null);
  const [google, setGoogle] = useState<{ text: string; link?: string } | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/admin/promote?view=access", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Access | null) => live && setAccess(data))
      .catch(() => live && setAccess(null));
    return () => {
      live = false;
    };
  }, []);

  async function send() {
    setBusy("send");
    try {
      const res = await fetch("/api/admin/promote", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "send", type, id }) });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || "Search engines did not accept it. Try again in a few minutes.");
      toast.success("Sent to Bing, ChatGPT search and the other IndexNow engines. Google reads it from the sitemap.");
      onSent?.();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function inspect() {
    if (!url) return;
    setBusy("inspect");
    try {
      const res = await fetch("/api/admin/search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "inspect", url }) });
      const data = (await res.json().catch(() => ({}))) as { data?: { coverageState?: string; verdict?: string; lastCrawlTime?: string; link?: string }; error?: string };
      if (!res.ok || data.error) throw new Error(data.error || "Google could not be asked just now.");
      const d = data.data ?? {};
      setGoogle({
        text: `${d.coverageState ?? d.verdict ?? "Unknown"}${d.lastCrawlTime ? ` · crawled ${new Date(d.lastCrawlTime).toLocaleDateString("en-GB")}` : ""}`,
        link: d.link,
      });
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (!access || !(access.send || access.inspect || access.ads || access.posts)) return null;
  const share = type === "property" ? `/admin/posts?listing=${encodeURIComponent(id)}` : `/admin/posts?insight=${encodeURIComponent(id)}`;
  const promote = `/admin/ads?promote=${type}:${encodeURIComponent(id)}`;

  return (
    <section className="border border-white/10 bg-[#171232] p-4" aria-label="Get it seen">
      <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-white/55">Get it seen</p>
      <div className="flex flex-wrap gap-2">
        {access.send && (
          <button type="button" className={BUTTON} disabled={busy !== null} onClick={() => void send()}>
            <PiLightning size={14} aria-hidden="true" /> {busy === "send" ? "Sending…" : "Send to search engines"}
          </button>
        )}
        {access.inspect && url && (
          <button type="button" className={BUTTON} disabled={busy !== null} onClick={() => void inspect()}>
            <PiMagnifyingGlass size={14} aria-hidden="true" /> {busy === "inspect" ? "Checking…" : "Check in Google"}
          </button>
        )}
        {access.ads && (
          <Link href={promote} className={BUTTON}>
            <PiMegaphone size={14} aria-hidden="true" /> Promote with Google Ads
          </Link>
        )}
        {access.posts && (
          <Link href={share} className={BUTTON}>
            <PiShareNetwork size={14} aria-hidden="true" /> Share on social
          </Link>
        )}
        {url && (
          <a href={url} target="_blank" rel="noopener" className={BUTTON}>
            <PiArrowSquareOut size={14} aria-hidden="true" /> View on the website
          </a>
        )}
      </div>
      {google && (
        <p className="mt-3 text-sm text-white/70">
          Google: {google.text}
          {google.link && (
            <>
              {" · "}
              <a href={google.link} target="_blank" rel="noopener" className="text-[#7fd0c1] underline underline-offset-2">
                Open in Search Console
              </a>
            </>
          )}
        </p>
      )}
    </section>
  );
}
