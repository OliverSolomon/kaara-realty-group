import { adminFromRequest } from "@/lib/auth/admin";
import { sanityWriter } from "@/lib/sanityAdmin";
import { imageRefUrl } from "@/lib/media";

export const dynamic = "force-dynamic";

/** Published listings for pickers: to-dos, shared groups and deals. Any signed-in staff member. */
export async function GET(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const q = (new URL(request.url).searchParams.get("q") || "").trim().slice(0, 80);
  try {
    const rows = await sanityWriter().fetch<{ _id: string; title: string | null; listingType: string | null; location: string | null; image: string | null; slug: string | null }[]>(
      `*[_type == "property" && !(_id in path("drafts.**")) && ($q == "" || title match $m || location match $m)]
        | order(_updatedAt desc)[0...30]{ _id, title, listingType, location, "image": image.asset._ref, "slug": slug.current }`,
      { q, m: `${q}*` }
    );
    return Response.json(
      {
        items: rows.map((row) => ({
          id: row._id,
          title: row.title || "Untitled listing",
          listingType: row.listingType,
          location: row.location,
          slug: row.slug,
          image: imageRefUrl(row.image, "w=160&h=120&fit=crop&auto=format"),
        })),
      },
      { headers: { "cache-control": "no-store" } }
    );
  } catch (error) {
    console.error("Property search failed:", error);
    return Response.json({ items: [] });
  }
}
