"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  PiAddressBook,
  PiBell,
  PiCalendarCheck,
  PiClipboardText,
  PiCalendarDots,
  PiEnvelopeSimple,
  PiFiles,
  PiGoogleLogo,
  PiImages,
  PiMagnifyingGlass,
  PiMegaphone,
  PiPaintBrush,
  PiPlugs,
  PiShareNetwork,
  PiUserCircle,
  PiUsersThree,
  PiWhatsappLogo,
} from "react-icons/pi";

const ICONS = {
  leads: PiAddressBook,
  whatsapp: PiWhatsappLogo,
  tasks: PiCalendarCheck,
  forms: PiClipboardText,
  posts: PiCalendarDots,
  mail: PiEnvelopeSimple,
  content: PiFiles,
  search: PiMagnifyingGlass,
  ads: PiMegaphone,
  google: PiGoogleLogo,
  integrations: PiPlugs,
  design: PiPaintBrush,
  library: PiImages,
  team: PiUsersThree,
  shared: PiShareNetwork,
  notifications: PiBell,
  account: PiUserCircle,
} as const;

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; badge?: number };

/** The deepest matching link wins, so /admin only lights up on the lead pages. */
function activeHref(path: string, items: NavItem[]) {
  // The Google connection is opened from Integrations.
  const pathname = path.startsWith("/admin/google") ? "/admin/integrations" : path;
  const matches = items.filter((item) =>
    item.href === "/admin"
      ? pathname === "/admin" || pathname.startsWith("/admin/leads")
      : pathname === item.href || pathname.startsWith(`${item.href}/`)
  );
  return matches.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
}

export default function AdminNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const current = activeHref(pathname, items);
  return (
    <nav aria-label="Admin" className="no-scrollbar flex gap-1 overflow-x-auto px-2 pb-2 lg:flex-col lg:overflow-visible lg:px-3">
      {items.map(({ href, label, icon, badge }) => {
        const Icon = ICONS[icon];
        const active = href === current;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`admin-nav-link relative flex min-h-11 shrink-0 items-center gap-2.5 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors ${
              active ? "bg-[#2e7d6f]/20 text-white" : "text-white/60 hover:bg-white/5 hover:text-white"
            }`}
          >
            <span
              aria-hidden="true"
              className={`absolute bottom-1 left-2 right-2 h-0.5 bg-[#7fd0c1] transition-opacity lg:bottom-2 lg:left-0 lg:right-auto lg:top-2 lg:h-auto lg:w-0.5 ${active ? "opacity-100" : "opacity-0"}`}
            />
            <Icon size={17} aria-hidden="true" className={active ? "text-[#7fd0c1]" : undefined} />
            {label}
            {badge ? (
              <span className="ml-auto min-w-5 rounded-full bg-[#f0a08a] px-1.5 text-center text-[10px] leading-5 tracking-normal text-[#100b28] tabular-nums">
                {badge > 99 ? "99+" : badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
