"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  PiAddressBook,
  PiAddressBookFill,
  PiBell,
  PiBellFill,
  PiCalendarCheck,
  PiCalendarCheckFill,
  PiDotsThreeOutline,
  PiDotsThreeOutlineFill,
  PiShareNetwork,
  PiShareNetworkFill,
} from "react-icons/pi";
import { useNotifications } from "./NotificationBell";
import Sheet from "./Sheet";
import AdminNavList, { type MoreItem } from "./MoreList";

/**
 * Phone navigation: four destinations and More, always labelled, with an active pill.
 * Hidden while the keyboard is open so it never covers a field.
 */
export default function BottomNav({ home, homeLabel, more, todoBadge }: { home: string; homeLabel: string; more: MoreItem[]; todoBadge: number }) {
  const pathname = usePathname();
  const { unread } = useNotifications(1);
  const [keyboard, setKeyboard] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const check = () => setKeyboard(window.innerHeight - viewport.height > 150);
    viewport.addEventListener("resize", check);
    return () => viewport.removeEventListener("resize", check);
  }, []);
  useEffect(() => { const timer = setTimeout(() => setMoreOpen(false), 0); return () => clearTimeout(timer); }, [pathname]);

  const allTabs = [
    { href: home, label: homeLabel, Icon: PiAddressBook, Active: PiAddressBookFill, match: (path: string) => path === home || (home === "/admin" && path.startsWith("/admin/leads")) },
    { href: "/admin/tasks", label: "To-dos", Icon: PiCalendarCheck, Active: PiCalendarCheckFill, badge: todoBadge, match: (path: string) => path.startsWith("/admin/tasks") },
    { href: "/admin/shared", label: "Shared", Icon: PiShareNetwork, Active: PiShareNetworkFill, match: (path: string) => path.startsWith("/admin/shared") },
    { href: "/admin/notifications", label: "Alerts", Icon: PiBell, Active: PiBellFill, badge: unread, match: (path: string) => path.startsWith("/admin/notifications") },
  ];
  // A home that is already one of the fixed tabs (for example Shared for guests) is not shown twice.
  const tabs = allTabs.filter((tab, index) => allTabs.findIndex((other) => other.href === tab.href) === index);
  const onMore = !tabs.some((tab) => tab.match(pathname));

  return (
    <>
      <nav aria-label="Main" className={`kbottom fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#100b28]/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl transition-transform duration-200 lg:hidden ${keyboard ? "translate-y-full" : ""}`}>
        <ul className="mx-auto grid h-16 max-w-lg" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0, 1fr))` }}>
          {tabs.map(({ href, label, Icon, Active, badge, match }) => {
            const active = match(pathname);
            const Glyph = active ? Active : Icon;
            return (
              <li key={href}>
                <Link href={href} aria-current={active ? "page" : undefined} className="press group flex h-full flex-col items-center justify-center gap-1">
                  <span className={`relative flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 ${active ? "bg-[#2e7d6f]/35 text-[#bff0e6]" : "text-white/55"}`}>
                    <Glyph size={21} aria-hidden="true" />
                    {badge ? <span className="absolute right-2 top-0 min-w-[16px] rounded-full bg-[#f0a08a] px-1 text-center text-[9px] font-bold leading-4 text-[#100b28]">{badge > 99 ? "99+" : badge}</span> : null}
                  </span>
                  <span className={`text-[10px] font-semibold tracking-wide ${active ? "text-white" : "text-white/50"}`}>{label}</span>
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" onClick={() => setMoreOpen(true)} aria-expanded={moreOpen} className="press flex h-full w-full flex-col items-center justify-center gap-1">
              <span className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 ${onMore ? "bg-[#2e7d6f]/35 text-[#bff0e6]" : "text-white/55"}`}>
                {onMore ? <PiDotsThreeOutlineFill size={21} aria-hidden="true" /> : <PiDotsThreeOutline size={21} aria-hidden="true" />}
              </span>
              <span className={`text-[10px] font-semibold tracking-wide ${onMore ? "text-white" : "text-white/50"}`}>More</span>
            </button>
          </li>
        </ul>
      </nav>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen} title="Everything else">
        <AdminNavList items={more} />
      </Sheet>
    </>
  );
}
