/**
 * Events for Google Tag Manager (GTM-NVGPNHK6), which forwards them to GA4. The site never loads gtag.js or sends to
 * GA4 itself: it only pushes plain objects onto window.dataLayer, and Tag Manager decides what to do with them.
 * No consent defaults are set here.
 *
 * Events (the names and parameters Tag Manager's triggers and GA4 event tags match on):
 * - generate_lead  { form: "enquiry" | "contact" | "payment_plan" | <site form slug>, enquiry_kind?, listing_ref? }
 * - whatsapp_tap   { placement: "floating" | "page", listing_ref? }
 * - phone_tap      { placement: "floating" | "page", listing_ref? }
 * - email_tap      {}
 *
 * Kaara listings have no reference code, so listing_ref is the listing's slug (its address after /properties/).
 */
type DataLayerEvent = { event: string } & Record<string, string | undefined>;

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

export function pushEvent(event: DataLayerEvent) {
  if (typeof window === "undefined") return;
  try {
    window.dataLayer = window.dataLayer || [];
    // Undefined parameters are left out, so Tag Manager never sees the text "undefined".
    window.dataLayer.push(Object.fromEntries(Object.entries(event).filter(([, value]) => value !== undefined && value !== "")));
  } catch {
    // Measurement must never get in the way of the visitor.
  }
}

/** The listing slug when the visitor is on a listing page. */
export function listingRefFromPath(pathname = typeof window === "undefined" ? "" : window.location.pathname) {
  if (!pathname.startsWith("/properties/")) return undefined;
  const raw = pathname.slice("/properties/".length).split("/")[0];
  try {
    return decodeURIComponent(raw) || undefined;
  } catch {
    return raw || undefined;
  }
}

/** After an enquiry or a site form is sent successfully. */
export function trackLead(form: string, details: { enquiryKind?: string; listingRef?: string } = {}) {
  pushEvent({ event: "generate_lead", form, enquiry_kind: details.enquiryKind, listing_ref: details.listingRef ?? listingRefFromPath() });
}
