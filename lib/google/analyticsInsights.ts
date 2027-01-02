import "server-only";
import { unstable_cache } from "next/cache";
import { batchAnalyticsReports, type AnalyticsRequest, type AnalyticsRow } from "@/lib/google/analytics";
import { searchPerformance } from "@/lib/google/searchConsole";

/**
 * Everything the Analytics page shows, read from GA4 in a handful of batched calls (five reports per call) and from
 * Search Console. Each group is cached for 15 minutes per period and fails on its own, so one refusal from Google
 * never blanks the whole page.
 */

export const PERIODS = [7, 28, 90, 365] as const;
export type Period = (typeof PERIODS)[number];
export const isPeriod = (n: number): n is Period => (PERIODS as readonly number[]).includes(n);

/** Enquiry-type events the website sends (see lib/dataLayer.ts). */
export const ENQUIRY_EVENTS = ["generate_lead", "whatsapp_tap", "phone_tap", "email_tap"];

const REVALIDATE = 15 * 60;

const current = (days: number) => ({ startDate: `${days - 1}daysAgo`, endDate: "today" });
const previous = (days: number) => ({ startDate: `${2 * days - 1}daysAgo`, endDate: `${days}daysAgo` });

export type Named = Record<string, string | number>;

/** Rows as objects keyed by the dimension and metric names asked for, so the page never depends on column order. */
function named(rows: AnalyticsRow[], dims: string[], metrics: string[]): Named[] {
  return rows.map((r) => {
    const o: Named = {};
    dims.forEach((d, i) => (o[d] = r.dims[i] ?? ""));
    metrics.forEach((m, i) => (o[m] = r.values[i] ?? 0));
    return o;
  });
}

type Spec = AnalyticsRequest & { key: string };

/** Runs up to five reports in one call and returns them by key as named rows. */
async function runBatch(specs: Spec[]) {
  const results = await batchAnalyticsReports(specs);
  // With two date ranges Google adds a "dateRange" column (date_range_0, date_range_1) after the others.
  const dims = (s: Spec) => [...(s.dimensions ?? []), ...(s.dateRanges.length > 1 ? ["dateRange"] : [])];
  return Object.fromEntries(specs.map((s, i) => [s.key, named(results[i], dims(s), s.metrics)])) as Record<string, Named[]>;
}

const NOT_SET = ["(not set)", "(none)", "(direct)", "(organic)", "(referral)", "(cpc)", "(data deleted)"];
const notIn = (fieldName: string, values: string[]) => ({ notExpression: { filter: { fieldName, inListFilter: { values } } } });
const eq = (fieldName: string, value: string) => ({ filter: { fieldName, stringFilter: { matchType: "EXACT", value } } });
const contains = (fieldName: string, value: string) => ({ filter: { fieldName, stringFilter: { matchType: "CONTAINS", value } } });
const inList = (fieldName: string, values: string[]) => ({ filter: { fieldName, inListFilter: { values } } });

const TOTAL_METRICS = ["totalUsers", "newUsers", "activeUsers", "sessions", "engagedSessions", "userEngagementDuration", "screenPageViews", "keyEvents", "sessionKeyEventRate"];

/** Headline totals (this period and the one before), the trend, and visits by weekday and hour. */
async function overviewBatch(days: number) {
  const weekly = days > 28;
  const trendDim = weekly ? "isoYearIsoWeek" : "date";
  const r = await runBatch([
    { key: "totals", dateRanges: [current(days), previous(days)], metrics: TOTAL_METRICS, limit: 2 },
    { key: "trend", dateRanges: [current(days)], dimensions: [trendDim], metrics: ["totalUsers", "sessions", "keyEvents"], orderBy: { dimension: trendDim }, limit: 400 },
    { key: "when", dateRanges: [current(days)], dimensions: ["dayOfWeek", "hour"], metrics: ["sessions", "keyEvents"], limit: 200 },
  ]);
  const totalsFor = (range: string) => {
    const row = r.totals.find((t) => t.dateRange === range);
    return row ? Object.fromEntries(TOTAL_METRICS.map((m) => [m, Number(row[m]) || 0])) : null;
  };
  return {
    granularity: weekly ? ("week" as const) : ("day" as const),
    totals: { current: totalsFor("date_range_0"), previous: totalsFor("date_range_1") },
    trend: r.trend.map((t) => ({ x: weekly ? isoWeekStart(String(t.isoYearIsoWeek)) : dashed(String(t.date)), users: Number(t.totalUsers), sessions: Number(t.sessions), enquiries: Number(t.keyEvents) })),
    when: r.when.map((w) => ({ day: Number(w.dayOfWeek), hour: Number(w.hour), sessions: Number(w.sessions), enquiries: Number(w.keyEvents) })),
  };
}

/** "20261204" → "2026-12-04". */
const dashed = (d: string) => (/^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : d);

/** "202650" (ISO year and week) → the Monday that week starts, "2026-12-07". */
function isoWeekStart(v: string) {
  const year = Number(v.slice(0, 4));
  const week = Number(v.slice(4));
  if (!year || !week) return v;
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const monday = new Date(jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 86_400_000 + (week - 1) * 7 * 86_400_000);
  return monday.toISOString().slice(0, 10);
}

/** Where visitors are and what language their browser uses, their device, and whether they have been before. */
async function whoBatch(days: number) {
  const range = [current(days)];
  return runBatch([
    { key: "country", dateRanges: range, dimensions: ["country"], metrics: ["totalUsers", "sessions", "keyEvents"], orderBy: { metric: "totalUsers" }, limit: 50 },
    { key: "city", dateRanges: range, dimensions: ["city", "country"], metrics: ["totalUsers", "sessions", "keyEvents"], orderBy: { metric: "totalUsers" }, limit: 50 },
    { key: "language", dateRanges: range, dimensions: ["language"], metrics: ["totalUsers", "sessions"], orderBy: { metric: "totalUsers" }, limit: 25 },
    { key: "device", dateRanges: range, dimensions: ["deviceCategory"], metrics: ["totalUsers", "sessions", "keyEvents", "engagementRate"], orderBy: { metric: "totalUsers" }, limit: 10 },
    { key: "newReturning", dateRanges: range, dimensions: ["newVsReturning"], metrics: ["totalUsers", "sessions", "keyEvents"], orderBy: { metric: "totalUsers" }, limit: 5 },
  ]);
}

/** Phone and browser details, and age and gender (only filled in when Google Signals has enough visitors). */
async function techBatch(days: number) {
  const range = [current(days)];
  const a = await runBatch([
    { key: "os", dateRanges: range, dimensions: ["operatingSystem"], metrics: ["totalUsers", "sessions"], orderBy: { metric: "totalUsers" }, limit: 20 },
    { key: "browser", dateRanges: range, dimensions: ["browser"], metrics: ["totalUsers", "sessions"], orderBy: { metric: "totalUsers" }, limit: 20 },
    { key: "screen", dateRanges: range, dimensions: ["screenResolution"], metrics: ["totalUsers"], orderBy: { metric: "totalUsers" }, limit: 20 },
    { key: "model", dateRanges: range, dimensions: ["mobileDeviceBranding", "mobileDeviceMarketingName"], metrics: ["totalUsers", "keyEvents"], orderBy: { metric: "totalUsers" }, limit: 25, dimensionFilter: inList("deviceCategory", ["mobile", "tablet"]) },
  ]);
  const b = await runBatch([
    { key: "age", dateRanges: range, dimensions: ["userAgeBracket"], metrics: ["totalUsers", "keyEvents"], orderBy: { dimension: "userAgeBracket" }, limit: 10 },
    { key: "gender", dateRanges: range, dimensions: ["userGender"], metrics: ["totalUsers", "keyEvents"], orderBy: { metric: "totalUsers" }, limit: 5 },
  ]);
  return { ...a, ...b };
}

/** How people arrive: channel, source and medium, referring websites and campaigns. */
async function findBatch(days: number) {
  const range = [current(days)];
  return runBatch([
    { key: "channels", dateRanges: range, dimensions: ["sessionDefaultChannelGroup"], metrics: ["sessions", "totalUsers", "keyEvents", "engagementRate"], orderBy: { metric: "sessions" }, limit: 20 },
    { key: "sourceMedium", dateRanges: range, dimensions: ["sessionSourceMedium"], metrics: ["sessions", "totalUsers", "keyEvents"], orderBy: { metric: "sessions" }, limit: 50 },
    { key: "referrers", dateRanges: range, dimensions: ["sessionSource"], metrics: ["sessions", "totalUsers", "keyEvents"], orderBy: { metric: "sessions" }, limit: 50, dimensionFilter: eq("sessionMedium", "referral") },
    { key: "campaigns", dateRanges: range, dimensions: ["sessionCampaignName"], metrics: ["sessions", "totalUsers", "keyEvents"], orderBy: { metric: "sessions" }, limit: 50, dimensionFilter: notIn("sessionCampaignName", NOT_SET) },
  ]);
}

/** What people look at: pages, landing pages, listing pages and anything typed into a site search. */
async function lookBatch(days: number) {
  const range = [current(days)];
  return runBatch([
    { key: "pages", dateRanges: range, dimensions: ["pagePath", "pageTitle"], metrics: ["screenPageViews", "totalUsers", "userEngagementDuration", "keyEvents"], orderBy: { metric: "screenPageViews" }, limit: 100 },
    { key: "landing", dateRanges: range, dimensions: ["landingPage"], metrics: ["sessions", "keyEvents", "engagementRate", "bounceRate"], orderBy: { metric: "sessions" }, limit: 100 },
    { key: "listings", dateRanges: range, dimensions: ["pagePath"], metrics: ["screenPageViews", "totalUsers", "userEngagementDuration", "keyEvents"], orderBy: { metric: "screenPageViews" }, limit: 200, dimensionFilter: contains("pagePath", "/properties/") },
    { key: "searchTerms", dateRanges: range, dimensions: ["searchTerm"], metrics: ["eventCount", "totalUsers"], orderBy: { metric: "eventCount" }, limit: 50, dimensionFilter: notIn("searchTerm", ["(not set)", ""]) },
  ]);
}

/** What people do: every event, and enquiry-type events by channel and by device. */
async function actionsBatch(days: number) {
  const range = [current(days)];
  return runBatch([
    { key: "events", dateRanges: range, dimensions: ["eventName"], metrics: ["eventCount", "totalUsers"], orderBy: { metric: "eventCount" }, limit: 50 },
    { key: "byChannel", dateRanges: range, dimensions: ["sessionDefaultChannelGroup", "eventName"], metrics: ["eventCount"], orderBy: { metric: "eventCount" }, limit: 200, dimensionFilter: inList("eventName", ENQUIRY_EVENTS) },
    { key: "byDevice", dateRanges: range, dimensions: ["deviceCategory", "eventName"], metrics: ["eventCount"], orderBy: { metric: "eventCount" }, limit: 50, dimensionFilter: inList("eventName", ENQUIRY_EVENTS) },
  ]);
}

/** Cached per property and period; errors are thrown (and so never cached) so a fixed connection shows straight away. */
const cached = <T>(name: string, run: (days: number) => Promise<T>) => (propertyId: string, days: number) =>
  unstable_cache(() => run(days), ["analytics-insights", name, propertyId, String(days)], { revalidate: REVALIDATE, tags: ["analytics-insights"] })();

export const analyticsOverviewBatch = cached("overview", overviewBatch);
export const analyticsWho = cached("who", whoBatch);
export const analyticsTech = cached("tech", techBatch);
export const analyticsFind = cached("find", findBatch);
export const analyticsLook = cached("look", lookBatch);
export const analyticsActions = cached("actions", actionsBatch);

export const searchQueries = (site: string, days: number) =>
  unstable_cache(() => searchPerformance({ days, dimensions: ["query"], rowLimit: 100 }), ["analytics-insights", "sc-queries", site, String(days)], { revalidate: REVALIDATE, tags: ["analytics-insights"] })();
export const searchPages = (site: string, days: number) =>
  unstable_cache(() => searchPerformance({ days, dimensions: ["page"], rowLimit: 100 }), ["analytics-insights", "sc-pages", site, String(days)], { revalidate: REVALIDATE, tags: ["analytics-insights"] })();

/** The uncached readers, for scripts and checks outside a request. */
export const insightBatches = { overview: overviewBatch, who: whoBatch, tech: techBatch, find: findBatch, look: lookBatch, actions: actionsBatch };
