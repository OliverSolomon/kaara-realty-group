import "server-only";
import { GOOGLE_SCOPES, GoogleNotConnected, googleFetch } from "@/lib/google/auth";
import { getGoogleSettings } from "@/lib/google/settings";

/** Google Analytics 4 (Data API): visits, enquiries and where they came from. */
const SCOPE = GOOGLE_SCOPES.analytics;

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
  const data = await googleFetch<{ rows?: ReportRow[]; totals?: ReportRow[] }>(SCOPE, `https://analyticsdata.googleapis.com/v1beta/properties/${s.ga4PropertyId}:runReport`, { method: "POST", body: JSON.stringify(body) }, s);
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
  const data = await googleFetch<{ reports?: { rows?: ReportRow[] }[] }>(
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
