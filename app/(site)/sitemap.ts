import type { MetadataRoute } from 'next';
import { client } from '@/sanity/lib/client';
import { SITE_URL, publicUrl } from '@/lib/seo';

// Single source of truth, so the sitemap can never disagree with the
// canonical tags or the structured data.
const baseUrl = SITE_URL;

export const revalidate = 3600;

/** Matches the "Last updated" date on /privacy and /terms. */
const LEGAL_UPDATED = '2027-01-02';

/**
 * Next writes sitemap URLs into the XML without escaping them. One listing's slug held spaces and a bare "&", which made
 * the whole file invalid, so Google could read none of it. Encode each path segment and escape "&".
 */
const xmlSafe = (url: string) => url.replace(/&(?!amp;|lt;|gt;|quot;|apos;)/g, '&amp;');
const pageUrl = (path: string) => xmlSafe(publicUrl(path));

/** The newest of these dates, or nothing. A lastmod is only worth sending when it is a real content date. */
const newest = (dates: string[]) => {
  const times = dates.map((d) => Date.parse(d)).filter((t) => !Number.isNaN(t));
  return times.length ? { lastModified: new Date(Math.max(...times)) } : {};
};

/** The page documents behind the fixed pages, whose edit time is the page's own. */
const PAGE_TYPES = ['buyPage', 'sellPage', 'stayPage', 'aboutPage', 'contactSettings', 'heroSection', 'secondarySection', 'propertiesSection', 'experienceSection', 'closingSection'];
const HOME_TYPES = ['heroSection', 'secondarySection', 'propertiesSection', 'experienceSection', 'closingSection'];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let properties: { slug: string; listingType?: string; _updatedAt: string }[] = [];
  let insights: { slug: string; _updatedAt: string }[] = [];
  let pages: { _type: string; _updatedAt: string }[] = [];
  try {
    [properties, insights, pages] = await Promise.all([
      client.fetch<{ slug: string; listingType?: string; _updatedAt: string }[]>(
        `*[_type == "property" && defined(slug.current)]{"slug": slug.current, listingType, _updatedAt}`
      ),
      client.fetch<{ slug: string; _updatedAt: string }[]>(
        `*[_type == "post" && defined(slug.current)]{"slug": slug.current, _updatedAt}`
      ),
      client.fetch<{ _type: string; _updatedAt: string }[]>(`*[_type in $types]{_type, _updatedAt}`, { types: PAGE_TYPES }),
    ]);
  } catch {
    // A sitemap without listings is better than a build that fails on it.
  }

  // Static pages used to carry the request time, which changes on every fetch and teaches Google to ignore lastmod.
  // Every URL now carries a real content date: a fixed page its own last edit, and a page that lists listings or
  // articles the newest of that edit and what it lists. Because the daily IndexNow catch-up re-sends every URL whose
  // lastmod moved in 48 hours, those list pages are re-sent too. A page never edited falls back to the newest edit on
  // the site, so no URL goes without a date.
  const dates = (...types: string[]) => pages.filter((p) => types.includes(p._type)).map((p) => p._updatedAt);
  const ofType = (type: string) => properties.filter((p) => p.listingType === type).map((p) => p._updatedAt);
  const everything = [...properties, ...insights, ...pages].map((p) => p._updatedAt);
  const dated = (list: string[]) => {
    const found = newest(list);
    return 'lastModified' in found ? found : newest(everything);
  };
  const listings = properties.map((p) => p._updatedAt);

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: baseUrl, changeFrequency: 'daily' as const, priority: 1, ...dated([...listings, ...dates(...HOME_TYPES)]) },
    { url: `${baseUrl}/properties`, changeFrequency: 'daily' as const, priority: 0.95, ...dated(listings) },
    { url: `${baseUrl}/buy`, changeFrequency: 'daily' as const, priority: 0.9, ...dated([...ofType('buy'), ...dates('buyPage')]) },
    { url: `${baseUrl}/sell`, changeFrequency: 'weekly' as const, priority: 0.9, ...dated([...ofType('sell'), ...dates('sellPage')]) },
    { url: `${baseUrl}/stay`, changeFrequency: 'weekly' as const, priority: 0.9, ...dated([...ofType('stay'), ...dates('stayPage')]) },
    { url: `${baseUrl}/world-of-kaara`, changeFrequency: 'monthly' as const, priority: 0.7, ...dated(dates('aboutPage')) },
    { url: `${baseUrl}/market-insights`, changeFrequency: 'weekly' as const, priority: 0.7, ...dated(insights.map((p) => p._updatedAt)) },
    { url: `${baseUrl}/contact`, changeFrequency: 'monthly' as const, priority: 0.6, ...dated(dates('contactSettings')) },
    // The legal pages are static; their lastmod is the "Last updated" date printed on each page.
    { url: `${baseUrl}/privacy`, changeFrequency: 'yearly' as const, priority: 0.2, lastModified: new Date(LEGAL_UPDATED) },
    { url: `${baseUrl}/terms`, changeFrequency: 'yearly' as const, priority: 0.2, lastModified: new Date(LEGAL_UPDATED) },
  ];

  return [
    ...staticRoutes,
    ...properties.map((p) => ({
      url: pageUrl(`/properties/${p.slug}`),
      lastModified: new Date(p._updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    ...insights.map((p) => ({
      url: pageUrl(`/market-insights/${p.slug}`),
      lastModified: new Date(p._updatedAt),
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
  ];
}
