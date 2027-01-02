import { buildListingMarkdown, markdownResponse } from "@/lib/llmsTxt";
import { publicUrl } from "@/lib/seo";

/**
 * A listing as plain Markdown for AI assistants, served at /properties/<slug>.md (next.config.ts rewrites it here).
 * Cached for an hour; an unpublished or deleted listing is a 404, like its page.
 */
export const revalidate = 3600;

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const raw = (await params).slug;
  let slug = raw;
  try {
    // Params arrive URL-encoded, and some published slugs contain spaces.
    slug = decodeURIComponent(raw);
  } catch {}
  const body = await buildListingMarkdown(slug);
  if (!body) return new Response("Not found\n", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return markdownResponse(body, publicUrl(`/properties/${slug}`));
}
