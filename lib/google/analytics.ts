import "server-only";
import { GOOGLE_SCOPES, GoogleNotConnected, googleFetch } from "@/lib/google/auth";
import { getGoogleSettings } from "@/lib/google/settings";

/** Google Analytics 4 (Data API): visits, enquiries and where they came from. */
const SCOPE = GOOGLE_SCOPES.analytics;

/**
 * Google lets only a few Analytics reports run at once per property ("Exhausted concurrent requests quota"). Every
 * call from this server goes through one queue, one at a time, and a refusal for being busy is retried after a pause.
 */
let gaTail: Promise<unknown> = Promise.resolve();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const busy = (e: unknown) => {
  const status = (e as { status?: number })?.status;
  const message = e instanceof Error ? e.message : "";
  return status === 429 || /concurrent|quota|RESOURCE_EXHAUSTED|rate/i.test(message);
};
async function gaFetch<T>(...args: Parameters<typeof googleFetch>): Promise<T> {
  const run = async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await googleFetch<T>(...args);
      } catch (e) {
        if (attempt >= 3 || !busy(e)) throw e;
        await sleep(1500 * 2 ** attempt);
      }
    }
  };
  const next = gaTail.then(run, run);
  gaTail = next.catch(() => undefined);
  return next;
}

type ReportRow = { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] };

export async function runAnalyticsReport(input: { days?: number; dimensions?: string[]; metrics: string[]; limit?: number; orderBy?: string }) {
  const s = await getGoogleSettings();
  if (!s.ga4PropertyId) throw new GoogleNotConnected("Add the Google Analytics property ID in Workspace → Google.");
  const body = {
    dateRanges: [{ startDate: `${input.days ?? 28}daysAgo`, endDate: "today" }],
    dimensions: (input.dimensions ?? []).map((name) => ({ name })),
    metrics: input.metrics.map((name) => ({ name })),
    limit: input.limit ?? 25,
    ...(input.orderBy ? { orderBys: [{ metric: { metricName: input.orderBy }, desc: true }] } : {}),
  };
  const data = await gaFetch<{ rows?: ReportRow[]; totals?: ReportRow[] }>(SCOPE, `https://analyticsdata.googleapis.com/v1beta/properties/${s.ga4PropertyId}:runReport`, { method: "POST", body: JSON.stringify(body) }, s);
  const rows = (data.rows ?? []).map((row) => ({
    dims: (row.dimensionValues ?? []).map((v) => v.value),
    values: (row.metricValues ?? []).map((v) => Number(v.value)),
  }));
  return { rows };
}

/** The summary the Search page shows: sessions, users and enquiries by channel over 28 days. */
export async function analyticsOverview(days = 28) {
  const [channels, landing] = await Promise.all([
    runAnalyticsReport({ days, dimensions: ["sessionDefaultChannelGroup"], metrics: ["sessions", "totalUsers", "keyEvents"], orderBy: "sessions", limit: 12 }),
    runAnalyticsReport({ days, dimensions: ["landingPage"], metrics: ["sessions", "keyEvents"], orderBy: "sessions", limit: 15 }),
  ]);
  return { channels: channels.rows, landing: landing.rows };
}

/** One report inside a batch, in GA4 Data API shape (dimensions and metrics by name, filters as Google expects them). */
export type AnalyticsRequest = {
  dateRanges: { startDate: string; endDate: string }[];
  dimensions?: string[];
  metrics: string[];
  limit?: number;
  orderBy?: { metric?: string; dimension?: string; desc?: boolean };
  dimensionFilter?: unknown;
};

export type AnalyticsRow = { dims: string[]; values: number[] };

/** Up to five reports in one call to Google (the Data API's batchRunReports limit), returned in the same order. */
export async function batchAnalyticsReports(requests: AnalyticsRequest[]): Promise<AnalyticsRow[][]> {
  if (requests.length > 5) throw new Error("Google takes at most five reports per batch.");
  const s = await getGoogleSettings();
  if (!s.ga4PropertyId) throw new GoogleNotConnected("Add the Google Analytics property ID in Workspace → Google.");
  const body = {
    requests: requests.map((r) => ({
      dateRanges: r.dateRanges,
      dimensions: (r.dimensions ?? []).map((name) => ({ name })),
      metrics: r.metrics.map((name) => ({ name })),
      limit: r.limit ?? 25,
      ...(r.dimensionFilter ? { dimensionFilter: r.dimensionFilter } : {}),
      ...(r.orderBy
        ? { orderBys: [r.orderBy.metric ? { metric: { metricName: r.orderBy.metric }, desc: r.orderBy.desc ?? true } : { dimension: { dimensionName: r.orderBy.dimension }, desc: r.orderBy.desc ?? false }] }
        : {}),
    })),
  };
  const data = await gaFetch<{ reports?: { rows?: ReportRow[] }[] }>(
    SCOPE,
    `https://analyticsdata.googleapis.com/v1beta/properties/${s.ga4PropertyId}:batchRunReports`,
    { method: "POST", body: JSON.stringify(body) },
    s,
  );
  return requests.map((_, i) =>
    (data.reports?.[i]?.rows ?? []).map((row) => ({
      dims: (row.dimensionValues ?? []).map((v) => v.value),
      values: (row.metricValues ?? []).map((v) => Number(v.value)),
    })),
  );
}
