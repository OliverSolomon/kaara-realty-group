import type { MetadataRoute } from 'next';
import { client } from '@/sanity/lib/client';
import { SITE_URL, publicUrl } from '@/lib/seo';

// Single source of truth, so the sitemap can never disagree with the
// canonical tags or the structured data.
const baseUrl = SITE_URL;

export const revalidate = 3600;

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

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let properties: { slug: string; _updatedAt: string }[] = [];
  let insights: { slug: string; _updatedAt: string }[] = [];
  try {
    [properties, insights] = await Promise.all([
      client.fetch<{ slug: string; _updatedAt: string }[]>(
        `*[_type == "property" && defined(slug.current)]{"slug": slug.current, _updatedAt}`
      ),
      client.fetch<{ slug: string; _updatedAt: string }[]>(
        `*[_type == "post" && defined(slug.current)]{"slug": slug.current, _updatedAt}`
      ),
    ]);
  } catch {
    // A sitemap without listings is better than a build that fails on it.
  }

  // Static pages used to carry the request time, which changes on every fetch and teaches Google to ignore lastmod.
  // Pages that list content take the newest listing or article date; the rest send none.
  const listings = newest(properties.map((p) => p._updatedAt));
  const articles = newest(insights.map((p) => p._updatedAt));

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: baseUrl, changeFrequency: 'daily' as const, priority: 1, ...listings },
    { url: `${baseUrl}/properties`, changeFrequency: 'daily' as const, priority: 0.95, ...listings },
    { url: `${baseUrl}/buy`, changeFrequency: 'daily' as const, priority: 0.9 },
    { url: `${baseUrl}/sell`, changeFrequency: 'weekly' as const, priority: 0.9 },
    { url: `${baseUrl}/stay`, changeFrequency: 'weekly' as const, priority: 0.9 },
    { url: `${baseUrl}/world-of-kaara`, changeFrequency: 'monthly' as const, priority: 0.7 },
    { url: `${baseUrl}/market-insights`, changeFrequency: 'weekly' as const, priority: 0.7, ...articles },
    { url: `${baseUrl}/contact`, changeFrequency: 'monthly' as const, priority: 0.6 },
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
