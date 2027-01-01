import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { INTEGRATIONS_VISIBLE_TO, can, homeFor, permissionsFor, roleLabel, type Permission } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";
import { DEFAULT_CHANNELS, NOTIFICATION_KINDS, type NotificationPrefs } from "@/lib/notify";
import { Avatar } from "@/components/admin/Avatars";
import BottomNav from "@/components/admin/BottomNav";
import LaunchSplash from "@/components/admin/LaunchSplash";
import type { MoreItem } from "@/components/admin/MoreList";
import NotificationBell from "@/components/admin/NotificationBell";
import PwaClient from "@/components/admin/PwaClient";
import Toasts from "@/components/admin/Toasts";
import WelcomeFlow from "@/components/admin/WelcomeFlow";
import AdminNav, { type NavItem } from "./AdminNav";
import SignOutButton from "./SignOutButton";

// Private, per-request data. None of it may be prerendered or cached.
export const dynamic = "force-dynamic";

// The install manifest is linked only on signed-in pages, so visitors and the login page are never offered an install.
export const metadata: Metadata = { manifest: "/admin.webmanifest" };

const NAV: (NavItem & { permission?: Permission | Permission[] })[] = [
  { href: "/admin", label: "Leads", icon: "leads", permission: "leads" },
  { href: "/admin/whatsapp", label: "WhatsApp", icon: "whatsapp", permission: "whatsapp" },
  { href: "/admin/tasks", label: "To-dos", icon: "tasks" },
  { href: "/admin/shared", label: "Shared", icon: "shared" },
  { href: "/admin/forms", label: "Forms", icon: "forms", permission: "leads" },
  { href: "/admin/posts", label: "Posts", icon: "posts", permission: "posts" },
  { href: "/admin/mail", label: "Mail", icon: "mail", permission: "mail" },
  { href: "/admin/content", label: "Content", icon: "content", permission: "content" },
  { href: "/admin/search", label: "Search", icon: "search", permission: "search" },
  { href: "/admin/ads", label: "Google Ads", icon: "ads", permission: "ads" },
  { href: "/admin/design", label: "Design", icon: "design", permission: "design" },
  { href: "/admin/library", label: "Library", icon: "library", permission: "library" },
  { href: "/admin/team", label: "Team", icon: "team", permission: "users" },
  // The Google connection, WhatsApp and email keys, mailboxes and the rest; /admin/google opens from here.
  { href: "/admin/integrations", label: "Integrations", icon: "integrations", permission: INTEGRATIONS_VISIBLE_TO },
  { href: "/admin/account", label: "Account", icon: "account" },
];

async function counts(email: string) {
  try {
    const result = await getPool()?.query<{ todos: number; shared: number }>(
      `SELECT
         (SELECT count(*)::int FROM todos t JOIN todo_assignees a ON a.todo_id = t.id
           WHERE a.email = $1 AND t.status = 'open' AND t.due_at < now() + interval '1 day') AS todos,
         (SELECT count(*)::int FROM inbox_shares s
           WHERE s.email = $1 AND s.created_at > now() - interval '2 days') AS shared`,
      [email]
    );
    return result?.rows[0] ?? { todos: 0, shared: 0 };
  } catch {
    return { todos: 0, shared: 0 };
  }
}

async function profile(email: string) {
  try {
    const result = await getPool()?.query<{ display_name: string | null; avatar_url: string | null; notify_prefs: NotificationPrefs & { onboarded?: boolean } }>(
      "SELECT display_name, avatar_url, notify_prefs FROM staff_profiles WHERE email = $1",
      [email]
    );
    return result?.rows[0] ?? null;
  } catch {
    return null;
  }
}

export default async function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireAdmin();
  const [badge, me] = await Promise.all([counts(staff.email), profile(staff.email)]);
  const person = { email: staff.email, name: me?.display_name || staff.name, avatarUrl: me?.avatar_url };
  const allowed = NAV.filter((item) => !item.permission || can(staff, item.permission));
  const items = allowed.map((item) => ({
    href: item.href,
    label: item.label,
    icon: item.icon,
    badge: item.href === "/admin/tasks" ? badge.todos : item.href === "/admin/shared" ? badge.shared : undefined,
  }));
  const home = homeFor(staff);
  const homeItem = allowed.find((item) => item.href === home);
  const bottomTabs = new Set([home, "/admin/tasks", "/admin/shared"]);
  const more = allowed.filter((item) => !bottomTabs.has(item.href)).map(({ href, label, icon }) => ({ href, label, icon })) as MoreItem[];

  return (
    <div className="admin-shell lg:flex">
      <PwaClient />
      <Toasts />
      <LaunchSplash />
      <WelcomeFlow
        show={!me?.notify_prefs?.onboarded}
        name={person.name}
        kinds={NOTIFICATION_KINDS}
        defaults={DEFAULT_CHANNELS}
        prefs={me?.notify_prefs ?? {}}
        permissions={permissionsFor(staff)}
      />
      <aside className="sticky top-0 z-30 border-b border-white/10 bg-[#100b28]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex h-14 items-center justify-between gap-2 px-4 lg:h-20 lg:px-6">
          <Link href={home} className="whitespace-nowrap font-serif text-xs uppercase tracking-[0.2em] lg:text-sm">
            Kaara <span className="text-white/50">Workspace</span>
          </Link>
          <div className="flex items-center gap-1">
            <div className="hidden lg:block"><NotificationBell /></div>
            <Link href="/admin/account" aria-label="Your account" className="press ml-1 lg:hidden">
              <Avatar person={person} size={30} ring={false} />
            </Link>
          </div>
        </div>
        <div className="hidden min-h-0 lg:block lg:flex-1 lg:overflow-y-auto">
          <AdminNav items={items} />
        </div>
        <div className="hidden items-center gap-3 border-t border-white/10 px-5 py-4 lg:flex">
          <Link href="/admin/account" className="flex min-w-0 flex-1 items-center gap-3">
            <Avatar person={person} size={34} ring={false} />
            <span className="min-w-0">
              <span className="block truncate text-sm">{person.name}</span>
              <span className="block truncate text-[10px] uppercase tracking-[0.14em] text-white/40">{staff.groupName ?? roleLabel(staff.role)}</span>
            </span>
          </Link>
          <SignOutButton compact />
        </div>
      </aside>
      <main className="mx-auto w-full min-w-0 max-w-[1500px] px-4 py-6 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:px-8 lg:py-8 lg:pb-8">
        {children}
      </main>
      <BottomNav home={home} homeLabel={homeItem?.label ?? "Home"} more={more} todoBadge={badge.todos} />
    </div>
  );
}
