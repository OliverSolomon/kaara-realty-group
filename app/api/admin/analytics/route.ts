import { adminFromRequest } from "@/lib/auth/admin";
import { areaOf, kindLabel } from "@/lib/google/adFromListing";
import { GoogleApiError, GoogleNotConnected } from "@/lib/google/auth";
import { analyticsActions, analyticsFind, analyticsLook, analyticsOverviewBatch, analyticsTech, analyticsWho, isPeriod, searchPages, searchQueries, type Named } from "@/lib/google/analyticsInsights";
import { adListings } from "@/lib/google/listings";
import { getGoogleSettings, toStatus } from "@/lib/google/settings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Result<T> = { data?: T; error?: string; notConnected?: boolean };

/** Turns "not connected yet" and Google's own errors into a message each section can show on its own. */
async function safe<T>(run: () => Promise<T>): Promise<Result<T>> {
  try {
    return { data: await run() };
  } catch (error) {
    if (error instanceof GoogleNotConnected) return { error: error.message, notConnected: true };
    if (error instanceof GoogleApiError) return { error: `Google refused this report: ${error.message}` };
    console.error("Analytics page:", error);
    return { error: "Something went wrong reading from Google. Try again in a minute." };
  }
}

const NOT_CONNECTED_GA = { error: "Add the Google Analytics property in Workspace → Google.", notConnected: true };
const NOT_CONNECTED_SC = { error: "Choose the Search Console property in Workspace → Google.", notConnected: true };

/** "/properties/<slug>" (with or without a trailing .md or slash) → the slug. */
const slugOf = (path: string) => {
  const raw = /\/properties\/([^/?#]+?)(?:\.md)?\/?$/.exec(path)?.[1];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
};

/** Listing views joined to the listings in Sanity, so the page can say which areas, sizes and types draw people. */
async function listingInterest(rows: Named[]) {
  const properties = await adListings().catch(() => []);
  const bySlug = new Map(properties.map((p) => [p.slug, p]));
  const listings: Named[] = [];
  const areas = new Map<string, Named>();
  const beds = new Map<string, Named>();
  const kinds = new Map<string, Named>();
  const add = (map: Map<string, Named>, key: string, r: Named) => {
    const g = map.get(key) ?? { name: key, views: 0, users: 0, enquiries: 0 };
    g.views = Number(g.views) + Number(r.screenPageViews);
    g.users = Number(g.users) + Number(r.totalUsers);
    g.enquiries = Number(g.enquiries) + Number(r.keyEvents);
    map.set(key, g);
  };
  for (const r of rows) {
    const slug = slugOf(String(r.pagePath));
    if (!slug) continue;
    const p = bySlug.get(slug);
    const area = p ? areaOf(p) : "";
    const kind = p ? kindLabel(p) : "";
    const price = p ? (p.listingType === "stay" && p.nightly ? `${p.nightlyCurrency ?? "KES"} ${p.nightly.toLocaleString("en-KE")} a night` : p.price ? `${p.currency ?? "KES"} ${p.price}` : "") : "";
    listings.push({ ...r, slug, title: p?.title ?? slug, area, beds: p?.bedrooms ?? "", kind, price });
    if (!p) continue;
    add(areas, area, r);
    add(beds, p.bedrooms === 0 ? "Studio" : p.bedrooms ? `${p.bedrooms}-bedroom` : "Several sizes or not stated", r);
    add(kinds, kind, r);
  }
  const sorted = (m: Map<string, Named>) => [...m.values()].sort((a, b) => Number(b.views) - Number(a.views));
  return { listings, areas: sorted(areas), beds: sorted(beds), kinds: sorted(kinds) };
}

/** Dates as Google counts them for this period and the one before ("today" included), for the page's labels. */
function ranges(days: number) {
  const iso = (offset: number) => new Date(Date.now() - offset * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
  return { start: iso(days - 1), end: iso(0), previousStart: iso(2 * days - 1), previousEnd: iso(days) };
}

/** GET ?days=7|28|90|365: every Analytics section, each with its own data or error. */
export async function GET(request: Request) {
  const staff = await adminFromRequest(request, "search");
  if (!staff) return Response.json({ error: "You do not have access to Analytics (it comes with SEO & Indexing)." }, { status: 403 });
  const asked = Number(new URL(request.url).searchParams.get("days"));
  const days = isPeriod(asked) ? asked : 28;
  const settings = await getGoogleSettings();
  const status = toStatus(settings);
  const ga = settings.ga4PropertyId && status.ready.analytics ? settings.ga4PropertyId : null;
  const sc = settings.searchConsoleSite && status.ready.searchConsole ? settings.searchConsoleSite : null;
  const gaSection = <T,>(run: (id: string, d: number) => Promise<T>): Promise<Result<T>> => (ga ? safe(() => run(ga, days)) : Promise.resolve(NOT_CONNECTED_GA));

  const [overview, who, tech, find, look, actions, queries, pages] = await Promise.all([
    gaSection(analyticsOverviewBatch),
    gaSection(analyticsWho),
    gaSection(analyticsTech),
    gaSection(analyticsFind),
    gaSection(async (id, d) => {
      const r = await analyticsLook(id, d);
      return { ...r, ...(await listingInterest(r.listings ?? [])) };
    }),
    gaSection(analyticsActions),
    sc ? safe(() => searchQueries(sc, days)) : Promise.resolve(NOT_CONNECTED_SC),
    sc ? safe(() => searchPages(sc, days)) : Promise.resolve(NOT_CONNECTED_SC),
  ]);

  return Response.json({ status, days, range: ranges(days), overview, who, tech, find, look, actions, queries, pages });
}
