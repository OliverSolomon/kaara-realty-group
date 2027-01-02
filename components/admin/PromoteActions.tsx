"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PiArrowSquareOut, PiLightning, PiMagnifyingGlass, PiMegaphone, PiShareNetwork } from "react-icons/pi";
import { HelpTip, Tooltip } from "@/components/admin/Tooltip";
import GoogleVerdict, { type Inspection } from "@/components/admin/google/GoogleVerdict";

type Access = { send: boolean; inspect: boolean; ads: boolean; posts: boolean };

const HELP = {
  section: "Ways to get this page in front of more people: tell search engines about it, see whether it’s on Google, advertise it, or share it.",
  send: "Asks Bing to visit this page again now, instead of waiting. Bing also powers ChatGPT search and Copilot; Google finds changes on its own from the site list. This happens automatically whenever the page is published, so you only need it if a change isn’t showing up.",
  inspect: "Asks Google how it sees this page today: whether it’s in Google search and when Google last visited.",
  promote: "Opens Google Ads with this page filled in, to set up a paid ad for it.",
  share: "Opens Social posts with this page filled in, ready to share on the connected social accounts.",
  view: "Opens the page on the public website in a new tab.",
};
const NO_INSPECT = "Checking in Google needs Edit on SEO & Indexing.";

const BUTTON = "press inline-flex min-h-11 items-center gap-2 border border-white/20 px-3 text-xs text-[#efebe3] hover:border-[#4f9d8f] disabled:opacity-40";

/**
 * "Get it seen": quick actions for a published listing or Market Insights article, wherever it is worked on (its
 * Indexing to-do, its editor). Send it to search engines now, see how Google sees it, promote it with Google Ads, or
 * share it on the connected social accounts. Links open the right workspace page already filled in. Actions this
 * person's access does not allow are left out, except "Check in Google", which is shown disabled with the reason.
 */
export default function PromoteActions({ type, id, url, onSent }: { type: "property" | "post"; id: string; url?: string | null; onSent?: () => void }) {
  const [access, setAccess] = useState<Access | null>(null);
  const [busy, setBusy] = useState<"send" | "inspect" | null>(null);
  const [google, setGoogle] = useState<Inspection | null>(null);
  const [sentAt, setSentAt] = useState<string | null>(null);
  const noun = type === "property" ? "listing" : "article";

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
      if (!res.ok || !data.ok) throw new Error(data.error || "Bing didn’t accept the request just now. Nothing is lost; try again in a few minutes.");
      toast.success(`Bing has been asked to look at this ${noun} again.`, { description: "It usually updates within a day or two. Google picks up changes on its own." });
      setSentAt(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }));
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
      const data = (await res.json().catch(() => ({}))) as { data?: Inspection; error?: string };
      if (!res.ok || data.error) throw new Error(data.error || "Google could not be asked just now.");
      setGoogle(data.data ?? {});
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (!access || !(access.send || access.inspect || access.ads || access.posts)) return null;
  const noInspect = !access.inspect;
  const share = type === "property" ? `/admin/posts?listing=${encodeURIComponent(id)}` : `/admin/posts?insight=${encodeURIComponent(id)}`;
  const promote = `/admin/ads?promote=${type}:${encodeURIComponent(id)}`;

  return (
    <section className="border border-white/10 bg-[#171232] p-4" aria-label="Get it seen">
      <p className="mb-3 flex items-center gap-1 text-xs font-bold uppercase tracking-[0.12em] text-white/55">
        Get it seen <HelpTip label="get it seen">{HELP.section}</HelpTip>
      </p>
      <div className="flex flex-wrap gap-2">
        {access.send && (
          <Tooltip content={HELP.send}>
            <button type="button" className={BUTTON} disabled={busy !== null} onClick={() => void send()}>
              <PiLightning size={14} aria-hidden="true" /> {busy === "send" ? "Telling Bing…" : "Send to search engines"}
            </button>
          </Tooltip>
        )}
        {url &&
          (noInspect ? (
            <button type="button" className={BUTTON} disabled title={NO_INSPECT}>
              <PiMagnifyingGlass size={14} aria-hidden="true" /> Check in Google
            </button>
          ) : (
            <Tooltip content={HELP.inspect}>
              <button type="button" className={BUTTON} disabled={busy !== null} onClick={() => void inspect()}>
                <PiMagnifyingGlass size={14} aria-hidden="true" /> {busy === "inspect" ? "Asking Google…" : "Check in Google"}
              </button>
            </Tooltip>
          ))}
        {access.ads && (
          <Tooltip content={HELP.promote}>
            <Link href={promote} className={BUTTON}>
              <PiMegaphone size={14} aria-hidden="true" /> Promote with Google Ads
            </Link>
          </Tooltip>
        )}
        {access.posts && (
          <Tooltip content={HELP.share}>
            <Link href={share} className={BUTTON}>
              <PiShareNetwork size={14} aria-hidden="true" /> Share on social
            </Link>
          </Tooltip>
        )}
        {url && (
          <Tooltip content={HELP.view}>
            <a href={url} target="_blank" rel="noopener" className={BUTTON}>
              <PiArrowSquareOut size={14} aria-hidden="true" /> View on the website
            </a>
          </Tooltip>
        )}
      </div>
      {url && noInspect && <p className="mt-2 text-xs text-white/50">“Check in Google” needs Edit on SEO & Indexing.</p>}
      {sentAt && <p className="mt-2 text-xs text-white/50">Bing told · today at {sentAt}. It usually updates within a day or two.</p>}
      {google && <GoogleVerdict data={google} />}
    </section>
  );
}
