"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PiArrowSquareUp, PiCheckCircle, PiDesktop, PiDeviceMobile, PiDotsThreeVertical, PiPlusSquare } from "react-icons/pi";
import NotificationSettings, { type Prefs } from "./NotificationSettings";
import Sheet from "./Sheet";

type Platform = "ios-safari" | "ios-other" | "android" | "desktop";

function platform(): Platform {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && "ontouchend" in document);
  if (ios) return /CriOS|FxiOS|EdgiOS/.test(ua) ? "ios-other" : "ios-safari";
  return /Android/.test(ua) ? "android" : "desktop";
}

export const isStandalone = () =>
  typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

/** Install steps for each platform. Used by the welcome flow and the Account page. */
export function InstallPanel({ onInstalled }: { onInstalled?: () => void }) {
  const [kind, setKind] = useState<Platform>("desktop");
  const [ready, setReady] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const sync = () => { setKind(platform()); setReady(Boolean(window.__kaaraInstall)); setInstalled(isStandalone()); };
    const timer = setTimeout(sync, 0);
    window.addEventListener("kaara:installable", sync);
    return () => { clearTimeout(timer); window.removeEventListener("kaara:installable", sync); };
  }, []);

  async function install() {
    const prompt = window.__kaaraInstall;
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    window.__kaaraInstall = null;
    if (outcome === "accepted") { toast.success("Kaara is installed"); setInstalled(true); onInstalled?.(); }
  }

  if (installed) return <p className="flex items-center gap-2 text-sm text-[#7fd0c1]"><PiCheckCircle size={18} aria-hidden="true" /> Kaara is installed on this device.</p>;

  if (kind === "ios-safari") {
    return (
      <ol className="grid gap-3 text-sm">
        <li className="flex items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center bg-white/[0.06]"><PiArrowSquareUp size={18} aria-hidden="true" /></span>Tap <b>Share</b> in Safari&apos;s toolbar.</li>
        <li className="flex items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center bg-white/[0.06]"><PiPlusSquare size={18} aria-hidden="true" /></span>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li>
        <li className="flex items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center bg-white/[0.06]"><PiDeviceMobile size={18} aria-hidden="true" /></span>Open Kaara from your home screen. Sharing and notifications work from there.</li>
      </ol>
    );
  }
  if (kind === "ios-other") return <p className="text-sm leading-relaxed text-white/70">On iPhone, apps can only be added from Safari. Open this page in Safari, then tap Share and Add to Home Screen.</p>;

  return (
    <div className="grid gap-3">
      <p className="text-sm leading-relaxed text-white/70">
        {kind === "android" ? "Kaara opens like an app, shows up in your Share menu, and sends notifications." : "Kaara gets its own window and dock icon, and opens straight to your work."}
      </p>
      {ready ? (
        <button type="button" onClick={() => void install()} className="press inline-flex min-h-12 items-center justify-center gap-2 border border-[#4f9d8f] bg-[#2e7d6f] px-5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8]">
          {kind === "android" ? <PiDeviceMobile size={16} aria-hidden="true" /> : <PiDesktop size={16} aria-hidden="true" />} Install Kaara
        </button>
      ) : (
        <p className="flex items-start gap-2 text-xs leading-relaxed text-white/50">
          <PiDotsThreeVertical size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          {kind === "android" ? "Open your browser menu and choose Install app or Add to Home screen." : "Use the install icon at the right of the address bar, or the browser menu's Install Kaara option."}
        </p>
      )}
    </div>
  );
}

/**
 * Runs once per person after their first sign-in: offer to install, then ask about notifications.
 * Only rendered inside the signed-in workspace, so public visitors never see it.
 */
export default function WelcomeFlow({ show, kinds, defaults, prefs, permissions, name }: {
  show: boolean;
  kinds: Record<string, { label: string; summary: string; permission: string | null }>;
  defaults: Record<string, Record<"app" | "push" | "email", boolean>>;
  prefs: Prefs;
  permissions: string[];
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"install" | "notify">("install");

  useEffect(() => {
    if (!show) return;
    // Let the workspace settle first; never interrupt the very first paint.
    const timer = setTimeout(() => { setStep(isStandalone() ? "notify" : "install"); setOpen(true); }, 1800);
    return () => clearTimeout(timer);
  }, [show]);

  async function finish() {
    setOpen(false);
    await fetch("/api/admin/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "onboarded" }) }).catch(() => undefined);
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => { if (!next) void finish(); }}
      title={step === "install" ? `Welcome, ${name.split(" ")[0]}` : "Do you want notifications?"}
      description={step === "install" ? "Put Kaara on this device so it is one tap away." : "Choose what reaches you, and where. You can change this any time in Account."}
      footer={
        <div className="flex gap-2">
          {step === "install" ? (
            <>
              <button type="button" onClick={() => void finish()} className="press min-h-11 px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-white/55">Not now</button>
              <button type="button" onClick={() => setStep("notify")} className="press min-h-11 flex-1 border border-white/20 text-[10px] font-bold uppercase tracking-[0.14em]">Next: notifications</button>
            </>
          ) : (
            <button type="button" onClick={() => void finish()} className="press min-h-11 flex-1 border border-[#4f9d8f] bg-[#2e7d6f] text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8]">Done</button>
          )}
        </div>
      }
    >
      {step === "install" ? <InstallPanel onInstalled={() => setStep("notify")} /> : <NotificationSettings kinds={kinds} defaults={defaults} initial={prefs} permissions={permissions} compact />}
    </Sheet>
  );
}
