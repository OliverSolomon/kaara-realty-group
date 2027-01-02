import "server-only";
import { client } from "@/sanity/lib/client";
import type { AdListing } from "@/lib/google/adFromListing";

/** Listings read fresh (not from the CDN) for Search and Google Ads, newest change first. Published documents only. */
const fresh = client.withConfig({ useCdn: false });

const FIELDS = `{
  "id": _id,
  "slug": slug.current,
  title,
  listingType,
  "price": price.amount,
  "currency": price.currency,
  "nightly": dailyRate.amount,
  "nightlyCurrency": dailyRate.currency,
  bedrooms,
  bathrooms,
  sizeSqm,
  propertyType,
  location,
  "district": district->name,
  details,
  shortDescription,
  ownerVetted,
  "updatedAt": _updatedAt
}`;

export async function adListings(): Promise<AdListing[]> {
  return fresh.fetch<AdListing[]>(`*[_type == "property" && defined(slug.current)] | order(_updatedAt desc) ${FIELDS}`);
}

export async function adListing(slug: string): Promise<AdListing | null> {
  if (!slug) return null;
  return fresh.fetch<AdListing | null>(`*[_type == "property" && slug.current == $slug][0] ${FIELDS}`, { slug });
}

/** A Market Insights article, for promoting it with a Search ad. */
export interface AdPost {
  id: string;
  slug: string;
  title: string | null;
  excerpt: string | null;
  category: string | null;
}

const POST_FIELDS = `{ "id": _id, "slug": slug.current, title, excerpt, category }`;

export async function adPosts(): Promise<AdPost[]> {
  return fresh.fetch<AdPost[]>(`*[_type == "post" && defined(slug.current) && !(_id in path("drafts.**"))] | order(publishedAt desc) ${POST_FIELDS}`);
}

export async function adPost(slug: string): Promise<AdPost | null> {
  if (!slug) return null;
  return fresh.fetch<AdPost | null>(`*[_type == "post" && slug.current == $slug && !(_id in path("drafts.**"))][0] ${POST_FIELDS}`, { slug });
}
