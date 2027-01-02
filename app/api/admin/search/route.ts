import { adminFromRequest, audit } from "@/lib/auth/admin";
import { GoogleApiError, GoogleNotConnected } from "@/lib/google/auth";
import { analyticsOverview } from "@/lib/google/analytics";
import { areaOf, kindLabel } from "@/lib/google/adFromListing";
import { adListings } from "@/lib/google/listings";
import { inspectUrl, listSitemaps, searchPerformance, submitSitemap, deleteSitemap } from "@/lib/google/searchConsole";
import { getGoogleSettings, toStatus } from "@/lib/google/settings";
import { indexNowKey, lastSubmissions, pageUrl, submitToIndexNow } from "@/lib/indexnow";
import { recentSeoRuns, runAndRecordSeoHealth } from "@/lib/seoRuns";
import { SITE_URL, publicUrl } from "@/lib/seo";

export const maxDuration = 120;

/** Turns "not connected yet" and Google's own errors into a message the page can show, instead of a crash. */
async function safe<T>(run: () => Promise<T>): Promise<{ data?: T; error?: string; notConnected?: boolean }> {
  try {
    return { data: await run() };
  } catch (error) {
    if (error instanceof GoogleNotConnected) return { error: error.message, notConnected: true };
    if (error instanceof GoogleApiError) return { error: error.message };
    console.error("Search page:", error);
    return { error: "Something went wrong reading from Google." };
  }
}

/** The SEO & Indexing page: Google performance and Analytics, indexing, and the daily site check. */
export async function GET(request: Request) {
  const staff = await adminFromRequest(request, "search");
  if (!staff) return Response.json({ error: "You do not have access to SEO & Indexing." }, { status: 403 });
  const url = new URL(request.url);
  const view = url.searchParams.get("view") ?? "overview";
  const days = Math.min(480, Math.max(7, Number(url.searchParams.get("days")) || 28));
  const status = toStatus(await getGoogleSettings());

  if (view === "overview") {
    const [trend, queries, pages, analytics] = await Promise.all([
      safe(() => searchPerformance({ days, dimensions: ["date"], rowLimit: 500 })),
      safe(() => searchPerformance({ days, dimensions: ["query"], rowLimit: 50 })),
      safe(() => searchPerformance({ days, dimensions: ["page"], rowLimit: 50 })),
      status.ready.analytics ? safe(() => analyticsOverview(days)) : Promise.resolve({ error: "Add the Google Analytics property in Workspace → Google.", notConnected: true }),
    ]);
    return Response.json({ status, trend, queries, pages, analytics });
  }

  if (view === "indexing") {
    const [rows, sitemaps] = await Promise.all([adListings().catch(() => []), safe(() => listSitemaps())]);
    const listings = rows.map((p) => ({ title: p.title?.trim() || p.slug, ref: `${kindLabel(p)} · ${areaOf(p)}`, url: pageUrl("property", p.slug), updatedAt: p.updatedAt }));
    // When Bing was last told about each listing, from index_submissions (which records URLs spelled as pageUrl does).
    const sent = await lastSubmissions(listings.map((l) => l.url));
    const withSent = listings.map((l) => ({ ...l, sentAt: sent.get(l.url)?.at ?? null, sentOk: sent.get(l.url)?.ok ?? null }));
    return Response.json({ status, sitemaps, listings: withSent, sitemapUrl: publicUrl("/sitemap.xml"), indexNow: Boolean(indexNowKey()) });
  }

  if (view === "health") return Response.json({ status, runs: await recentSeoRuns(30) });

  return Response.json({ error: "Unknown view." }, { status: 400 });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { action?: string; url?: string; urls?: string[] };
  const action = body.action ?? "";
  const staff = await adminFromRequest(request, "search:edit");
  if (!staff) return Response.json({ error: "This needs Edit on SEO & Indexing." }, { status: 403 });
  const sameSite = (u: string | undefined) => {
    try {
      return Boolean(u) && new URL(u!).host === new URL(SITE_URL).host;
    } catch {
      return false;
    }
  };

  if (action === "inspect") {
    if (!sameSite(body.url)) return Response.json({ error: "Only pages on this website can be inspected." }, { status: 400 });
    return Response.json(await safe(() => inspectUrl(body.url!)));
  }

  if (action === "indexnow") {
    const urls = (body.urls ?? []).filter(sameSite).slice(0, 1000);
    if (!indexNowKey()) return Response.json({ error: "Telling Bing isn’t set up on this website yet (the web team needs to add INDEXNOW_KEY)." }, { status: 400 });
    const result = await submitToIndexNow(urls);
    await audit(staff.email, "search.indexnow", null, { urls: urls.length, ok: result.ok });
    return Response.json(result);
  }

  if (action === "submitSitemap" || action === "deleteSitemap") {
    const target = body.url || publicUrl("/sitemap.xml");
    if (!sameSite(target)) return Response.json({ error: "Only this website's sitemaps." }, { status: 400 });
    const result = await safe(() => (action === "submitSitemap" ? submitSitemap(target) : deleteSitemap(target)));
    if (!result.error) await audit(staff.email, `search.${action}`, target);
    return Response.json(result);
  }

  if (action === "runHealth") {
    const { report, indexNow } = await runAndRecordSeoHealth(staff.email);
    await audit(staff.email, "search.health", null, { ok: report.ok, findings: report.findings.length });
    return Response.json({ report, indexNow });
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
}
