"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ICONS } from "./navIcons";
import type { NavIcon } from "@/app/admin/(panel)/nav";

export interface MoreItem {
  href: string;
  label: string;
  icon: NavIcon;
}

/** The "More" grid on phones: big, labelled tiles, the current page marked. */
export default function MoreList({ items }: { items: MoreItem[] }) {
  const pathname = usePathname();
  // The deepest match wins, so a listing marks Listings and not Content as well.
  const current = items
    .filter(({ href }) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
  return (
    <ul className="grid grid-cols-3 gap-2 pb-2">
      {items.map(({ href, label, icon }) => {
        const Icon = NAV_ICONS[icon];
        const active = href === current;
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
