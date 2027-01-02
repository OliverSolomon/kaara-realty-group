"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  PiArrowRight,
  PiArrowSquareOut,
  PiChartLineUp,
  PiCheckCircle,
  PiCircleDashed,
  PiCloud,
  PiCopy,
  PiEnvelopeSimple,
  PiGoogleLogo,
  PiLightning,
  PiLockSimple,
  PiPaperPlaneTilt,
  PiShareNetwork,
  PiWarningCircle,
  PiWhatsappLogo,
} from "react-icons/pi";
import { FIELD, PageHead, PRIMARY, SECONDARY } from "@/components/admin/google/ui";
import type { IntegrationField, IntegrationGroup } from "@/lib/integrations/secrets";

export type IntegrationsData = {
  google: { account: string | null; ready: { account: boolean; searchConsole: boolean; analytics: boolean; ads: boolean } };
  tracking: { gtm: string; ga4Property: string | null };
  whatsapp: IntegrationField[];
  email: IntegrationField[];
  mailboxes: string[];
  social: { channel: string; account: string | null }[];
  indexNow: boolean;
  media: { cdn: boolean; uploads: boolean };
  webhookUrl: string;
  can: { google: boolean; googleView: boolean; search: boolean; whatsapp: boolean; email: boolean; mail: boolean; posts: boolean; content: boolean };
};

type State = "ok" | "partial" | "off" | "error";

/** Muted tints on the dark panel: green working, red set up but failing, amber not set up (or only partly). */
const AMBER = { card: { background: "#221d30", borderColor: "rgba(214,178,102,0.28)", borderLeft: "4px solid #c9a35a" }, bubble: "bg-[#c9a35a]/18 text-[#e3c888]", text: "text-[#e3c888]", pill: "bg-[#c9a35a]/18 text-[#ecd59e]" };
const TONE: Record<State, { card: React.CSSProperties; bubble: string; text: string; pill: string; label: string }> = {
  ok: { card: { background: "#15222f", borderColor: "rgba(111,190,170,0.28)", borderLeft: "4px solid #5fae9a" }, bubble: "bg-[#5fae9a]/20 text-[#8fd6c4]", text: "text-[#8fd6c4]", pill: "bg-[#5fae9a]/20 text-[#a6e2d3]", label: "Working" },
  error: { card: { background: "#26162a", borderColor: "rgba(214,124,110,0.3)", borderLeft: "4px solid #cf7a6a" }, bubble: "bg-[#cf7a6a]/20 text-[#f0a899]", text: "text-[#f0a899]", pill: "bg-[#cf7a6a]/20 text-[#f5bcb0]", label: "Not working" },
  partial: { ...AMBER, label: "Partly set up" },
  off: { ...AMBER, label: "Not set up yet" },
};

function Card({ icon: Icon, title, summary, state, status, action, children }: {
  icon: typeof PiGoogleLogo;
  title: string;
  summary: string;
  state: State;
  status: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const tone = TONE[state];
  const StatusIcon = state === "ok" ? PiCheckCircle : state === "error" ? PiWarningCircle : PiCircleDashed;
  return (
    <section className="flex min-w-0 flex-col border p-5" style={tone.card}>
      <div className="flex items-start gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${tone.bubble}`}>
          <Icon size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{title}</h2>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${tone.pill}`}>{tone.label}</span>
          </div>
          <p className="mt-0.5 text-sm text-white/70">{summary}</p>
          <p className={`mt-2 flex items-start gap-1.5 break-words text-sm ${tone.text}`}>
            <StatusIcon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0">{status}</span>
          </p>
        </div>
      </div>
      {children}
      {action && <div className="mt-4 flex flex-wrap gap-2">{action}</div>}
    </section>
  );
}

function Go({ href, children, external = false }: { href: string; children: React.ReactNode; external?: boolean }) {
  if (external) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={SECONDARY}>
        {children} <PiArrowSquareOut size={14} aria-hidden="true" />
      </a>
    );
  }
  return (
    <Link href={href} className={SECONDARY}>
      {children} <PiArrowRight size={14} aria-hidden="true" />
    </Link>
  );
}

/** Edits one group of keys. Secrets are write-only: the form shows whether they are set, never their values. */
function KeysForm({ group, fields, canEdit, needs, extra }: { group: IntegrationGroup; fields: IntegrationField[]; canEdit: boolean; needs: string; extra?: React.ReactNode }) {
  const blank = (list: IntegrationField[]) => Object.fromEntries(list.map((field) => [field.name, field.secret ? "" : field.value ?? ""]));
  const [list, setList] = useState(fields);
  const [values, setValues] = useState<Record<string, string>>(() => blank(fields));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      // An empty secret box means "keep the saved value".
      const changed = Object.fromEntries(Object.entries(values).filter(([name, value]) => !(list.find((field) => field.name === name)?.secret && value === "")));
      const response = await fetch("/api/admin/integrations", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ group, values: changed }) });
      const data = (await response.json().catch(() => ({}))) as { fields?: IntegrationField[]; error?: string };
      if (!response.ok || !data.fields) throw new Error(data.error || "Not saved.");
      setList(data.fields);
      setValues(blank(data.fields));
      toast.success("Saved");
      setOpen(false);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 border-t border-white/10 pt-3">
      <button type="button" className="inline-flex min-h-10 items-center text-sm font-semibold text-[#7fd0c1] underline-offset-4 hover:underline" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? "Hide settings" : canEdit ? "Settings" : "Details"}
      </button>
      {open && (
        <div className="mt-2 grid gap-4">
          {extra}
          {list.map((field) => (
            <label key={field.name} className="grid gap-1.5">
              <span className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium text-white/85">
                {field.label}
                {field.set && <span className="text-xs font-normal text-[#7fd0c1]">{field.secret ? "saved" : "set"}{field.source === "environment" ? " in the hosting settings" : ""}</span>}
              </span>
              <input
                className={FIELD}
                type={field.secret ? "password" : "text"}
                autoComplete="off"
                spellCheck={false}
                disabled={!canEdit}
                value={values[field.name] ?? ""}
                placeholder={field.secret && field.set ? "Leave empty to keep" : field.fallback ?? ""}
                onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}
              />
              <span className="text-xs text-white/65">{field.hint}</span>
            </label>
          ))}
          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={PRIMARY} disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button>
              <button type="button" className={SECONDARY} onClick={() => setOpen(false)}>Cancel</button>
            </div>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-white/65"><PiLockSimple size={14} aria-hidden="true" /> {needs}</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function IntegrationsApp({ data }: { data: IntegrationsData }) {
  const g = data.google.ready;
  // Ask Google once whether the connection really works, so a refused connection shows red instead of green.
  const [googleCheck, setGoogleCheck] = useState<{ ok: boolean; problems: string[] } | null>(null);
  useEffect(() => {
    if (!g.account || !data.can.googleView) return;
    let live = true;
    fetch("/api/admin/google/test", { method: "POST" })
      .then((response) => (response.ok ? response.json() : null))
      .then((result: Record<string, { ok: boolean; detail: string }> | null) => {
        if (!live || !result) return;
        const problems = (["searchConsole", "analytics"] as const)
          .filter((key) => result[key] && !result[key].ok && (key === "searchConsole" ? g.searchConsole : g.analytics))
          .map((key) => (key === "searchConsole" ? "Search Console" : "Analytics"));
        setGoogleCheck({ ok: problems.length === 0, problems });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [g.account, g.searchConsole, g.analytics, data.can.googleView]);
  const googleParts = [g.searchConsole && "Search Console", g.analytics && "Analytics", g.ads && "Google Ads"].filter(Boolean) as string[];
  const waSet = data.whatsapp.filter((field) => field.set).length;
  const token = data.email.find((field) => field.name === "MAILTRAP_API_KEY");
  const sender = data.email.find((field) => field.name === "ENQUIRY_FROM_EMAIL");
  const senderAddress = sender?.value || sender?.fallback;

  return (
    <div className="max-w-5xl pb-16">
      <PageHead
        title="Integrations"
        lead="Everything the workspace connects to, in one place. Green is working, red is set up but failing, amber is not set up yet or only partly. Open a card to set it up or change the account it uses."
      />

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <Card
          icon={PiGoogleLogo}
          title="Google"
          summary="Search Console, Analytics and Google Ads, through one Google account you can switch at any time."
          state={googleCheck && !googleCheck.ok ? "error" : g.account && googleParts.length === 3 ? "ok" : g.account ? "partial" : "off"}
          status={
            googleCheck && !googleCheck.ok
              ? `Google refused ${googleCheck.problems.join(" and ")}. Open the card to see why.`
              : g.account
                ? `${data.google.account ?? "Connected"} · ${googleParts.length ? googleParts.join(", ") : "choose the properties to use"}${googleParts.length && googleParts.length < 3 ? ` · ${["Search Console", "Analytics", "Google Ads"].filter((part) => !googleParts.includes(part)).join(", ")} not set up` : ""}`
                : "Not connected"
          }
          action={data.can.googleView && <Go href="/admin/google">{data.can.google ? "Set up Google" : "View connection"}</Go>}
        />

        <Card
          icon={PiChartLineUp}
          title="Website tracking"
          summary="The Google Tag Manager container on every public page. The Analytics and Google Ads tags that count visits and leads live inside it."
          state={data.tracking.ga4Property ? "ok" : "partial"}
          status={`Tag Manager ${data.tracking.gtm}${data.tracking.ga4Property ? ` · reports from Analytics property ${data.tracking.ga4Property}` : " · no Analytics property chosen for reports yet"}`}
          action={<Go href="https://tagmanager.google.com/" external>Open Tag Manager</Go>}
        />

        <Card
          icon={PiWhatsappLogo}
          title="WhatsApp Business"
          summary="Reply to leads from the workspace, and receive new WhatsApp messages as leads."
          state={waSet === data.whatsapp.length ? "ok" : waSet ? "partial" : "off"}
          status={waSet === data.whatsapp.length ? "Connected" : `${waSet} of ${data.whatsapp.length} settings`}
        >
          <KeysForm
            group="whatsapp"
            fields={data.whatsapp}
            canEdit={data.can.whatsapp}
            needs="Changing these needs an admin or super admin with WhatsApp access."
            extra={
              <div className="grid gap-1.5">
                <span className="text-sm font-medium text-white/85">Webhook address for Meta</span>
                <div className="flex min-w-0 gap-2">
                  <code className="flex min-h-11 min-w-0 flex-1 items-center truncate border border-white/15 px-3 text-sm text-white/85">{data.webhookUrl}</code>
                  <button type="button" className={SECONDARY} aria-label="Copy webhook address" onClick={() => void navigator.clipboard.writeText(data.webhookUrl).then(() => toast.success("Copied"), () => toast.error("Copy is blocked here"))}>
                    <PiCopy size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            }
          />
        </Card>

        <Card
          icon={PiPaperPlaneTilt}
          title="Email sending"
          summary="Website enquiry and newsletter emails, and workspace notifications, sent through Mailtrap."
          state={token?.set ? "ok" : "off"}
          status={token?.set ? `Sending from ${senderAddress}` : "Not sending yet: add a Mailtrap token"}
        >
          <KeysForm
            group="email"
            fields={data.email}
            canEdit={data.can.email}
            needs="Changing these needs an admin or super admin."
            extra={
              <p className="text-sm text-white/70">
                Enquiries are emailed to the addresses in{" "}
                {data.can.content ? <Link href="/admin/content/contactSettings/contactSettings" className="text-[#7fd0c1] underline underline-offset-2">Content → Contact details</Link> : "Content → Contact details"}.
              </p>
            }
          />
        </Card>

        <Card
          icon={PiEnvelopeSimple}
          title="Mailboxes"
          summary="Shared inboxes (Gmail, Outlook or any IMAP mailbox), read and answered in Mail."
          state={data.mailboxes.length ? "ok" : "off"}
          status={data.mailboxes.length ? data.mailboxes.join(", ") : "No mailbox connected"}
          action={data.can.mail && <Go href="/admin/mail">Manage mailboxes</Go>}
        />

        <Card
          icon={PiShareNetwork}
          title="Social accounts"
          summary="Instagram, Facebook, LinkedIn, X and TikTok, for publishing and scheduling from Posts."
          state={data.social.length ? "ok" : "off"}
          status={data.social.length ? data.social.map((item) => (item.account ? `${item.channel} (${item.account})` : item.channel)).join(", ") : "None connected"}
          action={data.can.posts && <Go href="/admin/posts">Manage accounts</Go>}
        />

        <Card
          icon={PiLightning}
          title="Instant indexing (IndexNow)"
          summary="Tells Bing, which also feeds ChatGPT search and Copilot, the moment a listing or article is published."
          state={data.indexNow ? "ok" : "off"}
          status={data.indexNow ? "On: every publish is sent automatically" : "Off: needs INDEXNOW_KEY in the hosting settings"}
          action={data.can.search && <Go href="/admin/search?tab=indexing">See indexing</Go>}
        />

        <Card
          icon={PiCloud}
          title="Photo and video delivery"
          summary="Serves listing photos, videos and shared files quickly from servers near each visitor."
          state={data.media.cdn && data.media.uploads ? "ok" : data.media.cdn ? "partial" : "off"}
          status={data.media.cdn ? (data.media.uploads ? "On, with direct uploads" : "On; direct uploads are not set up") : "Off: media loads straight from the content store"}
        />
      </div>

      <p className="mt-6 text-sm text-white/65">
        Keys saved here are encrypted and never shown again. Anything left empty uses the value in the hosting settings, if there is one.
      </p>
    </div>
  );
}
