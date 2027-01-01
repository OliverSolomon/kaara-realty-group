import { revalidatePath } from 'next/cache'
import { after, type NextRequest, NextResponse } from 'next/server'
import { SHARE_ORIGIN, SITE_URL, publicUrl } from '@/lib/seo'
import { submitToIndexNow } from '@/lib/indexnow'
import { parseBody } from 'next-sanity/webhook'

type WebhookBody = { _type?: string; _id?: string; slug?: { current?: string }; listingType?: string }

const LISTING_PAGES: Record<string, string> = { buy: '/buy', sell: '/sell', stay: '/stay' }

/** The public pages a published document appears on, spelled the same way as the sitemap. */
function changedUrls(body?: WebhookBody | null): string[] {
  const slug = body?.slug?.current
  // Drafts are not public, so there is nothing for a search engine to fetch yet.
  if (!slug || body?._id?.startsWith('drafts.')) return []
  if (body?._type === 'property') {
    const index = body.listingType ? LISTING_PAGES[body.listingType] : undefined
    return [publicUrl(`/properties/${slug}`), SITE_URL, `${SITE_URL}/properties`, ...(index ? [`${SITE_URL}${index}`] : [])]
  }
  if (body?._type === 'post') return [publicUrl(`/market-insights/${slug}`), `${SITE_URL}/market-insights`]
  return []
}

/**
 * Instant cache refresh for Studio edits.
 *
 * Point a Sanity webhook at https://<your-domain>/api/revalidate with the
 * same secret as SANITY_REVALIDATE_SECRET (sanity.io/manage → API →
 * Webhooks, trigger on create, update and delete, dataset "production").
 * Every publish then clears the whole site's cache, so the change shows on
 * the next page load. Without the webhook the site still refreshes on its own
 * within a minute (see sanity/lib/live.ts).
 */
export async function POST(req: NextRequest) {
  const secret = process.env.SANITY_REVALIDATE_SECRET
  if (!secret) {
    return new Response('SANITY_REVALIDATE_SECRET is not set', { status: 500 })
  }

  try {
    const { isValidSignature, body } = await parseBody<WebhookBody>(
      req,
      secret,
      true // wait for the Content Lake to settle so the refetch sees the edit
    )

    if (!isValidSignature) {
      return new Response('Invalid signature', { status: 401 })
    }

    // View-counter writes are not content edits; clearing the cache for each would defeat it.
    if (body?._type === 'propertyViews') {
      return NextResponse.json({ revalidated: false, reason: 'view counter' })
    }

    revalidatePath('/', 'layout')

    // Build the share card now, so the first WhatsApp preview of a new or edited listing is instant.
    const slug = body?.slug?.current
    const kind = body?._type === 'property' ? 'property' : body?._type === 'post' ? 'insight' : null
    if (kind && slug) {
      const origin = SHARE_ORIGIN
      after(() => fetch(`${origin}/og/${kind}/${encodeURIComponent(slug)}`).catch(() => undefined))
    }

    // Tell Bing and the other IndexNow engines straight away, so a new listing is crawled in minutes. A deleted page is
    // submitted too: the engine then sees its 404 and drops it.
    const changed = changedUrls(body)
    if (changed.length) after(() => submitToIndexNow(changed))

    return NextResponse.json({
      revalidated: true,
      type: body?._type ?? null,
      id: body?._id ?? null,
      now: Date.now(),
    })
  } catch (err) {
    console.error('[revalidate] webhook failed:', err)
    return new Response('Webhook error', { status: 500 })
  }
}
