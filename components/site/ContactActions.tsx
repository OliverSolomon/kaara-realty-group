"use client";

import { PiWhatsappLogo, PiPhone } from "react-icons/pi";
import { trackWhatsAppClick } from "@/lib/attribution";
import { DEFAULT_CONTACT, telLink, whatsappLink } from "@/lib/site";

interface ContactActionsProps {
  contact?: { phone?: string; whatsapp?: string };
  /** What the prefilled WhatsApp message should refer to. */
  subject?: string;
  /** Page link added to the WhatsApp message, so the advisor sees the exact listing. */
  link?: string;
  /** Set on listing pages so a click is credited to that property. */
  listingSlug?: string;
  className?: string;
  variant?: "solid" | "quiet";
}

export default function ContactActions({
  contact,
  subject,
  link,
  listingSlug,
  className = "",
  variant = "solid",
}: ContactActionsProps) {
  const message = subject
    ? `Hello Kaara, I would like to talk about ${subject}${link ? `: ${link}` : "."}`
    : "Hello Kaara, I would like to speak to an advisor.";

  const base =
    "press inline-flex min-h-12 w-full items-center justify-center gap-3 px-7 py-3.5 sm:w-auto text-[10px] font-bold uppercase tracking-[0.25em] transition-colors duration-200";

  return (
    <div className={`flex flex-wrap gap-3 ${className}`} data-listing-ref={listingSlug || undefined}>
      <a
        data-whatsapp-cta
        href={whatsappLink(contact?.whatsapp, message)}
        onClick={(event) =>
          trackWhatsAppClick(event, {
            number: contact?.whatsapp,
            message,
            placement: listingSlug ? "listing_card" : "page",
            listingSlug,
            listingTitle: listingSlug ? subject : undefined,
          })
        }
        target="_blank"
        rel="noopener noreferrer"
        className={
          variant === "solid"
            ? `${base} border border-[#4f9d8f] bg-[#2e7d6f] text-[#f4faf8] hover:bg-[#256257]`
            : `${base} border border-white/20 text-[#efebe3] hover:border-[#4f9d8f] hover:text-[#4f9d8f]`
        }
      >
        <PiWhatsappLogo size={16} aria-hidden="true" />
        WhatsApp us
      </a>
      <a
        href={telLink(contact?.phone)}
        className={`${base} border border-white/20 text-[#efebe3] hover:border-white/50`}
      >
        <PiPhone size={16} aria-hidden="true" />
        {contact?.phone || DEFAULT_CONTACT.phone}
      </a>
    </div>
  );
}
