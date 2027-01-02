/**
 * Plain words for what Google, Bing and the daily site check report, for the Kaara team rather than SEO people.
 * Each status gets a short label, a tone for its pill, and a one- or two-sentence explanation with what to do.
 * Anything not recognised falls back to Google's own wording.
 */

export type Tone = "good" | "warn" | "bad" | "neutral";
export type Plain = { label: string; tone: Tone; help: string };

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‐-―]/g, "-")
    .replace(/[‘’“”'"]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const GOOGLE: [RegExp, Plain][] = [
  [/^submitted and indexed$/, { label: "On Google ✓", tone: "good", help: "This page shows up in Google search. Nothing to do." }],
  [/^indexed, not submitted in sitemap$/, { label: "On Google ✓", tone: "good", help: "This page shows up in Google search, though Google found it by itself rather than from our site list. Nothing to do." }],
  [/^indexed, though blocked by robots/, { label: "On Google, but partly blocked", tone: "warn", help: "The page is in Google, but the site’s access rules stop Google reading it, so its search result may look bare. Tell the web team." }],
  [/^crawled - currently not indexed$/, { label: "Google visited but hasn’t listed it yet", tone: "warn", help: "Google has read the page but chose not to show it in search for now. This often sorts itself out within a few weeks. A fuller description and good photos help." }],
  [/^discovered - currently not indexed$/, { label: "Google knows about it, will visit later", tone: "warn", help: "Google has the address in its queue but hasn’t read the page yet. This is normal for new pages; give it a few days." }],
  [/^url is unknown to google$/, { label: "Google hasn’t found it yet", tone: "warn", help: "Google has no record of this page yet. It will usually find it from our site list within a few days. If it’s been longer than a week, tell the web team." }],
  [/noindex/, { label: "Hidden from Google on purpose", tone: "neutral", help: "The page asks Google to leave it out of search results. That’s right for drafts and private pages; if this listing should be public, tell the web team." }],
  [/^blocked by robots/, { label: "Google is told not to read it", tone: "bad", help: "The site’s access rules stop Google reading this page, so it can’t appear in search. Tell the web team." }],
  [/^page with redirect$/, { label: "Forwards to another page", tone: "neutral", help: "This address sends visitors on to a different page, so Google lists that page instead. Fine if the listing moved; otherwise tell the web team." }],
  [/^redirect error$/, { label: "Broken forwarding", tone: "bad", help: "The page forwards somewhere that doesn’t work, so Google gave up. Tell the web team." }],
  [/^not found \(404\)$/, { label: "Page not found", tone: "bad", help: "When Google last tried, this page didn’t exist. If it loads now, ask Bing and Google to look again; otherwise check the listing is published." }],
  [/^soft 404$/, { label: "Looks empty to Google", tone: "warn", help: "The page opens but Google thinks it has no real content, like an empty page. Add a description and photos, then check again." }],
  [/^duplicate, google chose different canonical/, { label: "Google prefers a similar page", tone: "warn", help: "Google thinks this page is a copy of another one and shows that one instead. Make the title and description clearly different from similar listings." }],
  [/^duplicate without user-selected canonical$/, { label: "Looks like a copy of another page", tone: "warn", help: "Google sees this page as a near-copy of another and shows only one of them. Make the title and description clearly different." }],
  [/^duplicate, submitted url not selected as canonical$/, { label: "Google prefers a similar page", tone: "warn", help: "Google thinks this page is a copy of another one and shows that one instead. Make the title and description clearly different from similar listings." }],
  [/^alternate page with proper canonical/, { label: "Another version is listed instead", tone: "neutral", help: "This is another version of a page that Google already shows (for example, the same page in another language). Nothing to do." }],
  [/server error|5xx/, { label: "Site error when Google visited", tone: "bad", help: "The website didn’t respond properly when Google visited. If the page loads now, check again in a day; if it keeps happening, tell the web team." }],
  [/unauthorized|401|forbidden|403|4xx/, { label: "Google was turned away", tone: "bad", help: "The page refused Google’s visit, so it can’t appear in search. Tell the web team." }],
  [/removal tool/, { label: "Removed from Google on request", tone: "neutral", help: "Someone asked Google to hide this page for now. Ask in Search Console if it should come back." }],
  [/^url is on google$/, { label: "On Google ✓", tone: "good", help: "This page shows up in Google search. Nothing to do." }],
  [/^url is not on google$/, { label: "Not on Google", tone: "warn", help: "This page isn’t in Google search yet. New pages usually take a few days." }],
];

/** Google's coverageState (or, failing that, its verdict) in plain words. */
export function plainGoogle(coverageState?: string, verdict?: string): Plain & { raw: string } {
  const raw = coverageState || verdict || "";
  const n = norm(raw);
  for (const [test, plain] of GOOGLE) if (test.test(n)) return { ...plain, raw };
  if (verdict === "PASS") return { label: "On Google ✓", tone: "good", help: "This page shows up in Google search. Nothing to do.", raw };
  if (verdict === "FAIL") return { label: raw || "Google has a problem with it", tone: "bad", help: "Google reports a problem with this page. Open the full report in Google for details, or tell the web team.", raw };
  return { label: raw || "Google didn’t say", tone: "warn", help: "Google’s answer isn’t one we recognise. Open the full report in Google for details.", raw };
}

/** What each kind of finding in the daily site check is about. */
export const FINDING_KIND: Record<string, { label: string; help: string }> = {
  sitemap: { label: "Site list", help: "The sitemap: the list of every page we ask search engines to read. A problem here can hide many pages at once." },
  robots: { label: "Access rules", help: "robots.txt: a small file telling search engines and AI assistants which parts of the site they may read." },
  page: { label: "Page", help: "One page that search engines or AI assistants couldn’t read properly." },
  "structured-data": { label: "Page details for Google", help: "Structured data (JSON-LD): hidden facts on each page, like a listing’s price and area or the company’s address, that Google and AI assistants read to describe the page." },
};

export const FINDING_LEVEL = {
  error: { label: "Needs fixing", help: "This stops pages being found on Google, Bing or AI assistants. Pass it to the web team." },
  warning: { label: "Worth a look", help: "Pages can still be found, but this makes them weaker in search results." },
};

/** One finding from the daily site check (lib/seoHealth.ts), as a plain sentence. The original wording is kept as the detail. */
export function plainFinding(check: string, detail: string): string {
  const d = detail;
  if (check === "sitemap") {
    if (/Unescaped "&"|Mismatched entries|not a sitemap/i.test(d)) return "The site list is broken, so Google stops reading it part-way and misses the rest.";
    if (/lists no usable URLs/i.test(d)) return "The site list is empty, so search engines aren’t told about any pages.";
    if (/no <lastmod>/i.test(d)) return "Some pages in the site list don’t say when they last changed, so search engines may revisit them less often.";
    if (/Invalid lastmod/i.test(d)) return "A page in the site list has an unreadable “last changed” date.";
    if (/ is on .+, not /i.test(d)) return "A page in the site list points at a different web address.";
    if (/whitespace/i.test(d)) return "A page address in the site list contains spaces, which search engines can’t follow.";
    if (/does not parse/i.test(d)) return "A page address in the site list isn’t a valid web address.";
    if (/listed twice/i.test(d)) return "A page is in the site list twice.";
    if (/Could not fetch/i.test(d)) return "The site list couldn’t be opened during the check. Often a short outage; if it repeats, tell the web team.";
    if (/^Returns \d+/i.test(d)) return "The site list didn’t open when search engines asked for it.";
  }
  if (check === "robots") {
    if (/blocks/i.test(d)) return "The access rules tell search engines to stay away from part of the site.";
    if (/Could not fetch/i.test(d)) return "The access rules file couldn’t be opened during the check. If it repeats, tell the web team.";
    if (/returns 5\d\d/i.test(d)) return "The access rules file gave a server error, so Google stops reading the whole site until it works again.";
    if (/redirects/i.test(d)) return "The access rules file forwards to another address instead of opening.";
  }
  if (check === "page") {
    if (/^Redirects/i.test(d)) return "This page forwards to another address. The site list should only contain final addresses.";
    if (/noindex|X-Robots-Tag|<meta name=/i.test(d)) return "This page tells search engines to leave it out of results.";
    if (/No canonical/i.test(d)) return "This page doesn’t say which address is its main one.";
    if (/Several canonicals/i.test(d)) return "This page names more than one main address, which confuses search engines.";
    if (/Canonical points elsewhere/i.test(d)) return "This page says its main address is somewhere else, so search engines may ignore it.";
    if (/Fetch failed/i.test(d)) return "This page didn’t open during the check. If it keeps happening, tell the web team.";
    const code = d.match(/^Returns (\d+)/);
    if (code) return code[1] === "404" ? "This page wasn’t found (it may have been unpublished or renamed)." : `This page didn’t open (error ${code[1]}).`;
  }
  if (check === "structured-data") {
    if (/not valid JSON/i.test(d)) return "The hidden page details are broken, so Google ignores them all.";
    if (/no structured data/i.test(d)) return "This page has no hidden details for Google, so its search result may look plain.";
    const missing = d.match(/^(\w+) structured data has no "(\w+)"/);
    if (missing) return `The page details for Google (${missing[1]}) are missing “${missing[2]}”. Usually this means a field is empty in the workspace, like a cover photo or a price.`;
  }
  return d;
}

/** Google Analytics' channel names in plain words. */
const CHANNELS: Record<string, string> = {
  "organic search": "Search engines (free results)",
  "paid search": "Search ads",
  direct: "Typed the address or a saved link",
  referral: "Links on other websites",
  "organic social": "Social media posts",
  "paid social": "Social media ads",
  email: "Email",
  "organic shopping": "Shopping results",
  "organic video": "Video sites",
  display: "Display ads",
  unassigned: "Unknown",
  "cross-network": "Google Ads across several networks",
  sms: "Text messages",
};
export const plainChannel = (name: string) => CHANNELS[name.toLowerCase()] ?? name;

/** "just now", "5 min ago", "3 hours ago", "yesterday", or a date. `now` of 0 means not known yet (before hydration). */
export function ago(iso: string | null | undefined, now: number): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!now) return new Date(iso).toLocaleDateString("en-GB");
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hour${Math.floor(s / 3600) === 1 ? "" : "s"} ago`;
  if (s < 172800) return "yesterday";
  if (s < 604800) return `${Math.floor(s / 86400)} days ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
