"use client";

import { useCallback, useEffect, useState } from "react";
import { PiArrowSquareOut, PiArrowsClockwise, PiLightning, PiMagnifyingGlass, PiPaperPlaneTilt } from "react-icons/pi";
import type { GoogleStatus } from "@/lib/google/settings";
import type { SeoHealthReport } from "@/lib/seoHealth";
import { Card, NotConnected, Notice, PageHead, Pill, PRIMARY, SECONDARY, Spark, Stat, Tabs, api, n0, pct } from "@/components/admin/google/ui";

type Result<T> = { data?: T; error?: string; notConnected?: boolean };
type Row = { keys: string[]; clicks: number; impressions: number; ctr: number; position: number };
type Perf = { startDate: string; endDate: string; rows: Row[] };
type Overview = {
  status: GoogleStatus;
  trend: Result<Perf>;
  queries: Result<Perf>;
  pages: Result<Perf>;
  analytics: Result<{ channels: { dims: string[]; values: number[] }[]; landing: { dims: string[]; values: number[] }[] }>;
};
type Sitemap = { path: string; lastSubmitted?: string; lastDownloaded?: string; isPending?: boolean; errors?: string; warnings?: string; contents?: { type: string; submitted?: string; indexed?: string }[] };
type Indexing = { status: GoogleStatus; sitemaps: Result<Sitemap[]>; listings: { title: string; ref: string; url: string; updatedAt: string | null }[]; sitemapUrl: string; indexNow: boolean };
type Inspection = { verdict?: string; coverageState?: string; lastCrawlTime?: string; googleCanonical?: string; link?: string };
type Run = { id: string; checked_at: string; ok: boolean; trigger: string; report: SeoHealthReport & { indexNow?: { ok: boolean; submitted: number; recent?: number } } };

type Tab = "overview" | "indexing" | "health";

export default function SearchApp({ canEdit, canManage, initialTab }: { canEdit: boolean; canManage: boolean; initialTab: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [days, setDays] = useState(28);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [indexing, setIndexing] = useState<Indexing | null>(null);
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [inspections, setInspections] = useState<Record<string, Result<Inspection> | "loading">>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  /** Fetches the open tab and hands back what to store, so the effect below only sets state once the data is in. */
  const fetchTab = useCallback(async (): Promise<() => void> => {
    try {
      if (tab === "overview") {
        const data = await api<Overview>(`/api/admin/search?view=overview&days=${days}`);
        return () => setOverview(data);
      }
      if (tab === "indexing") {
        const data = await api<Indexing>("/api/admin/search?view=indexing");
        return () => setIndexing(data);
      }
      const data = await api<{ runs?: Run[] }>("/api/admin/search?view=health");
      return () => setRuns(data.runs ?? []);
    } catch (error) {
      return () => setNotice({ tone: "error", text: (error as Error).message });
    }
  }, [tab, days]);
  const load = useCallback(() => fetchTab().then((apply) => apply()), [fetchTab]);

  useEffect(() => {
    let live = true;
    fetchTab().then((apply) => live && apply());
    return () => {
      live = false;
    };
  }, [fetchTab]);

  const act = async (label: string, body: Record<string, unknown>, done?: (data: unknown) => void) => {
    setBusy(label);
    setNotice(null);
    try {
      const data = await api<Record<string, unknown>>("/api/admin/search", { json: body });
      if (typeof data.error === "string") setNotice({ tone: "error", text: data.error });
      else done?.(data);
    } catch (error) {
      setNotice({ tone: "error", text: (error as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const inspect = (url: string) => {
    setInspections((m) => ({ ...m, [url]: "loading" }));
    void api<Result<Inspection>>("/api/admin/search", { json: { action: "inspect", url } }).then(
      (r) => setInspections((m) => ({ ...m, [url]: r })),
      (e) => setInspections((m) => ({ ...m, [url]: { error: (e as Error).message } })),
    );
  };

  const totals = (rows: Row[] = []) => {
    const clicks = rows.reduce((a, r) => a + r.clicks, 0);
    const impressions = rows.reduce((a, r) => a + r.impressions, 0);
    const position = impressions ? rows.reduce((a, r) => a + r.position * r.impressions, 0) / impressions : 0;
    return { clicks, impressions, ctr: impressions ? clicks / impressions : 0, position };
  };

  return (
    <div className="max-w-5xl pb-16">
      <PageHead
        title="Search"
        lead="How the website does on Google, whether new listings are being found, and the daily check that search engines and AI assistants can read every page."
        actions={
          <button type="button" className={SECONDARY} onClick={() => void load()}>
            <PiArrowsClockwise size={15} aria-hidden="true" /> Refresh
          </button>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { id: "overview", label: "Performance" },
          { id: "indexing", label: "Indexing" },
          { id: "health", label: "Crawl health" },
        ]}
      />
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      {tab === "overview" && (
        <>
          <div className="mt-4 flex gap-2" role="group" aria-label="Period">
            {[7, 28, 90].map((d) => (
              <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={`min-h-10 px-3 text-xs ${days === d ? "bg-[#2e7d6f] text-white" : "border border-white/15 text-white/60"}`}>
                {d} days
              </button>
            ))}
          </div>
          {!overview ? (
            <p className="mt-6 text-sm text-white/50">Loading…</p>
          ) : overview.trend.error ? (
            overview.trend.notConnected ? <NotConnected message={overview.trend.error} canFix={canManage} /> : <Notice tone="error">{overview.trend.error}</Notice>
          ) : (
            <>
              {(() => {
                const t = totals(overview.trend.data?.rows);
                return (
                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Stat label="Clicks" value={n0(t.clicks)} />
                    <Stat label="Impressions" value={n0(t.impressions)} />
                    <Stat label="Click rate" value={pct(t.ctr)} />
                    <Stat label="Average position" value={t.position ? t.position.toFixed(1) : "–"} />
                  </div>
                );
              })()}
              <Card title={`Clicks from Google · ${overview.trend.data?.startDate} to ${overview.trend.data?.endDate}`}>
                <Spark label="Clicks per day" points={(overview.trend.data?.rows ?? []).map((r) => ({ x: r.keys[0], y: r.clicks }))} />
              </Card>
              <div className="grid gap-x-5 lg:grid-cols-2">
                <Card title="What people searched">
                  <Table rows={overview.queries.data?.rows ?? []} label="Search" />
                </Card>
                <Card title="Pages they landed on">
                  <Table rows={overview.pages.data?.rows ?? []} label="Page" url />
                </Card>
              </div>
              <Card title="Visits and enquiries (Analytics)">
                {overview.analytics.error ? (
                  overview.analytics.notConnected ? <NotConnected message={overview.analytics.error} canFix={canManage} /> : <Notice tone="error">{overview.analytics.error}</Notice>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[420px] text-sm">
                      <thead>
                        <tr className="text-left text-[10px] uppercase tracking-[0.12em] text-white/45">
                          <th className="py-2">Channel</th>
                          <th className="py-2 text-right">Visits</th>
                          <th className="py-2 text-right">People</th>
                          <th className="py-2 text-right">Enquiries</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {(overview.analytics.data?.channels ?? []).map((r) => (
                          <tr key={r.dims[0]}>
                            <td className="py-2">{r.dims[0]}</td>
                            <td className="py-2 text-right tabular-nums">{n0(r.values[0])}</td>
                            <td className="py-2 text-right tabular-nums">{n0(r.values[1])}</td>
                            <td className="py-2 text-right tabular-nums">{n0(r.values[2])}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </>
          )}
        </>
      )}

      {tab === "indexing" && (
        <>
          {!indexing ? (
            <p className="mt-6 text-sm text-white/50">Loading…</p>
          ) : (
            <>
              <Card
                title="Sitemaps in Google"
                aside={
                  canEdit && !indexing.sitemaps.notConnected ? (
                    <button type="button" className={SECONDARY} disabled={busy !== null} onClick={() => void act("sitemap", { action: "submitSitemap", url: indexing.sitemapUrl }, () => { setNotice({ tone: "ok", text: "Sitemap sent to Google." }); void load(); })}>
                      <PiPaperPlaneTilt size={15} aria-hidden="true" /> Resubmit sitemap
                    </button>
                  ) : null
                }
              >
                {indexing.sitemaps.error ? (
                  indexing.sitemaps.notConnected ? <NotConnected message={indexing.sitemaps.error} canFix={canManage} /> : <Notice tone="error">{indexing.sitemaps.error}</Notice>
                ) : (indexing.sitemaps.data ?? []).length === 0 ? (
                  <Notice tone="warn">No sitemap is submitted. Press “Resubmit sitemap”.</Notice>
                ) : (
                  <ul className="divide-y divide-white/[0.06] text-sm">
                    {(indexing.sitemaps.data ?? []).map((s) => {
                      const bad = Number(s.errors ?? 0) > 0 || !/sitemap/i.test(s.path);
                      return (
                        <li key={s.path} className="flex flex-wrap items-center justify-between gap-2 py-2">
                          <span className="min-w-0 break-all">{s.path}</span>
                          <span className="flex flex-wrap items-center gap-2 text-xs text-white/55">
                            {s.contents?.map((c) => `${c.submitted ?? 0} ${c.type}`).join(", ")}
                            {s.lastDownloaded && ` · read ${new Date(s.lastDownloaded).toLocaleDateString("en-GB")}`}
                            {bad ? <Pill tone="bad">{Number(s.errors ?? 0) || 1} error</Pill> : s.isPending ? <Pill tone="warn">Pending</Pill> : <Pill tone="good">OK</Pill>}
                            {canEdit && bad && s.path !== indexing.sitemapUrl && (
                              <button type="button" className="underline" onClick={() => void act("del", { action: "deleteSitemap", url: s.path }, () => void load())}>
                                Remove
                              </button>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>

              <Card
                title="Listings, newest first"
                aside={
                  canEdit && indexing.indexNow ? (
                    <button type="button" className={SECONDARY} disabled={busy !== null} onClick={() => void act("indexnow", { action: "indexnow", urls: indexing.listings.map((l) => l.url) }, (d) => setNotice({ tone: "ok", text: `Sent ${(d as { submitted?: number }).submitted ?? 0} pages to Bing and other IndexNow engines.` }))}>
                      <PiLightning size={15} aria-hidden="true" /> Send all to Bing
                    </button>
                  ) : null
                }
              >
                <p className="mb-3 text-xs text-white/55">
                  New and edited listings are sent to Bing (which feeds ChatGPT search and Copilot) automatically when published. “Check in Google” asks Google how it sees the page today.
                </p>
                <ul className="divide-y divide-white/[0.06]">
                  {indexing.listings.map((l) => {
                    const r = inspections[l.url];
                    return (
                      <li key={l.url} className="grid gap-1 py-2.5 text-sm sm:grid-cols-[1fr_auto] sm:items-center">
                        <div className="min-w-0">
                          <a href={l.url} target="_blank" rel="noreferrer" className="block truncate hover:underline">
                            {l.title}
                          </a>
                          <p className="text-[11px] text-white/45">
                            {l.ref}
                            {l.updatedAt ? ` · changed ${new Date(l.updatedAt).toLocaleDateString("en-GB")}` : ""}
                          </p>
                          {r && r !== "loading" && (
                            <p className="mt-1 text-xs">
                              {r.error ? (
                                <span className="text-[#f0a08a]">{r.error}</span>
                              ) : (
                                <>
                                  <Pill tone={r.data?.verdict === "PASS" ? "good" : r.data?.verdict === "FAIL" ? "bad" : "warn"}>{r.data?.coverageState ?? r.data?.verdict ?? "Unknown"}</Pill>
                                  {r.data?.lastCrawlTime && <span className="ml-2 text-white/50">crawled {new Date(r.data.lastCrawlTime).toLocaleDateString("en-GB")}</span>}
                                  {r.data?.link && (
                                    <a href={r.data.link} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 underline">
                                      Details <PiArrowSquareOut size={12} aria-hidden="true" />
                                    </a>
                                  )}
                                </>
                              )}
                            </p>
                          )}
                        </div>
                        {canEdit && (
                          <div className="flex gap-2">
                            <button type="button" className={SECONDARY} disabled={r === "loading"} onClick={() => inspect(l.url)}>
                              <PiMagnifyingGlass size={14} aria-hidden="true" /> {r === "loading" ? "Checking" : "Check in Google"}
                            </button>
                            {indexing.indexNow && (
                              <button type="button" className={SECONDARY} aria-label={`Send ${l.title} to Bing`} onClick={() => void act("one", { action: "indexnow", urls: [l.url] }, () => setNotice({ tone: "ok", text: `Sent ${l.ref || l.title} to Bing.` }))}>
                                <PiLightning size={14} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </>
          )}
        </>
      )}

      {tab === "health" && (
        <>
          <Card
            title="Daily crawl check"
            aside={
              canEdit ? (
                <button type="button" className={PRIMARY} disabled={busy !== null} onClick={() => void act("run", { action: "runHealth" }, () => { setNotice({ tone: "ok", text: "Check finished." }); void load(); })}>
                  {busy === "run" ? "Checking the site…" : "Run check now"}
                </button>
              ) : null
            }
          >
            <p className="text-sm text-white/60">
              Every morning the workspace reads the sitemap and robots.txt the way Google, Bing and AI search crawlers do, opens a sample of pages including the newest listings, re-sends recent changes to Bing, and alerts admins if anything would stop the site being found.
            </p>
          </Card>
          {!runs ? (
            <p className="mt-6 text-sm text-white/50">Loading…</p>
          ) : runs.length === 0 ? (
            <Notice>No checks have run yet. The first runs tomorrow morning, or press “Run check now”.</Notice>
          ) : (
            runs.map((run, i) => (
              <Card key={run.id} title={`${new Date(run.checked_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}${run.trigger === "cron" ? "" : ` · by ${run.trigger}`}`} aside={run.ok ? <Pill tone="good">All readable</Pill> : <Pill tone="bad">Problems</Pill>}>
                <p className="text-xs text-white/55">
                  {run.report.sitemap.urls} pages in the sitemap ({run.report.sitemap.listings} listings) · {run.report.pages.length} opened{run.report.indexNow?.submitted ? ` · ${run.report.indexNow.submitted} recent changes re-sent to Bing` : ""}
                </p>
                {run.report.findings.length > 0 && (
                  <details className="mt-2" open={i === 0}>
                    <summary className="cursor-pointer text-sm">{run.report.findings.length} finding{run.report.findings.length === 1 ? "" : "s"}</summary>
                    <ul className="mt-2 space-y-1 text-sm">
                      {run.report.findings.map((f, k) => (
                        <li key={k} className="flex gap-2">
                          <Pill tone="bad">{f.check}</Pill>
                          <span className="min-w-0 break-words">
                            {f.url && <span className="text-white/50">{f.url.replace(/^https?:\/\/[^/]+/, "") || "/"}: </span>}
                            {f.detail}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </Card>
            ))
          )}
        </>
      )}
    </div>
  );
}

function Table({ rows, label, url }: { rows: Row[]; label: string; url?: boolean }) {
  if (!rows.length) return <p className="text-sm text-white/50">No data for this period yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-sm">
        <thead>
          <tr className="text-left text-[10px] uppercase tracking-[0.12em] text-white/45">
            <th className="py-2">{label}</th>
            <th className="py-2 text-right">Clicks</th>
            <th className="py-2 text-right">Shown</th>
            <th className="py-2 text-right">Position</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.06]">
          {rows.slice(0, 25).map((r) => (
            <tr key={r.keys[0]}>
              <td className="max-w-[260px] truncate py-2" title={r.keys[0]}>
                {url ? r.keys[0].replace(/^https?:\/\/[^/]+/, "") || "/" : r.keys[0]}
              </td>
              <td className="py-2 text-right tabular-nums">{n0(r.clicks)}</td>
              <td className="py-2 text-right tabular-nums">{n0(r.impressions)}</td>
              <td className="py-2 text-right tabular-nums">{r.position.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
