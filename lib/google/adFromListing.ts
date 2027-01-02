import { SITE_SHORT_NAME, publicUrl } from "@/lib/seo";

/** The listing fields a draft ad needs (lib/google/listings.ts reads them from Sanity). */
export interface AdListing {
  /** The Sanity document id, so a quick action elsewhere can open the builder on this listing. */
  id?: string;
  slug: string;
  title: string | null;
  listingType: "buy" | "sell" | "stay" | null;
  /** Free text in Studio ("8,300,000"); for a development it is the starting price of the smallest unit. */
  price: string | null;
  currency: string | null;
  /** Stay listings: the nightly rate. */
  nightly: number | null;
  nightlyCurrency: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  sizeSqm: number | null;
  propertyType: string[] | null;
  location: string | null;
  district: string | null;
  /** "1 BR  2BR 3BR" for developments with several unit types. */
  details: string | null;
  shortDescription: string | null;
  ownerVetted: boolean | null;
  updatedAt: string | null;
}

const KIND_LABEL = { buy: "For sale", sell: "Owner resale", stay: "Short stay" } as const;

/** Studio text often ends in a full stop ("Westlands, Nairobi."). */
const clean = (text?: string | null) => (text ?? "").replace(/\s+/g, " ").replace(/[.,\s]+$/, "").trim();

export const kindLabel = (l: Pick<AdListing, "listingType">) => KIND_LABEL[l.listingType ?? "buy"];

/** The neighbourhood: the district, or the first part of the typed location ("Karen, Nairobi" → "Karen"). */
export const areaOf = (l: Pick<AdListing, "district" | "location">) => clean(l.district) || clean(l.location?.split(",")[0]) || "Nairobi";

const cityOf = (l: AdListing) => {
  const parts = (l.location ?? "").split(",").map(clean).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : "Nairobi";
};

/** Bedroom counts a development offers, from the card details ("1 BR  2BR 3BR" → [1, 2, 3]). "Plus Studio" is part of one unit. */
const unitBeds = (details: string | null) =>
  [...new Set([...(details ?? "").replace(/plus\s+studio/gi, "").matchAll(/(\d+)\s*BR\b/gi)].map((m) => Number(m[1])))].sort((a, b) => a - b);

const amountOf = (value: string | number | null | undefined) => Number(String(value ?? "").replace(/[^0-9.]/g, "")) || 0;

/** "KSh 8.35M", "KSh 125M", "KSh 11,000", "USD 450K". */
function shortMoney(amount: number, currency?: string | null) {
  const code = (currency || "KES").trim().toUpperCase();
  const symbol = code === "KES" || code === "KSH" ? "KSh" : code;
  const trim = (n: number, digits: number) => String(Number(n.toFixed(digits)));
  if (amount >= 1_000_000) return `${symbol} ${trim(amount / 1_000_000, amount >= 100_000_000 ? 0 : 2)}M`;
  if (amount >= 100_000) return `${symbol} ${trim(amount / 1_000, 0)}K`;
  return `${symbol} ${amount.toLocaleString("en-US")}`;
}

const TYPES: Record<string, [string, string]> = {
  penthouse: ["Penthouse", "penthouses"],
  villa: ["Villa", "villas"],
  townhouse: ["Townhouse", "townhouses"],
  apartment: ["Apartment", "apartments"],
  warehouse: ["Warehouse", "warehouses"],
  commercial: ["Commercial Space", "commercial property"],
  land: ["Land", "land"],
  ranch: ["Ranch", "ranches"],
  farm: ["Farm", "farms"],
};

const fit = (text: string, max: number) => (text.length <= max ? text : "");
/** Shortens at a word boundary, so a long sentence becomes a usable description instead of being dropped. */
const clip = (text: string, max: number) => {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:.\s]+$/, "")}.`;
};
/** Google rejects headlines that differ only in case, so compare them case-insensitively. */
const unique = (items: string[]) => {
  const seen = new Set<string>();
  return items
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
};

/**
 * A first draft of a Search ad for a Kaara listing: headlines (≤30 characters), descriptions (≤90), display paths and
 * the keywords people in Kenya type for it. Staff edit it before anything is sent; checkAdCopy checks it again on save.
 */
export function adDraftFromListing(l: AdListing, brand = SITE_SHORT_NAME) {
  const stay = l.listingType === "stay";
  const resale = l.listingType === "sell";
  const title = clean(l.title) || l.slug;
  const area = areaOf(l);
  const city = cityOf(l);
  const areaLower = area.toLowerCase();
  const [type, typePlural] = TYPES[l.propertyType?.find((t) => TYPES[t] && t !== "apartment") ?? "apartment"] ?? TYPES.apartment;
  const isLand = type === "Land";
  const home = ["Penthouse", "Villa", "Townhouse", "Apartment"].includes(type);

  // Developments list several unit types at the smallest unit's price, so that price reads "From".
  const units = unitBeds(l.details);
  const many = !stay && units.length > 1;
  const beds = many ? `${units[0]}-${units[units.length - 1]} Bed` : l.bedrooms ? `${l.bedrooms}-Bed` : "";
  const bedsWord = many ? "" : l.bedrooms ? `${l.bedrooms} bedroom` : "";
  // One unit's size would mislead on a development with several unit types.
  const sizeLine = !many && l.sizeSqm ? fit(`${Math.round(l.sizeSqm).toLocaleString("en-US")} sqm${l.bathrooms ? `, ${l.bathrooms} Bath` : ""}`, 30) : "";

  const nightly = stay ? amountOf(l.nightly) || amountOf(l.price) : 0;
  const sale = stay ? 0 : amountOf(l.price);
  const price = stay
    ? nightly ? `${shortMoney(nightly, l.nightlyCurrency || l.currency)}/Night` : ""
    : sale ? `${many ? "From " : ""}${shortMoney(sale, l.currency)}` : "";

  const url = new URL(publicUrl(`/properties/${l.slug}`));
  url.searchParams.set("utm_source", "google");
  url.searchParams.set("utm_medium", "cpc");
  url.searchParams.set("utm_campaign", l.slug.replace(/\s+/g, "-").toLowerCase().slice(0, 100));

  const headlines = unique(
    stay
      ? [
          fit(`${area} Short Stay`, 30),
          fit(`${beds} ${type} ${area}`, 30),
          fit(`Serviced ${typePlural.replace(/^./, (c) => c.toUpperCase())} ${area}`, 30),
          fit(price, 30),
          fit(title, 30),
          fit(brand, 30),
          "Book Your Stay Direct",
          "Clear Nightly Rates",
          "WhatsApp Us to Book",
          sizeLine,
          fit(`Short Stays in ${city}`, 30),
        ]
      : [
          fit(`${beds} ${type} in ${area}`, 30),
          isLand ? fit(`Land For Sale in ${area}`, 30) : fit(`${typePlural.replace(/^./, (c) => c.toUpperCase())} For Sale ${area}`, 30),
          home ? fit(`Luxury Homes in ${area}`, 30) : "",
          fit(price, 30),
          fit(title, 30),
          fit(brand, 30),
          resale ? "Owner Resale Unit" : "",
          l.ownerVetted ? "Owner-Vetted Listing" : "",
          "Book a Private Viewing",
          "Talk to a Kaara Advisor",
          "Luxury Real Estate in Kenya",
          sizeLine,
        ]
  )
    .filter((h) => h.length <= 30)
    .slice(0, 15);

  const size = [l.bedrooms && !many ? `${l.bedrooms}-bed` : "", many ? `${units.join(", ").replace(/, (\d+)$/, " and $1")}-bed` : "", l.bathrooms && !many ? `${l.bathrooms}-bath` : ""].filter(Boolean).join(", ");
  const what = `${size ? `${size} ` : ""}${type.toLowerCase()}${many ? "s" : ""}`;
  const descriptions = unique(
    (stay
      ? [
          clip(`${what.replace(/^./, (c) => c.toUpperCase())} in ${area}, ${city}, for short stays${nightly ? ` at ${shortMoney(nightly, l.nightlyCurrency || l.currency)} a night` : ""}.`, 90),
          clip(`Book your stay directly with ${brand}. WhatsApp us for dates, photos and rates.`, 90),
          clip(l.shortDescription ?? "", 90),
          clip(`Furnished short stays in ${area}. Message us on WhatsApp to check your dates.`, 90),
        ]
      : [
          clip(`${what.replace(/^./, (c) => c.toUpperCase())} ${resale ? "for resale" : "for sale"} in ${area}, ${city}${sale ? `, ${many ? "from" : "at"} ${shortMoney(sale, l.currency)}` : ""}.`, 90),
          clip(`${brand}: luxury real estate in Kenya with clear prices. Book a private viewing.`, 90),
          clip(l.shortDescription ?? "", 90),
          clip(`Compare ${typePlural} in ${area} with clear prices. WhatsApp us for plans or a viewing.`, 90),
        ]
    ).filter((d) => d.length >= 25),
  ).slice(0, 4);

  const path1 = area.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 15);
  const path2 = stay ? "Short-Stay" : resale ? "Resale" : "For-Sale";

  const name = title.toLowerCase();
  const keywords = unique(
    stay
      ? [
          `short stay apartments ${areaLower}`,
          `${areaLower} short stay`,
          `airbnb ${areaLower}`,
          `serviced apartments ${areaLower}`,
          `furnished apartments ${areaLower}`,
          bedsWord ? `${bedsWord} airbnb ${areaLower}` : "",
          `short stay apartments ${city.toLowerCase()}`,
          `${name} ${areaLower}`,
        ]
      : [
          bedsWord ? `${bedsWord} ${type.toLowerCase()} for sale ${areaLower}` : "",
          `${typePlural} for sale in ${areaLower}`,
          `${areaLower} ${typePlural} for sale`,
          home ? `luxury ${typePlural} ${areaLower}` : "",
          `${typePlural} for sale ${city.toLowerCase()}`,
          `buy ${type.toLowerCase()} ${areaLower}`,
          `${name} ${areaLower}`,
          name.length >= 5 ? name : "",
        ],
  ).map((text) => ({ text, matchType: "PHRASE" as const }));

  const negatives = (stay ? ["for sale", "land", "plots", "jobs", "long term", "bedsitter"] : ["rent", "rental", "to let", "airbnb", "short stay", "land", "plots", "jobs", "bedsitter"]).filter(
    (n) => !(isLand && (n === "land" || n === "plots")),
  );

  return {
    name: `${title} · ${kindLabel(l)}`.slice(0, 120),
    adGroupName: `${beds ? `${beds} ` : ""}${type} ${area}`.slice(0, 80),
    dailyBudget: stay ? 1000 : 3000,
    ad: { headlines, descriptions, finalUrl: url.toString(), path1, path2 },
    keywords,
    negatives,
  };
}

const CATEGORY_LABEL: Record<string, [string, string]> = {
  "market-report": ["Market Report", "Market-Report"],
  "investor-guide": ["Investor Guide", "Investor-Guide"],
  "neighbourhood-study": ["Neighbourhood Study", "Area-Guide"],
  "company-note": ["Kaara Insights", "Insights"],
};

/**
 * A first draft of a Search ad for a Market Insights article: people searching the question it answers land on it,
 * then move on to listings. Same limits as listing ads, and staff edit it before anything is created.
 */
export function adDraftFromPost(p: { slug: string; title: string | null; excerpt?: string | null; category?: string | null }, brand = SITE_SHORT_NAME) {
  const title = clean(p.title) || p.slug;
  const [label, path2] = CATEGORY_LABEL[p.category ?? ""] ?? ["Market Insights", "Insights"];
  const url = new URL(publicUrl(`/market-insights/${p.slug}`));
  url.searchParams.set("utm_source", "google");
  url.searchParams.set("utm_medium", "cpc");
  url.searchParams.set("utm_campaign", `insight-${p.slug.replace(/\s+/g, "-").toLowerCase()}`.slice(0, 100));
  const words = title.replace(/[:?!,.]/g, "").split(/\s+/).filter(Boolean);
  const short = words.slice(0, 5).join(" ");
  const headlines = unique(
    [
      fit(title, 30),
      fit(short, 30),
      fit(`Nairobi ${label}`, 30),
      fit(`Kenya Property ${label}`, 30),
      "Luxury Real Estate in Kenya",
      "Read the Full Report",
      "Talk to a Kaara Advisor",
      "Clear Prices, Honest Advice",
      fit(brand, 30),
      "Browse Vetted Listings",
    ].filter((h) => h && h.length <= 30),
  ).slice(0, 15);
  const descriptions = unique(
    [
      clip(p.excerpt || title, 90),
      clip(`${label} from ${brand}: prices, areas and what to check before you buy in Kenya.`, 90),
      "Then browse vetted homes with clear asking prices. WhatsApp us for a viewing.",
    ].filter((d) => d.length >= 25),
  ).slice(0, 4);
  const stop = new Set(["the", "a", "an", "to", "of", "in", "before", "you", "your", "and", "for", "what", "how", "on", "is", "why"]);
  const core = words.map((w) => w.toLowerCase()).filter((w) => !stop.has(w)).slice(0, 4).join(" ");
  const keywords = unique([core, `${core} nairobi`, `nairobi property ${label.toLowerCase()}`, `kenya real estate ${label.toLowerCase()}`])
    .filter((k) => k.length > 3)
    .map((text) => ({ text, matchType: "PHRASE" as const }));
  return {
    name: `Insight · ${title}`.slice(0, 120),
    adGroupName: short.slice(0, 80) || "Insight",
    dailyBudget: 1000,
    ad: { headlines, descriptions, finalUrl: url.toString(), path1: "Insights", path2: path2.slice(0, 15) },
    keywords,
    negatives: ["jobs", "pdf", "free download", "course", "rent"],
  };
}
