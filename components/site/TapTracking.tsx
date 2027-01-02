"use client";

import { useEffect } from "react";
import { listingRefFromPath, pushEvent } from "@/lib/dataLayer";

const WHATSAPP = /^(https?:\/\/)?(wa\.me|api\.whatsapp\.com|(web\.)?whatsapp\.com|chat\.whatsapp\.com)\b|^whatsapp:/i;

/**
 * One listener for every contact link on the public site, including links written in Studio content: a tap on a
 * WhatsApp, phone or email link pushes whatsapp_tap, phone_tap or email_tap for Tag Manager (see lib/dataLayer.ts).
 * A link marks where it sits with data-placement ("floating"); anything else counts as "page". A link can name its
 * listing with data-listing-ref; on a listing page the listing is taken from the address.
 */
export default function TapTracking() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link) return;
      const href = link.getAttribute("href") ?? "";
      const placement = link.closest("[data-placement]")?.getAttribute("data-placement") || "page";
      const listing_ref = link.closest("[data-listing-ref]")?.getAttribute("data-listing-ref") || listingRefFromPath();
      if (WHATSAPP.test(href)) pushEvent({ event: "whatsapp_tap", placement, listing_ref });
      else if (/^tel:/i.test(href)) pushEvent({ event: "phone_tap", placement, listing_ref });
      else if (/^mailto:/i.test(href)) pushEvent({ event: "email_tap" });
    };
    // Capture, so a handler that stops the click (or rewrites the link) never hides the tap.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
