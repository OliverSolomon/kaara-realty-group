import { randomUUID } from "node:crypto";
import { adminFromRequest, audit } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import { CmsError, getDocument, publishDocument, saveDraft } from "@/lib/cms/server";
import { sanityWriter } from "@/lib/sanityAdmin";

export const maxDuration = 30;

/** Kaara's three website sections: Buy (active listings), Sell (owner resale units) and Stay (short stays). */
const KINDS = ["buy", "sell", "stay"] as const;
const PROPERTY_TYPES = ["penthouse", "apartment", "villa", "townhouse", "warehouse", "commercial", "land", "ranch", "farm"];
const text = (value: unknown, max = 300) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const num = (value: unknown) => (value === "" || value === null || value === undefined || !Number.isFinite(Number(value)) ? undefined : Math.max(0, Number(value)));
const key = () => randomUUID().replace(/-/g, "").slice(0, 12);
const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);

async function freeSlug(base: string, id: string) {
  const client = sanityWriter();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const slug = attempt ? `${base}-${attempt + 1}` : base;
    const taken = await client.fetch<number>(`count(*[_type == "property" && slug.current == $slug && !(_id in [$id, $draft])])`, { slug, id, draft: `drafts.${id}` });
    if (!taken) return slug;
  }
  return `${base}-${id.slice(0, 6)}`;
}

/** The card line the site shows under a listing, in the studio's own format: "3 BR | 2 BA". */
function detailsLine(beds: number | undefined, baths: number | undefined) {
  return [beds ? `${beds} BR` : null, baths ? `${baths} BA` : null].filter(Boolean).join(" | ");
}

const image = (assetId: string, alt?: string) => ({ _type: "image", asset: { _type: "reference", _ref: assetId }, ...(alt ? { alt } : {}) });

/**
 * Library uploads that belong to a property: the photos (already uploaded) become a new listing, or are added to the
 * gallery of an existing one. It stays a draft unless the person chose to publish; a publish that fails on something
 * missing keeps the work as a draft and says what to finish.
 */
export async function POST(request: Request) {
  const admin = await adminFromRequest(request);
  if (!admin) return Response.json({ error: "Your session has ended. Sign in again." }, { status: 401 });
  if (!can(admin, "library") || !can(admin, "content")) return Response.json({ error: "You need Library and Content access to do this." }, { status: 403 });
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const publish = body.publish === true;
    const photos = (Array.isArray(body.photos) ? body.photos : [])
      .slice(0, 60)
      .map((photo) => photo as { assetId?: unknown; alt?: unknown })
      .filter((photo) => typeof photo.assetId === "string" && /^image-[A-Za-z0-9_-]+$/.test(photo.assetId))
      .map((photo) => ({ assetId: photo.assetId as string, alt: text(photo.alt, 160) }));
    if (!photos.length) return Response.json({ error: "Add at least one photo." }, { status: 400 });
    const gallery = photos.map((photo) => ({ _key: key(), ...image(photo.assetId, photo.alt || undefined) }));

    const existing = text(body.listingId, 130);
    let id: string;
    let value: Record<string, unknown>;
    let rev: string | null;
    if (existing) {
      const doc = await getDocument("property", existing);
      const base = doc.draft ?? doc.published;
      if (!base) return Response.json({ error: "That listing no longer exists." }, { status: 404 });
      id = existing;
      rev = base._rev ?? null;
      const fields = Object.fromEntries(Object.entries(base).filter(([name]) => !name.startsWith("_"))) as Record<string, unknown>;
      const main = fields.image as { asset?: { _ref?: string } } | undefined;
      value = {
        ...fields,
        // A listing without a main photo takes the first new one, so its card is not blank.
        ...(main?.asset?._ref ? {} : { image: image(photos[0].assetId) }),
        media: [...((fields.media as unknown[]) ?? []), ...gallery],
      };
    } else {
      const kind = KINDS.find((item) => item === body.kind);
      if (!kind) return Response.json({ error: "Choose Buy, Sell or Stay." }, { status: 400 });
      const title = text(body.title, 120);
      if (!title) return Response.json({ error: "Give the listing a title." }, { status: 400 });
      const propertyType = PROPERTY_TYPES.find((item) => item === body.propertyType);
      const district = text(body.district, 130);
      const county = district
        ? await sanityWriter().fetch<string | null>(`*[_id == $id][0].county._ref`, { id: district })
        : null;
      const beds = num(body.beds);
      const baths = num(body.baths);
      const price = num(text(body.price, 40).replace(/[^0-9.]/g, "")) || undefined;
      id = randomUUID();
      rev = null;
      value = {
        listingType: kind,
        title,
        slug: { _type: "slug", current: await freeSlug(slugify(title) || "listing", id) },
        ...(propertyType ? { propertyType: [propertyType] } : {}),
        ...(county ? { county: { _type: "reference", _ref: county } } : {}),
        ...(district ? { district: { _type: "reference", _ref: district } } : {}),
        ...(text(body.location, 120) ? { location: text(body.location, 120) } : {}),
        ...(beds !== undefined ? { bedrooms: beds } : {}),
        ...(baths !== undefined ? { bathrooms: baths } : {}),
        ...(detailsLine(beds, baths) ? { details: detailsLine(beds, baths) } : {}),
        ...(num(body.sqm) !== undefined ? { sizeSqm: num(body.sqm), size: `${num(body.sqm)} sqm` } : {}),
        // Stays are priced by the night; Buy and Sell carry an asking price.
        ...(price && kind === "stay" ? { dailyRate: { amount: price, currency: "KES" } } : {}),
        ...(price && kind !== "stay" ? { price: { amount: price.toLocaleString("en-US"), currency: "KSh" } } : {}),
        ...(text(body.summary, 300) ? { shortDescription: text(body.summary, 300) } : {}),
        image: image(photos[0].assetId, photos[0].alt || undefined),
        media: gallery,
      };
    }

    let published = false;
    let notPublished: string | null = null;
    if (publish) {
      try {
        await publishDocument("property", id, value, rev);
        published = true;
      } catch (error) {
        // Something required is missing: keep the work as a draft and say what to finish.
        if (!(error instanceof CmsError) || error.status !== 400) throw error;
        notPublished = error.message;
      }
    }
    if (!published) {
      // A failed publish may already have saved the draft; save on top of whatever is there now.
      const current = notPublished ? await getDocument("property", id) : null;
      await saveDraft("property", id, value, current ? (current.draft ?? current.published)?._rev ?? null : rev);
    }
    await audit(admin.email, published ? "content.published" : "content.draft_saved", `property:${id}`, { from: "library", photos: photos.length });
    return Response.json({ ok: true, id, published, notPublished, slug: (value.slug as { current?: string } | undefined)?.current ?? null, listingType: value.listingType ?? null });
  } catch (error) {
    if (error instanceof CmsError) return Response.json({ error: error.message }, { status: error.status });
    console.error("Library listing error:", error);
    return Response.json({ error: "The listing could not be saved. Try again." }, { status: 502 });
  }
}
