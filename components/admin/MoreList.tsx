"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  PiAddressBook,
  PiCalendarDots,
  PiClipboardText,
  PiEnvelopeSimple,
  PiFiles,
  PiGoogleLogo,
  PiImages,
  PiMagnifyingGlass,
  PiMegaphone,
  PiPaintBrush,
  PiPlugs,
  PiUserCircle,
  PiUsersThree,
  PiWhatsappLogo,
} from "react-icons/pi";

const ICONS = {
  leads: PiAddressBook,
  whatsapp: PiWhatsappLogo,
  posts: PiCalendarDots,
  mail: PiEnvelopeSimple,
  content: PiFiles,
  search: PiMagnifyingGlass,
  ads: PiMegaphone,
  google: PiGoogleLogo,
  integrations: PiPlugs,
  design: PiPaintBrush,
  library: PiImages,
  forms: PiClipboardText,
  team: PiUsersThree,
  account: PiUserCircle,
} as const;

export interface MoreItem {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
}

/** The "More" grid on phones: big, labelled tiles, the current page marked. */
export default function MoreList({ items }: { items: MoreItem[] }) {
  const pathname = usePathname();
  return (
    <ul className="grid grid-cols-3 gap-2 pb-2">
      {items.map(({ href, label, icon }) => {
        const Icon = ICONS[icon];
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <li key={href}>
            <Link href={href} aria-current={active ? "page" : undefined} className={`press flex aspect-square flex-col items-center justify-center gap-2 border text-xs transition-colors ${active ? "border-[#4f9d8f] bg-[#2e7d6f]/20 text-white" : "border-white/10 bg-white/[0.02] text-white/70"}`}>
              <Icon size={24} aria-hidden="true" className={active ? "text-[#7fd0c1]" : ""} />
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
