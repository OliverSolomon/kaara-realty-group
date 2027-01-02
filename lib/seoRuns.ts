import "server-only";
import { getPool } from "@/lib/db";
import { submitToIndexNow, type IndexNowResult } from "@/lib/indexnow";
import { notify } from "@/lib/notify";
import { listPeople } from "@/lib/people";
import { SITE_URL } from "@/lib/seo";
import { isError, runSeoHealth, summariseFindings, type SeoHealthReport } from "@/lib/seoHealth";
import sitemap from "@/app/(site)/sitemap";

const RECENT_MS = 48 * 60 * 60 * 1000;

export type IndexNowCatchUp = IndexNowResult & { recent: number };
export type SitemapResubmission =
  | { ok: true; url: string; lastSubmitted?: string; lastDownloaded?: string; isPending?: boolean; errors?: string; warnings?: string }
  | { ok: false; url: string; error: string }
  | { skipped: string };
export type SeoRun = { id: string; checked_at: string; ok: boolean; trigger: string; report: SeoHealthReport & { indexNow?: IndexNowCatchUp; sitemapResubmission?: SitemapResubmission } };

/**
 * Tells Google, through Search Console, to read the sitemap again (the same as pressing Submit there). Google has no
 * "index this page" call for ordinary pages (its Indexing API is for job postings and livestreams only, and using it
 * for listings risks a penalty), so a fresh sitemap with honest <lastmod> dates is how it learns what changed.
 * Never throws: a failure is reported, not raised.
 */
export async function resubmitSitemap(): Promise<SitemapResubmission> {
  const url = `${SITE_URL}/sitemap.xml`;
  try {
    const [{ getGoogleSettings }, { submitSitemap, listSitemaps }] = await Promise.all([import("@/lib/google/settings"), import("@/lib/google/searchConsole")]);
    const settings = await getGoogleSettings();
    if (!settings.serviceAccountKey || !settings.searchConsoleSite) return { skipped: "Google Search Console is not connected" };
    await submitSitemap(url);
    const entry = (await listSitemaps().catch(() => [])).find((s) => s.path === url);
    return { ok: true, url, lastSubmitted: entry?.lastSubmitted, lastDownloaded: entry?.lastDownloaded, isPending: entry?.isPending, errors: entry?.errors, warnings: entry?.warnings };
  } catch (error) {
    console.error("Sitemap resubmission to Google failed:", error);
    return { ok: false, url, error: (error as Error).message || "Unknown error" };
  }
}

/** Catch-up for missed webhooks: every sitemap URL changed in the last 48 hours goes to IndexNow again. */
async function resubmitRecent(): Promise<IndexNowCatchUp> {
  const since = Date.now() - RECENT_MS;
  const recent = (await sitemap())
    .filter((entry) => entry.lastModified && new Date(entry.lastModified).getTime() >= since)
    // The sitemap escapes "&" for XML; IndexNow wants the plain URL.
    .map((entry) => entry.url.replace(/&amp;/g, "&"));
  return { recent: recent.length, ...(recent.length ? await submitToIndexNow(recent) : { ok: true, status: null, submitted: 0 }) };
}

async function alertAdmins(title: string, body: string) {
  const admins = (await listPeople()).filter((person) => person.role === "super_admin" || person.role === "admin");
  await notify(admins.map((person) => person.email), { kind: "seo.alert", title, body, link: "/admin/search?tab=health" });
}

/** The site itself could not be reached (often for a moment right after a deploy), which is not a crawl problem. */
const unreachable = (report: SeoHealthReport) =>
  report.findings.some((finding) => finding.check === "sitemap" && (/could not (be )?fetch/i.test(finding.detail) || /^Returns 5\d\d/.test(finding.detail)));

/** Runs the check, and once more after 20 seconds if the site could not be fetched, before anything is recorded or alerted. */
async function checkWithRetry() {
  const first = await runSeoHealth(SITE_URL);
  if (!unreachable(first)) return first;
  await new Promise((resolve) => setTimeout(resolve, 20_000));
  return runSeoHealth(SITE_URL);
}

/**
 * Checks the live site the way a crawler reads it, nudges IndexNow with recent changes, keeps the report in
 * seo_health_runs (shown in SEO & Indexing → Daily site check) and alerts admins on any problem that stops pages being
 * found (warnings are kept, not alerted). `trigger` is "cron" or an email. With `resubmit` (the daily cron) it also asks
 * Google to read the sitemap again, and keeps Google's answer in the report.
 */
export async function runAndRecordSeoHealth(trigger: string, options: { resubmit?: boolean } = {}) {
  const [report, indexNow, sitemapResubmission] = await Promise.all([
    checkWithRetry(),
    resubmitRecent().catch((error): IndexNowCatchUp => {
      console.error("IndexNow catch-up failed:", error);
      return { recent: 0, ok: false, status: null, submitted: 0 };
    }),
    options.resubmit ? resubmitSitemap() : Promise.resolve(undefined),
  ]);
  await getPool()
    ?.query("INSERT INTO seo_health_runs (ok, trigger, report) VALUES ($1, $2, $3)", [report.ok, trigger, JSON.stringify({ ...report, indexNow, ...(sitemapResubmission ? { sitemapResubmission } : {}) })])
    .catch((error) => console.error("Could not keep the search health report:", error));
  if (!report.ok) {
    console.error("[seo-health]", JSON.stringify(report.findings));
    await alertAdmins(
      "Search crawl problem",
      `The daily check of ${SITE_URL} found ${report.findings.filter(isError).length} problem(s) that can stop Google or Bing reading the site:\n${summariseFindings(report)}`
    );
  }
  return { report, indexNow, sitemapResubmission };
}

/** The latest runs, newest first. Empty before migration 0011 has run. */
export async function recentSeoRuns(limit = 30): Promise<SeoRun[]> {
  try {
    const result = await getPool()?.query<SeoRun>(
      "SELECT id::text, checked_at, ok, trigger, report FROM seo_health_runs ORDER BY checked_at DESC LIMIT $1",
      [limit]
    );
    return result?.rows ?? [];
  } catch {
    return [];
  }
}
