import { SITE_URL, publicUrl } from "@/lib/seo";
import { getPool } from "@/lib/db";

/**
 * IndexNow tells Bing (and through it Copilot and ChatGPT search), Yandex, Seznam and Naver that a URL changed, so a new
 * listing is fetched within minutes instead of whenever the crawler next reads the sitemap.
 *
 * The key is INDEXNOW_KEY (8 to 128 letters, digits or dashes) and is served at /indexnow-key.txt, which proves we own
 * the host. Without the key nothing is sent.
 */
const ENDPOINT = "https://api.indexnow.org/indexnow";
const MAX_URLS = 10_000;

export const KEY_PATH = "/indexnow-key.txt";

export function indexNowKey() {
  const key = process.env.INDEXNOW_KEY?.trim();
  return key && /^[A-Za-z0-9-]{8,128}$/.test(key) ? key : null;
}

export interface IndexNowResult {
  ok: boolean;
  status: number | null;
  submitted: number;
  skipped?: string;
}

/** Submit changed URLs. Only URLs on SITE_URL's host are sent, at most 10,000. Never throws. */
export async function submitToIndexNow(urls: string[]): Promise<IndexNowResult> {
  const key = indexNowKey();
  if (!key) return { ok: false, status: null, submitted: 0, skipped: "INDEXNOW_KEY is not set" };

  try {
    const host = new URL(SITE_URL).host;
    const urlList = [
      ...new Set(
        urls.flatMap((url) => {
          try {
            const parsed = new URL(url);
            return parsed.host === host && /^https?:$/.test(parsed.protocol) ? [parsed.href] : [];
          } catch {
            return [];
          }
        })
      ),
    ].slice(0, MAX_URLS);
    if (!urlList.length) return { ok: true, status: null, submitted: 0, skipped: "no URLs on this host" };

    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host, key, keyLocation: `${SITE_URL}${KEY_PATH}`, urlList }),
      signal: AbortSignal.timeout(10_000),
    });
    // 200 and 202 both mean accepted; 202 means the key is still being checked.
    const ok = response.status === 200 || response.status === 202;
    if (ok) console.log(`[indexnow] submitted ${urlList.length} URL(s), status ${response.status}`);
    else console.error(`[indexnow] rejected ${urlList.length} URL(s), status ${response.status}: ${(await response.text()).slice(0, 200)}`);
    await recordSubmissions(urlList, ok, response.status);
    return { ok, status: response.status, submitted: ok ? urlList.length : 0 };
  } catch (error) {
    console.error("[indexnow] submission failed:", error);
    return { ok: false, status: null, submitted: 0 };
  }
}

/** A listing's or article's public URL exactly as it is sent and recorded (the sitemap spelling, parsed once). */
export function pageUrl(type: "property" | "post", slug: string) {
  return new URL(publicUrl(type === "property" ? `/properties/${slug}` : `/market-insights/${slug}`)).href;
}

/** Keeps which pages were sent and whether it worked, so unsent listings and articles can be followed up. Never throws. */
async function recordSubmissions(urls: string[], ok: boolean, status: number) {
  const pool = getPool();
  if (!pool || !urls.length) return;
  await pool
    .query(
      `INSERT INTO index_submissions (url, ok, status, submitted_at, via) SELECT u, $2, $3, now(), 'indexnow' FROM unnest($1::text[]) AS u
       ON CONFLICT (url) DO UPDATE SET ok = EXCLUDED.ok, status = EXCLUDED.status, submitted_at = now(), via = 'indexnow'`,
      [urls, ok, status]
    )
    .catch((error) => console.error("[indexnow] could not record the submission:", error));
}

/** When each page was last sent to Bing and the other engines, and whether they accepted it. Empty without a database. */
export async function lastSubmissions(urls: string[]): Promise<Map<string, { ok: boolean; at: string }>> {
  const pool = getPool();
  const map = new Map<string, { ok: boolean; at: string }>();
  if (!pool || !urls.length) return map;
  const { rows } = await pool
    .query<{ url: string; ok: boolean; submitted_at: Date }>("SELECT url, ok, submitted_at FROM index_submissions WHERE url = ANY($1)", [urls])
    .catch(() => ({ rows: [] as { url: string; ok: boolean; submitted_at: Date }[] }));
  for (const row of rows) map.set(row.url, { ok: row.ok, at: new Date(row.submitted_at).toISOString() });
  return map;
}
