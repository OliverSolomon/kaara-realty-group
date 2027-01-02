/**
 * Daily crawl health check: reads the live site the way a search engine does and reports anything that would stop
 * pages being crawled or indexed, before Search Console notices.
 *
 * It only uses fetch, with no Next or Sanity imports, so the cron route and `npm run seo:check` run the same code.
 */

export interface SeoFinding {
  check: "sitemap" | "robots" | "page" | "structured-data";
  url?: string;
  detail: string;
  /**
   * "warning" makes pages weaker in search but does not stop them being found: it is shown, but the run still counts
   * as readable and nobody is alerted. Anything else (no level, as in runs from before levels existed) is an error.
   */
  level?: "error" | "warning";
}

export const isError = (finding: SeoFinding) => finding.level !== "warning";

export interface SeoPageResult {
  url: string;
  status: number | null;
  ok: boolean;
}

export interface SeoHealthReport {
  ok: boolean;
  base: string;
  checkedAt: string;
  sitemap: { status: number | null; urls: number; listings: number };
  robots: { status: number | null };
  pages: SeoPageResult[];
  findings: SeoFinding[];
}

interface Options {
  /** How many pages to fetch in total. */
  sample?: number;
  /** How many of the most recently modified listings are always included. */
  recentListings?: number;
}

const USER_AGENT = "Mozilla/5.0 (compatible; KaaraCrawlCheck/1.0)";
const TIMEOUT_MS = 15_000;
const CONCURRENCY = 6;

/** A bare "&" makes the whole sitemap invalid XML, and Google then reads none of it. */
const BARE_AMPERSAND = /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/;

const decodeEntities = (text: string) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");

async function get(url: string) {
  return fetch(url, {
    redirect: "manual",
    headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xml;q=0.9,*/*;q=0.8" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/* ───────────────────────────── Sitemap ───────────────────────────── */

interface SitemapEntry {
  loc: string;
  lastmod: number | null;
}

export function checkSitemapXml(xml: string, base: string): { entries: SitemapEntry[]; findings: SeoFinding[] } {
  const findings: SeoFinding[] = [];
  const host = new URL(base).host;

  const bare = xml.match(new RegExp(`.{0,60}${BARE_AMPERSAND.source}.{0,60}`));
  if (bare) findings.push({ check: "sitemap", detail: `Unescaped "&" makes the XML invalid, near: ${bare[0].trim()}` });

  if (!/<urlset[\s>]/.test(xml) && !/<sitemapindex[\s>]/.test(xml)) {
    findings.push({ check: "sitemap", detail: "No <urlset> or <sitemapindex> element; this is not a sitemap." });
  }

  const opens = (xml.match(/<url>/g) ?? []).length;
  const closes = (xml.match(/<\/url>/g) ?? []).length;
  const locs = [...xml.matchAll(/<loc>([\s\S]*?)<\/loc>/g)].map((m) => m[1]);
  if (opens !== locs.length || opens !== closes) {
    findings.push({ check: "sitemap", detail: `Mismatched entries: ${opens} <url>, ${closes} </url>, ${locs.length} <loc>.` });
  }

  const entries: SitemapEntry[] = [];
  const seen = new Set<string>();
  for (const block of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const raw = block[1].match(/<loc>([\s\S]*?)<\/loc>/)?.[1] ?? "";
    const lastmodText = block[1].match(/<lastmod>([\s\S]*?)<\/lastmod>/)?.[1]?.trim();
    const loc = decodeEntities(raw);
    if (/\s/.test(raw)) {
      findings.push({ check: "sitemap", url: loc, detail: "URL contains whitespace." });
      continue;
    }
    let parsed: URL;
    try {
      parsed = new URL(loc);
    } catch {
      findings.push({ check: "sitemap", url: loc, detail: "URL does not parse." });
      continue;
    }
    if (parsed.host !== host) {
      findings.push({ check: "sitemap", url: loc, detail: `URL is on ${parsed.host}, not ${host}.` });
      continue;
    }
    if (seen.has(loc)) findings.push({ check: "sitemap", url: loc, detail: "URL is listed twice." });
    seen.add(loc);
    const lastmod = lastmodText ? Date.parse(lastmodText) : NaN;
    if (lastmodText && Number.isNaN(lastmod)) {
      findings.push({ check: "sitemap", url: loc, detail: `Invalid lastmod "${lastmodText}".` });
    }
    entries.push({ loc, lastmod: Number.isNaN(lastmod) ? null : lastmod });
  }

  if (!entries.length) findings.push({ check: "sitemap", detail: "The sitemap lists no usable URLs." });
  const undated = entries.filter((entry) => entry.lastmod === null);
  if (undated.length) {
    findings.push({ check: "sitemap", level: "warning", url: undated[0].loc, detail: `${undated.length} sitemap URL${undated.length === 1 ? " has" : "s have"} no <lastmod> date, so search engines cannot tell when they changed.` });
  }
  return { entries, findings };
}

/* ───────────────────────────── robots.txt ───────────────────────────── */

interface RobotsGroup {
  agents: string[];
  rules: { allow: boolean; path: string }[];
}

function parseRobots(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const match = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!match) continue;
    const field = match[1].toLowerCase();
    const value = match[2].trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((field === "allow" || field === "disallow") && current) {
      // An empty Disallow allows everything, so it carries no rule.
      if (value) current.rules.push({ allow: field === "allow", path: value });
      lastWasAgent = false;
    } else {
      lastWasAgent = false;
    }
  }
  return groups;
}

/** The rules a crawler obeys: every group that names it (by product token), otherwise the "*" groups. */
function rulesFor(groups: RobotsGroup[], agent: string) {
  const token = agent.toLowerCase();
  const named = groups.filter((g) => g.agents.includes(token));
  const chosen = named.length ? named : groups.filter((g) => g.agents.includes("*"));
  return chosen.flatMap((g) => g.rules);
}

function ruleMatches(rulePath: string, path: string) {
  const anchored = rulePath.endsWith("$");
  const pattern = (anchored ? rulePath.slice(0, -1) : rulePath)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${pattern}${anchored ? "$" : ""}`).test(path);
}

/** Google's rule: the longest matching path wins, and Allow wins a tie. */
export function isDisallowed(rules: { allow: boolean; path: string }[], path: string) {
  let best: { allow: boolean; length: number } | null = null;
  for (const rule of rules) {
    if (!ruleMatches(rule.path, path)) continue;
    const length = rule.path.length;
    if (!best || length > best.length || (length === best.length && rule.allow)) best = { allow: rule.allow, length };
  }
  return best ? !best.allow : false;
}

export function checkRobots(text: string): SeoFinding[] {
  const groups = parseRobots(text);
  const findings: SeoFinding[] = [];
  for (const agent of ["*", "Googlebot", "Bingbot"]) {
    const rules = rulesFor(groups, agent);
    for (const path of ["/", "/properties", "/properties/example", "/market-insights"]) {
      if (isDisallowed(rules, path)) findings.push({ check: "robots", detail: `robots.txt blocks ${path} for ${agent}.` });
    }
  }
  return findings;
}

/* ───────────────────────────── Structured data ───────────────────────────── */

type Ld = Record<string, unknown>;

/** The fields Google and AI assistants rely on, for each schema.org type the site publishes. */
const REQUIRED: Record<string, string[]> = {
  Organization: ["name", "url", "logo"],
  RealEstateAgent: ["name", "url", "address"],
  WebSite: ["name", "url"],
  RealEstateListing: ["name", "url"],
  Product: ["name"],
  Offer: ["price", "priceCurrency"],
  BlogPosting: ["headline", "datePublished", "dateModified", "author", "image"],
  Article: ["headline", "datePublished", "author"],
  BreadcrumbList: ["itemListElement"],
  FAQPage: ["mainEntity"],
  Question: ["name", "acceptedAnswer"],
  Answer: ["text"],
  Place: ["name"],
};

/**
 * Every JSON-LD block on a page must parse (a broken one is ignored whole by Google), and each entity (a top-level node,
 * or one in @graph) must carry the fields above. Nested nodes are only checked for the types that are never a mere
 * mention: a listing's Offer, or an FAQ's Question and Answer. A nested Organization such as a Product's brand or an
 * article's author is a reference, not the company's own entry. Each missing field is reported once per page.
 */
export function structuredDataProblems(html: string): { level: "error" | "warning"; detail: string }[] {
  const problems: { level: "error" | "warning"; detail: string }[] = [];
  const blocks = [...html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const seen = new Set<string>();
  const NESTED = new Set(["Offer", "Question", "Answer"]);
  const visit = (node: unknown, entity: boolean) => {
    if (Array.isArray(node)) return node.forEach((item) => visit(item, entity));
    if (!node || typeof node !== "object") return;
    const obj = node as Ld;
    for (const type of ([] as unknown[]).concat(obj["@type"] ?? []).filter((item) => entity || NESTED.has(String(item)))) {
      for (const field of REQUIRED[String(type)] ?? []) {
        const value = obj[field];
        const key = `${type}.${field}`;
        if ((value === undefined || value === null || value === "" || (Array.isArray(value) && !value.length)) && !seen.has(key)) {
          seen.add(key);
          problems.push({ level: "warning", detail: `${type} structured data has no "${field}".` });
        }
      }
    }
    for (const [key, value] of Object.entries(obj)) if (key !== "@context") visit(value, key === "@graph");
  };
  if (!blocks.length) problems.push({ level: "warning", detail: "The page has no structured data (JSON-LD)." });
  for (const raw of blocks) {
    try {
      visit(JSON.parse(raw), true);
    } catch {
      problems.push({ level: "error", detail: "A JSON-LD block is not valid JSON, so search engines ignore it." });
    }
  }
  return problems;
}

/* ───────────────────────────── Pages ───────────────────────────── */

function tags(html: string, name: "link" | "meta") {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map((m) => {
    const attrs: Record<string, string> = {};
    for (const a of m[0].matchAll(/([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attrs[a[1].toLowerCase()] = decodeEntities(a[2] ?? a[3] ?? "");
    }
    return attrs;
  });
}

/** Compares two URLs by meaning, so "%20" and a space, or "%26" and "&", count as the same path. */
function sameUrl(a: string, b: string) {
  const norm = (value: string) => {
    const url = new URL(value);
    let path = url.pathname;
    try {
      path = decodeURIComponent(path);
    } catch {
      // Keep the encoded form.
    }
    return `${url.protocol}//${url.host.toLowerCase()}${path}${url.search}`;
  };
  try {
    return norm(a) === norm(b);
  } catch {
    return false;
  }
}

async function checkPage(url: string): Promise<{ result: SeoPageResult; findings: SeoFinding[] }> {
  const findings: SeoFinding[] = [];
  let status: number | null = null;
  try {
    const response = await get(url);
    status = response.status;
    if (status >= 300 && status < 400) {
      findings.push({ check: "page", url, detail: `Redirects (${status}) to ${response.headers.get("location") ?? "an unknown location"}.` });
    } else if (status !== 200) {
      findings.push({ check: "page", url, detail: `Returns ${status}.` });
    }
    const robotsHeader = response.headers.get("x-robots-tag") ?? "";
    if (/noindex|\bnone\b/i.test(robotsHeader)) findings.push({ check: "page", url, detail: `X-Robots-Tag: ${robotsHeader}` });

    if (status === 200) {
      const html = await response.text();
      for (const meta of tags(html, "meta")) {
        const name = (meta.name ?? "").toLowerCase();
        if ((name === "robots" || name === "googlebot" || name === "bingbot") && /noindex|\bnone\b/i.test(meta.content ?? "")) {
          findings.push({ check: "page", url, detail: `<meta name="${name}" content="${meta.content}">` });
        }
      }
      const canonicals = [
        ...new Set(
          tags(html, "link")
            .filter((link) => (link.rel ?? "").toLowerCase().split(/\s+/).includes("canonical"))
            .map((link) => link.href)
            .filter(Boolean)
        ),
      ];
      if (!canonicals.length) findings.push({ check: "page", url, detail: "No canonical link." });
      else if (canonicals.length > 1) findings.push({ check: "page", url, detail: `Several canonicals: ${canonicals.join(", ")}` });
      else if (!sameUrl(new URL(canonicals[0], url).href, url)) {
        findings.push({ check: "page", url, detail: `Canonical points elsewhere: ${canonicals[0]}` });
      }
      for (const problem of structuredDataProblems(html)) findings.push({ check: "structured-data", url, ...problem });
    } else {
      await response.body?.cancel();
    }
  } catch (error) {
    findings.push({ check: "page", url, detail: `Fetch failed: ${error instanceof Error ? error.message : String(error)}` });
  }
  return { result: { url, status, ok: !findings.some(isError) }, findings };
}

async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await fn(items[index]);
      }
    })
  );
  return results;
}

const isListing = (loc: string) => /\/properties\/[^/]+/.test(new URL(loc).pathname);

/** Always the newest listings, then the section pages, then a random spread of everything else. */
function pickSample(entries: SitemapEntry[], total: number, recent: number) {
  const chosen = new Set<string>();
  entries
    .filter((e) => isListing(e.loc))
    .sort((a, b) => (b.lastmod ?? 0) - (a.lastmod ?? 0))
    .slice(0, recent)
    .forEach((e) => chosen.add(e.loc));
  const rest = entries.filter((e) => !chosen.has(e.loc));
  const sections = rest.filter((e) => new URL(e.loc).pathname.split("/").filter(Boolean).length <= 1);
  const others = rest.filter((e) => !sections.includes(e)).sort(() => Math.random() - 0.5);
  for (const e of [...sections, ...others]) {
    if (chosen.size >= total) break;
    chosen.add(e.loc);
  }
  return [...chosen];
}

/* ───────────────────────────── Run ───────────────────────────── */

export async function runSeoHealth(baseUrl: string, options: Options = {}): Promise<SeoHealthReport> {
  const base = baseUrl.replace(/\/+$/, "");
  const findings: SeoFinding[] = [];
  const report: SeoHealthReport = {
    ok: false,
    base,
    checkedAt: new Date().toISOString(),
    sitemap: { status: null, urls: 0, listings: 0 },
    robots: { status: null },
    pages: [],
    findings,
  };

  let entries: SitemapEntry[] = [];
  try {
    const response = await get(`${base}/sitemap.xml`);
    report.sitemap.status = response.status;
    if (response.status !== 200) {
      findings.push({ check: "sitemap", url: `${base}/sitemap.xml`, detail: `Returns ${response.status}${response.headers.get("location") ? ` (redirects to ${response.headers.get("location")})` : ""}.` });
    } else {
      const parsed = checkSitemapXml(await response.text(), base);
      entries = parsed.entries;
      findings.push(...parsed.findings);
    }
  } catch (error) {
    findings.push({ check: "sitemap", detail: `Could not fetch the sitemap: ${error instanceof Error ? error.message : String(error)}` });
  }
  report.sitemap.urls = entries.length;
  report.sitemap.listings = entries.filter((e) => isListing(e.loc)).length;

  try {
    const response = await get(`${base}/robots.txt`);
    report.robots.status = response.status;
    // Google treats a 5xx robots.txt as "disallow everything"; a 4xx means no rules at all.
    if (response.status >= 500) findings.push({ check: "robots", detail: `robots.txt returns ${response.status}; Google stops crawling the site.` });
    else if (response.status === 200) findings.push(...checkRobots(await response.text()));
    else if (response.status >= 300 && response.status < 400) findings.push({ check: "robots", detail: `robots.txt redirects (${response.status}).` });
  } catch (error) {
    findings.push({ check: "robots", detail: `Could not fetch robots.txt: ${error instanceof Error ? error.message : String(error)}` });
  }

  const sample = pickSample(entries, options.sample ?? 40, options.recentListings ?? 10);
  const checked = await mapLimited(sample, CONCURRENCY, checkPage);
  report.pages = checked.map((c) => c.result);
  findings.push(...checked.flatMap((c) => c.findings));

  report.ok = !findings.some(isError);
  return report;
}

/** A short plain-text summary for a notification or a terminal. */
export function summariseFindings(report: SeoHealthReport, limit = 6) {
  const lines = [...report.findings].sort((a, b) => Number(isError(b)) - Number(isError(a))).slice(0, limit).map((f) => `• ${f.url ? `${f.url}: ` : ""}${f.detail}`);
  const more = report.findings.length - lines.length;
  return [...lines, ...(more > 0 ? [`…and ${more} more.`] : [])].join("\n");
}
