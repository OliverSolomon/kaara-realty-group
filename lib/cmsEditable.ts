/**
 * Marks text on the public website with the Sanity field it comes from, so signed-in staff can click and change it in
 * place (components/SiteEditor.tsx). Visitors never see a difference: it is only a data attribute.
 * Only plain text fields qualify; the server checks the field type again before saving (app/api/admin/inline).
 *
 * Paths are dotted, with numbers for list items: "title", "price.amount", "commitments.2.detail", "keyTakeaways.0".
 * Page singletons use their type as the document id (heroSection, buyPage, contactSettings, ...).
 */
export type CmsRef = { type: string; id?: string | null };

export function editable(ref: CmsRef | null | undefined, path: string | null | undefined) {
  if (!ref?.type || !path) return {};
  return { "data-cms": `${ref.type}|${ref.id || ref.type}|${path}` } as Record<string, string>;
}

/** Tells the signed-in bar which workspace page edits this document as a whole (photos, lists, rich text). */
export function cmsPage(ref: CmsRef | null | undefined) {
  if (!ref?.type) return {};
  return { "data-cms-page": `${ref.type}|${ref.id || ref.type}` } as Record<string, string>;
}
