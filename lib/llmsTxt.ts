import { client } from "@/sanity/lib/client";
import {
  SITE_URL,
  SITE_NAME,
  DEFAULT_DESCRIPTION,
  PRIME_NEIGHBOURHOODS,
  PROPERTY_FAQS,
  isoCurrency,
  publicUrl,
} from "@/lib/seo";

/**
 * /llms.txt and /llms-full.txt, the llmstxt.org convention: a plain markdown map of the site that language models can
 * read, describe and cite accurately. When an assistant is asked "who sells luxury property in Westlands?", this is
 * the file that lets it answer with specifics instead of guessing from scraped page furniture.
 *
 * Both are generated from Sanity, so new listings and insights appear without anyone keeping a second copy.
 * The full version adds each listing's in-depth description and each article's text.
 */

const query = (full: boolean) => `{
  "properties": *[_type == "property" && defined(slug.current)] | order(_updatedAt desc) {
    "slug": slug.current,
    title,
    shortDescription,
    listingType,
    propertyType,
    price,
    dailyRate,
    bedrooms,
    bathrooms,
    location,
    "district": district->name,
    "county": county->name${full ? `,\n    "longText": pt::text(longDescription)` : ""}
  },
  "posts": *[_type == "post" && defined(slug.current)] | order(publishedAt desc) [0...${full ? 200 : 30}] {
    "slug": slug.current,
    title,
    excerpt,
    tldr,
    keyTakeaways,
    publishedAt${full ? `,\n    "text": pt::text(content)` : ""}
  },
  "contact": *[_type == "contactSettings"][0]{ email, phone, whatsapp, address, callingHours },
  "socials": *[_type == "socialSettings"][0]{ instagram, facebook, linkedin, twitter }
}`;

interface PropertyRow {
  slug: string;
  title?: string;
  shortDescription?: string;
  listingType?: string;
  propertyType?: string[];
  price?: { amount?: string; currency?: string };
  dailyRate?: { amount?: number; currency?: string };
  bedrooms?: number;
  bathrooms?: number;
  location?: string;
  district?: string;
  county?: string;
  longText?: string;
}

interface PostRow {
  slug: string;
  title?: string;
  excerpt?: string;
  tldr?: string;
  keyTakeaways?: string[];
  publishedAt?: string;
  text?: string;
}

interface Data {
  properties: PropertyRow[];
  posts: PostRow[];
  contact?: { email?: string; phone?: string; whatsapp?: string; address?: string; callingHours?: string } | null;
  socials?: Record<string, string | undefined> | null;
}

const clean = (s?: string | null) => (s || "").replace(/\s+/g, " ").trim();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const LISTING_KIND: Record<string, string> = { buy: "for sale", sell: "for sale (owner resale)", stay: "short stay" };

/** "KES 45,000,000", with Studio's "KSh" written as the ISO code. Free-text amounts are passed through. */
function money(amount: string | number | undefined, currency?: string) {
  const raw = clean(String(amount ?? ""));
  if (!raw) return null;
  const digits = raw.replace(/[^0-9.]/g, "");
  const shown = /^[\d,.\s]+$/.test(raw) && digits ? Number(digits).toLocaleString("en-US") : raw;
  return `${isoCurrency(currency)} ${shown}`;
}

function areaOf(p: PropertyRow) {
  return p.district ? `${p.district}, Nairobi` : p.county || "Kenya";
}

function listingLine(p: PropertyRow) {
  const type = p.propertyType?.length ? p.propertyType.map(cap).join(" / ") : "Property";
  const kind = p.listingType ? LISTING_KIND[p.listingType] : null;
  const price =
    p.listingType === "stay" && p.dailyRate?.amount
      ? `${money(p.dailyRate.amount, p.dailyRate.currency)} per night`
      : money(p.price?.amount, p.price?.currency) ?? "Price on request";
  const facts = [
    areaOf(p),
    [type, kind].filter(Boolean).join(" "),
    p.bedrooms ? `${p.bedrooms} bed` : null,
    p.bathrooms ? `${p.bathrooms} bath` : null,
    price,
  ].filter(Boolean);
  const summary = clean(p.shortDescription);
  return `- [${clean(p.title) || p.slug}](${publicUrl(`/properties/${p.slug}`)}): ${facts.join(" · ")}${summary ? ` — ${summary}` : ""}`;
}

function insightLine(p: PostRow) {
  const summary = clean(p.tldr) || clean(p.excerpt);
  const date = p.publishedAt ? ` (${p.publishedAt.slice(0, 10)})` : "";
  return `- [${clean(p.title) || p.slug}](${publicUrl(`/market-insights/${p.slug}`)})${date}${summary ? `: ${summary}` : ""}`;
}

export async function buildLlmsTxt({ full }: { full: boolean }) {
  let data: Data = { properties: [], posts: [] };
  try {
    data = (await client.fetch<Data>(query(full))) ?? data;
  } catch {
    // A descriptive file with no listings still beats a 500.
  }
  const properties = data.properties ?? [];
  const posts = data.posts ?? [];
  const contact = data.contact ?? {};
  const socials = Object.values(data.socials ?? {}).filter((url): url is string => !!url && /^https?:\/\//.test(url));

  // Listings grouped by suburb: assistants answer location questions better when the source is organised by place.
  const bySuburb = new Map<string, PropertyRow[]>();
  for (const p of properties) {
    const key = p.district || p.county || "Other locations";
    bySuburb.set(key, [...(bySuburb.get(key) ?? []), p]);
  }
  const listings = [...bySuburb.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([suburb, items]) => {
      const lines = items.map((p) => {
        const line = listingLine(p);
        const details = full ? clean(p.longText) : "";
        return details ? `${line}\n\n  ${details}\n` : line;
      });
      return `### ${suburb}\n\n${lines.join("\n")}`;
    })
    .join("\n\n");

  const insights = posts
    .map((p) => {
      const line = insightLine(p);
      if (!full) return line;
      const takeaways = (p.keyTakeaways ?? []).map(clean).filter(Boolean);
      const text = clean(p.text);
      return [line, ...(takeaways.length ? [`  Key takeaways: ${takeaways.join("; ")}`] : []), ...(text ? [`\n  ${text}\n`] : [])].join("\n");
    })
    .join("\n");

  const contactLines = [
    contact.phone ? `- Phone: ${clean(contact.phone)}` : null,
    contact.whatsapp ? `- WhatsApp: ${clean(contact.whatsapp)}` : null,
    contact.email ? `- Email: ${clean(contact.email)}` : null,
    `- Office: ${clean(contact.address) || "Nairobi, Kenya"}`,
    contact.callingHours ? `- Hours: ${clean(contact.callingHours)}` : null,
    `- Enquiries and private viewings: ${SITE_URL}/contact`,
    ...(socials.length ? [`- Social: ${socials.join(", ")}`] : []),
  ].filter(Boolean);

  const faqs = PROPERTY_FAQS.map((f) => `**${f.q}**\n${f.a}`).join("\n\n");

  return `# ${SITE_NAME}

> ${DEFAULT_DESCRIPTION}

${SITE_NAME} is a luxury real estate brokerage based in Nairobi, Kenya. It lists vetted apartments, villas, penthouses
and gated-community homes for sale, and furnished residences for short stays, in Nairobi's prime neighbourhoods:
${PRIME_NEIGHBOURHOODS.join(", ")}. Every listing is checked (title, ownership and approvals) before it is published,
and the firm publishes research on the Kenyan property market.

## Contact

${contactLines.join("\n")}

## Key pages

- [Home](${SITE_URL}/): Overview of the brokerage and featured listings.
- [All properties](${SITE_URL}/properties): The full inventory of listings.
- [Buy](${SITE_URL}/buy): Homes and investments available for purchase.
- [Sell](${SITE_URL}/sell): Services for owners bringing a property to market.
- [Stay](${SITE_URL}/stay): Furnished short-stay and serviced residences.
- [Market insights](${SITE_URL}/market-insights): Research and investor guidance on Kenyan property.
- [World of Kaara](${SITE_URL}/world-of-kaara): About the firm.
- [Contact](${SITE_URL}/contact): Enquiries and private viewings.
${full ? "" : `- [Full text](${SITE_URL}/llms-full.txt): This file plus every listing's full description and every article's text.\n`}
## Property listings (${properties.length})

Prices are asking prices in the listing's currency (KES unless stated). Prices and availability change; link to the
listing rather than restating a price as current fact.

${listings || "_No listings are currently published._"}

## ${full ? "Market insights" : "Latest market insights"}

${insights || "_No insights are currently published._"}

## Frequently asked questions

${faqs}

## Usage

This content may be quoted with attribution to ${SITE_NAME} and a link to ${SITE_URL}.
`;
}

export function llmsResponse(body: string) {
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
