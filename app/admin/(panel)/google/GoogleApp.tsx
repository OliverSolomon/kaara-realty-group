"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { PiArrowLeft, PiArrowsClockwise, PiCheckCircle, PiCopy, PiUploadSimple, PiWarningCircle } from "react-icons/pi";
import Select from "@/components/admin/Select";
import type { GoogleStatus } from "@/lib/google/settings";
import { Card, FIELD, LABEL, Notice, PageHead, Pill, PRIMARY, SECONDARY, api } from "@/components/admin/google/ui";

type Check = { ok: boolean; detail: string };
type TestResult = { account: Check; searchConsole: Check; analytics: Check; ads: Check; sites: string[]; customers: string[] };

export default function GoogleApp({ initial, canManage }: { initial: GoogleStatus; canManage: { search: boolean; ads: boolean } }) {
  const [status, setStatus] = useState(initial);
  const [form, setForm] = useState({
    searchConsoleSite: initial.searchConsoleSite ?? "",
    ga4PropertyId: initial.ga4PropertyId ?? "",
    adsDeveloperToken: "",
    adsCustomerId: initial.adsCustomerId ?? "",
    adsLoginCustomerId: initial.adsLoginCustomerId ?? "",
    adsApiVersion: initial.adsApiVersion,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [test, setTest] = useState<TestResult | null>(null);
  const manageAny = canManage.search || canManage.ads;

  const save = async (fields: Record<string, unknown>, label: string) => {
    setBusy(label);
    setNotice(null);
    try {
      const data = await api<{ status: GoogleStatus }>("/api/admin/google", { method: "PUT", json: fields });
      setStatus(data.status);
      setForm((f) => ({ ...f, adsDeveloperToken: "" }));
      setNotice({ tone: "ok", text: "Saved." });
    } catch (error) {
      setNotice({ tone: "error", text: (error as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const runTest = async () => {
    setBusy("test");
    try {
      setTest(await api<TestResult>("/api/admin/google/test", { json: {} }));
    } catch (error) {
      setNotice({ tone: "error", text: (error as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const uploadKey = async (file: File | undefined) => {
    if (!file) return;
    await save({ serviceAccountKey: await file.text() }, "key");
  };

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const pick = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <div className="max-w-3xl pb-16">
      <Link href="/admin/integrations" className="mb-3 inline-flex min-h-10 items-center gap-1.5 text-sm text-[#7fd0c1] hover:underline">
        <PiArrowLeft size={14} aria-hidden="true" /> Integrations
      </Link>
      <PageHead
        title="Google"
        lead="One connection for Search Console, Analytics and Google Ads, through a Google Cloud service account. Nothing needs to be set anywhere else."
        actions={
          <button type="button" className={SECONDARY} onClick={() => void runTest()} disabled={busy === "test"}>
            <PiArrowsClockwise size={15} aria-hidden="true" /> {busy === "test" ? "Testing" : "Test connection"}
          </button>
        }
      />
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      {!manageAny && <Notice>You can see this connection. Changing it needs Manage on Search or Google Ads.</Notice>}

      {test && (
        <Card title="Connection test">
          <ul className="grid gap-2 text-sm">
            {(
              [
                ["Service account", test.account],
                ["Search Console", test.searchConsole],
                ["Analytics", test.analytics],
                ["Google Ads", test.ads],
              ] as const
            ).map(([label, c]) => (
              <li key={label} className="flex items-start gap-2">
                {c.ok ? <PiCheckCircle className="mt-0.5 shrink-0 text-[#7fd0c1]" size={18} aria-label="Working" /> : <PiWarningCircle className="mt-0.5 shrink-0 text-[#f0a08a]" size={18} aria-label="Not working" />}
                <span>
                  <strong className="font-semibold">{label}:</strong> {c.detail}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* 1. The service account */}
      <Card title="1 · Service account" aside={status.ready.account ? <Pill tone="good">Connected</Pill> : <Pill tone="warn">Not connected</Pill>}>
        {status.serviceAccountEmail ? (
          <div className="grid gap-4">
            <div>
              <p className={LABEL}>The workspace connects to Google as</p>
              <div className="mt-1.5 flex min-w-0 items-center gap-2">
                <code className="min-w-0 flex-1 break-all border border-white/10 bg-white/[0.03] px-3 py-2 text-sm">{status.serviceAccountEmail}</code>
                <button
                  type="button"
                  aria-label="Copy the service account email"
                  className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/20"
                  onClick={() => void navigator.clipboard.writeText(status.serviceAccountEmail!).then(() => toast.success("Email copied"), () => toast.error("Copy is blocked here"))}
                >
                  <PiCopy size={16} />
                </button>
              </div>
            </div>
            <div>
              <p className="text-sm font-semibold">Give it access, once</p>
              <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-white/75">
                <li>
                  <strong className="font-semibold">Search Console:</strong> open search.google.com/search-console, choose the kaararealtygroup.com property, then Settings → Users and permissions → Add user. Paste the email above and choose <em>Full</em>.
                </li>
                <li>
                  <strong className="font-semibold">Analytics:</strong> open analytics.google.com, then Admin → Property access management → + → Add users. Paste the email above, choose the <em>Viewer</em> role, and untick “Notify new users by email”.
                </li>
                <li>
                  <strong className="font-semibold">Google Ads</strong> (when you use it): Admin → Access and security → + , paste the email and choose <em>Standard</em>.
                </li>
                <li>Press <em>Test connection</em> above to check.</li>
              </ol>
            </div>
          </div>
        ) : (
          <p className="text-sm text-white/60">Upload the JSON key of a Google Cloud service account (Google Cloud Console → IAM &amp; Admin → Service accounts → Keys → Add key → JSON). Its email then appears here with the steps to give it access.</p>
        )}
        {manageAny && (
          <label className={`${SECONDARY} mt-4 cursor-pointer justify-self-start`}>
            <PiUploadSimple size={15} aria-hidden="true" /> {busy === "key" ? "Uploading" : status.serviceAccountEmail ? "Replace key" : "Upload key file"}
            <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => void uploadKey(e.target.files?.[0])} />
          </label>
        )}
      </Card>

      {/* 2. Search Console and Analytics */}
      <Card title="2 · Search Console and Analytics" aside={status.ready.searchConsole ? <Pill tone="good">Ready</Pill> : <Pill tone="warn">Not set</Pill>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1">
            <span className={LABEL}>Search Console property</span>
            {test?.sites.length ? (
              <Select value={form.searchConsoleSite} onChange={pick("searchConsoleSite")} disabled={!canManage.search} label="Search Console property" placeholder="Choose…" options={test.sites.map((s) => ({ value: s, label: s }))} />
            ) : (
              <input className={FIELD} value={form.searchConsoleSite} onChange={set("searchConsoleSite")} disabled={!canManage.search} placeholder="sc-domain:kaararealtygroup.com" />
            )}
          </label>
          <label className="grid gap-1">
            <span className={LABEL}>Analytics property ID</span>
            <input className={FIELD} inputMode="numeric" value={form.ga4PropertyId} onChange={set("ga4PropertyId")} disabled={!canManage.search} placeholder="Digits, from Analytics → Admin → Property details" />
          </label>
        </div>
        {canManage.search ? (
          <button type="button" className={`${PRIMARY} mt-3`} disabled={busy !== null} onClick={() => void save({ searchConsoleSite: form.searchConsoleSite, ga4PropertyId: form.ga4PropertyId }, "search")}>
            {busy === "search" ? "Saving" : "Save"}
          </button>
        ) : (
          <p className="mt-2 text-xs text-white/50">Changing these needs Manage on Search.</p>
        )}
      </Card>

      {/* 3. Google Ads */}
      <Card title="3 · Google Ads" aside={status.ready.ads ? <Pill tone="good">Ready</Pill> : <Pill tone="warn">Not set</Pill>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1">
            <span className={LABEL}>Developer token {status.adsDeveloperTokenSet && <Pill>Saved</Pill>}</span>
            <input className={FIELD} type="password" value={form.adsDeveloperToken} onChange={set("adsDeveloperToken")} disabled={!canManage.ads} placeholder={status.adsDeveloperTokenSet ? "Leave empty to keep" : "From Google Cloud → Google Ads API"} autoComplete="new-password" />
          </label>
          <label className="grid gap-1">
            <span className={LABEL}>Ads account (customer ID)</span>
            {test?.customers.length ? (
              <Select value={form.adsCustomerId} onChange={pick("adsCustomerId")} disabled={!canManage.ads} label="Ads account" placeholder="Choose…" options={test.customers.map((c) => ({ value: c, label: c.replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3") }))} />
            ) : (
              <input className={FIELD} inputMode="numeric" value={form.adsCustomerId} onChange={set("adsCustomerId")} disabled={!canManage.ads} placeholder="123-456-7890" />
            )}
          </label>
          <label className="grid gap-1">
            <span className={LABEL}>Manager account ID (optional)</span>
            <input className={FIELD} inputMode="numeric" value={form.adsLoginCustomerId} onChange={set("adsLoginCustomerId")} disabled={!canManage.ads} placeholder="Only if access is through an MCC" />
          </label>
          <label className="grid gap-1">
            <span className={LABEL}>API version</span>
            <input className={FIELD} value={form.adsApiVersion} onChange={set("adsApiVersion")} disabled={!canManage.ads} placeholder="v26" />
          </label>
        </div>
        {canManage.ads ? (
          <button
            type="button"
            className={`${PRIMARY} mt-3`}
            disabled={busy !== null}
            onClick={() => void save({ adsCustomerId: form.adsCustomerId, adsLoginCustomerId: form.adsLoginCustomerId, adsApiVersion: form.adsApiVersion, ...(form.adsDeveloperToken ? { adsDeveloperToken: form.adsDeveloperToken } : {}) }, "ads")}
          >
            {busy === "ads" ? "Saving" : "Save"}
          </button>
        ) : (
          <p className="mt-2 text-xs text-white/50">Changing these needs Manage on Google Ads.</p>
        )}
      </Card>

      <Card title="Setting it up for the first time">
        <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-white/75">
          <li>In Google Cloud Console, create a project and enable the Google Search Console API, Google Analytics Data API and Google Ads API.</li>
          <li>Create a service account in that project, add a JSON key, upload it in step 1, and give its email access as step 1 describes.</li>
          <li>In Google Cloud Console → Google Ads API, apply for Basic access to get the developer token (reviewed within minutes after brand verification). Paste it in step 3.</li>
          <li>Press <em>Test connection</em>, then choose the Search Console property and the Ads account from the lists it finds.</li>
        </ol>
        {status.updatedAt && (
          <p className="mt-3 text-xs text-white/45">
            Last changed {new Date(status.updatedAt).toLocaleString("en-GB")}
            {status.updatedBy ? ` by ${status.updatedBy}` : ""}.
          </p>
        )}
      </Card>
    </div>
  );
}
