import { requireAdmin } from "@/lib/auth/admin";
import { getPool } from "@/lib/db";
import type { PostRow } from "@/app/admin/posts-actions";
import type { Channel } from "@/lib/social/channels";
import { sanityWriter } from "@/lib/sanityAdmin";
import { SHARE_ORIGIN } from "@/lib/seo";
import PostsApp, { type PostSeed } from "./PostsApp";

/** Prefills a social post from a published Market Insight. */
async function insightSeed(id?: string): Promise<PostSeed | null> {
  if (!id || !/^[A-Za-z0-9_-]{1,120}$/.test(id)) return null;
  const insight = await sanityWriter().fetch<{ title?: string; slug?: string; excerpt?: string; tldr?: string; cover?: string } | null>(
    `*[_type == "post" && _id == $id][0]{ title, "slug": slug.current, excerpt, tldr, "cover": coverImage.asset->url }`,
    { id }
  );
  if (!insight?.slug) return null;
  const summary = (insight.excerpt || insight.tldr || "").trim();
  return {
    title: insight.title ?? "Market Insight",
    body: [insight.title, summary].filter(Boolean).join("\n\n"),
    linkUrl: `${SHARE_ORIGIN}/market-insights/${encodeURIComponent(insight.slug)}`,
    media: insight.cover ? [insight.cover] : [],
  };
}

/** Prefills a social post from a published listing: what and where, the price, a short summary, the first photo and its link. */
async function listingSeed(id?: string): Promise<PostSeed | null> {
  if (!id || !/^[A-Za-z0-9_-]{1,120}$/.test(id)) return null;
  const p = await sanityWriter().fetch<{
    title?: string; slug?: string; listingType?: string; district?: string; location?: string; details?: string; shortDescription?: string;
    price?: string; currency?: string; nightly?: number | string; nightlyCurrency?: string; bedrooms?: number; bathrooms?: number; image?: string;
  } | null>(
    `*[_type == "property" && _id == $id][0]{
      title, "slug": slug.current, listingType, "district": district->name, location, details, shortDescription,
      "price": price.amount, "currency": price.currency, "nightly": dailyRate.amount, "nightlyCurrency": dailyRate.currency, bedrooms, bathrooms,
      "image": coalesce(image.asset->url, image.externalUrl, media[_type == "image"][0].asset->url, media[_type == "externalImage"][0].url)
    }`,
    { id }
  );
  if (!p?.slug) return null;
  const kind = p.listingType === "stay" ? "Short stay" : p.listingType === "sell" ? "Owner resale" : "For sale";
  const area = (p.district || p.location?.split(",")[0] || "Nairobi").trim();
  const money = (amount: unknown, currency?: string) => {
    const n = Number(String(amount ?? "").replace(/[^0-9.]/g, ""));
    return n ? `${(currency || "KES").toUpperCase()} ${n.toLocaleString("en-US")}` : "";
  };
  const price = p.listingType === "stay" ? (money(p.nightly, p.nightlyCurrency || p.currency) ? `${money(p.nightly, p.nightlyCurrency || p.currency)} a night` : "") : money(p.price, p.currency);
  const facts = [p.details || (p.bedrooms ? `${p.bedrooms} bed` : ""), p.bathrooms ? `${p.bathrooms} bath` : ""].filter(Boolean).join(" · ");
  return {
    title: p.title ?? "Listing",
    body: [`${kind} in ${area}: ${p.title ?? ""}`.trim(), [price, facts].filter(Boolean).join(" · "), (p.shortDescription ?? "").trim(), "Private viewings by appointment. Message us to book."].filter(Boolean).join("\n\n"),
    linkUrl: `${SHARE_ORIGIN}/properties/${encodeURIComponent(p.slug)}`,
    media: p.image ? [p.image] : [],
  };
}

export default async function PostsPage({ searchParams }: { searchParams: Promise<{ insight?: string; listing?: string }> }) {
  await requireAdmin("posts");
  const { insight, listing } = await searchParams;
  // "Share on social" quick actions open here with every connected account ticked, ready to review and publish.
  const seed = (await listingSeed(listing)) ?? (await insightSeed(insight));
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured");
  const [posts, connections] = await Promise.all([
    pool.query<PostRow>(
      `SELECT id, title, body, channels, media, variants, link_url, status, scheduled_for, posted_at, results
       FROM content_posts ORDER BY COALESCE(scheduled_for, updated_at) DESC LIMIT 500`
    ),
    pool.query<{ channel: Channel; account_name: string | null; account_id: string }>(
      "SELECT channel, account_name, account_id FROM social_connections ORDER BY channel"
    ),
  ]);
  const initial = posts.rows.map((post) => ({
    ...post,
    scheduled_for: post.scheduled_for ? new Date(post.scheduled_for).toISOString() : null,
    posted_at: post.posted_at ? new Date(post.posted_at).toISOString() : null,
  }));
  return <PostsApp initialPosts={initial} connections={connections.rows} seed={seed} />;
}
