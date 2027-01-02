import { requireAdmin } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";
import { sanityWriter } from "@/lib/sanityAdmin";
import LibraryApp, { type AreaOption, type DesignOption, type LibraryAsset, type PropertyFolder } from "./LibraryApp";

export const metadata = { title: "Library" };

export default async function LibraryPage() {
  const staff = await requireAdmin("library");
  const client = sanityWriter();
  const [assets, properties, designs, districts] = await Promise.all([
    client.fetch<LibraryAsset[]>(
      `*[_type in ["sanity.imageAsset", "sanity.fileAsset"]] | order(_createdAt desc)[0...2000]{
        "id": _id, "kind": _type, url, "name": originalFilename, mimeType, size, "createdAt": _createdAt,
        "width": metadata.dimensions.width, "height": metadata.dimensions.height,
        "uses": count(*[references(^._id)])
      }`
    ),
    // Drafts too, so photos assigned to a listing that is not published yet are found under it.
    client.fetch<PropertyFolder[]>(
      `*[_type == "property"] | order(title asc){
        "id": _id, title, listingType, bedrooms, location, "district": district->name,
        "assetIds": array::unique(array::compact([image.asset._ref] + coalesce(media[_type == "image"].asset._ref, [])))
      }`
    ),
    getPool()?.query<DesignOption>("SELECT id, name, width, height FROM designs ORDER BY updated_at DESC LIMIT 100"),
    client.fetch<AreaOption[]>(`*[_type == "district" && !(_id in path("drafts.**"))] | order(name asc){ "id": _id, name, "county": county->name }`),
  ]);
  // One folder per listing: the draft (what is being worked on) wins over the published copy.
  const published = new Set(properties.filter((row) => !row.id.startsWith("drafts.")).map((row) => row.id));
  const folders = new Map<string, PropertyFolder>();
  for (const row of properties) {
    const id = row.id.replace(/^drafts\./, "");
    if (!folders.has(id) || row.id.startsWith("drafts.")) folders.set(id, { ...row, id, draft: !published.has(id) });
  }
  return (
    <LibraryApp
      initial={assets}
      properties={[...folders.values()].sort((a, b) => (a.title ?? "").localeCompare(b.title ?? ""))}
      designs={designs?.rows ?? []}
      areas={districts}
      canDesign={can(staff, "design")}
      canListing={can(staff, "content")}
    />
  );
}
