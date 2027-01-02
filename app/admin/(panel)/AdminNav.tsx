"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { PiCaretDown } from "react-icons/pi";
import { NAV_ICONS } from "@/components/admin/navIcons";
import { NAV_GROUPS, type NavGroup, type NavIcon } from "./nav";

export type NavItem = { href: string; label: string; icon: NavIcon; badge?: number; group?: NavGroup };

const OPEN_KEY = "kaara-nav-open";

/** The deepest matching link wins, so /admin only lights up on the lead pages and Content not on Listings. */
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

function readOpen(): NavGroup[] {
  try {
    const saved = JSON.parse(localStorage.getItem(OPEN_KEY) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

/**
 * The sidebar on wide screens. Everyday pages are pinned at the top; the rest sit in sections that stay open until
 * they are closed (remembered per browser). The section holding the current page opens by itself.
 */
export default function AdminNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const current = activeHref(pathname, items);
  const currentGroup = items.find((item) => item.href === current)?.group;
  const [open, setOpen] = useState<NavGroup[]>([]);

  useEffect(() => {
    const saved = readOpen();
    const timer = setTimeout(() => setOpen(currentGroup && !saved.includes(currentGroup) ? [...saved, currentGroup] : saved), 0);
    return () => clearTimeout(timer);
  }, [currentGroup]);

  function toggle(group: NavGroup) {
    setOpen((list) => {
      const next = list.includes(group) ? list.filter((item) => item !== group) : [...list, group];
      try {
        localStorage.setItem(OPEN_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }

  const link = ({ href, label, icon, badge }: NavItem, nested = false) => {
    const Icon = NAV_ICONS[icon];
    const active = href === current;
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={`admin-nav-link relative flex min-h-10 shrink-0 items-center gap-2.5 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors ${nested ? "pl-5" : ""} ${
          active ? "bg-[#2e7d6f]/20 text-white" : "text-white/60 hover:bg-white/5 hover:text-white"
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute bottom-2 left-0 top-2 w-0.5 bg-[#7fd0c1] transition-opacity ${active ? "opacity-100" : "opacity-0"}`}
        />
        <Icon size={nested ? 16 : 17} aria-hidden="true" className={active ? "text-[#7fd0c1]" : undefined} />
        {label}
        {badge ? (
          <span className="ml-auto min-w-5 rounded-full bg-[#f0a08a] px-1.5 text-center text-[10px] leading-5 tracking-normal text-[#100b28] tabular-nums">
            {badge > 99 ? "99+" : badge}
          </span>
        ) : null}
      </Link>
    );
  };

  return (
    <nav aria-label="Admin" className="flex flex-col gap-0.5 px-3 pb-3">
      {items.filter((item) => !item.group).map((item) => link(item))}
      {NAV_GROUPS.map((group) => {
        const members = items.filter((item) => item.group === group.id);
        if (!members.length) return null;
        const isOpen = open.includes(group.id);
        const holdsCurrent = members.some((item) => item.href === current);
        return (
          <div key={group.id} className="mt-2 border-t border-white/10 pt-2">
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={`nav-${group.id}`}
              onClick={() => toggle(group.id)}
              className="flex min-h-9 w-full items-center justify-between px-3 text-xs font-semibold text-white/56 hover:text-white"
            >
              <span>
                {group.label}
                {!isOpen && holdsCurrent ? <span className="ml-2 inline-block h-1.5 w-1.5 rounded-full bg-[#7fd0c1] align-middle" aria-label="(current page)" /> : null}
              </span>
              <PiCaretDown size={13} aria-hidden="true" className={`transition-transform ${isOpen ? "rotate-180" : ""}`} />
            </button>
            {isOpen && (
              <div id={`nav-${group.id}`} className="flex flex-col gap-0.5">
                {members.map((item) => link(item, true))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
