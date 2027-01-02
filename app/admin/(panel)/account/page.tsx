import Link from "next/link";
import { PiCalendarCheck, PiShareNetwork, PiTray } from "react-icons/pi";
import { requireAdmin } from "@/lib/auth/admin";
import { PERMISSIONS, levelFor, levelPermission, permissionLabel, permissionsFor, roleLabel, type LeveledModule } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";
import { integrationValue, loadIntegrationSecrets } from "@/lib/integrations/secrets";
import { bucketReady } from "@/lib/mediaServer";
import { DEFAULT_CHANNELS, NOTIFICATION_KINDS, type NotificationPrefs } from "@/lib/notify";
import NotificationSettings from "@/components/admin/NotificationSettings";
import { InstallPanel } from "@/components/admin/WelcomeFlow";
import SignOutButton from "../SignOutButton";
import PasswordForm from "./PasswordForm";
import ProfileForm from "./ProfileForm";

export const metadata = { title: "Your account" };

const CARD = "border border-white/10 bg-[#171232] p-4 sm:p-6";
const HEADING = "text-[10px] font-bold uppercase tracking-[0.2em] text-white/45";

export default async function AccountPage() {
  const staff = await requireAdmin();
  await loadIntegrationSecrets();
  const pool = getPool();
  const [profile, stats] = await Promise.all([
    pool?.query<{ display_name: string | null; title: string | null; phone: string | null; bio: string | null; avatar_url: string | null; notify_prefs: NotificationPrefs }>(
      "SELECT display_name, title, phone, bio, avatar_url, notify_prefs FROM staff_profiles WHERE email = $1",
      [staff.email]
    ),
    pool?.query<{ todos: number; done: number; shared: number; received: number }>(
      `SELECT
         (SELECT count(*)::int FROM todos t WHERE t.status = 'open' AND (t.created_by = $1 OR EXISTS (SELECT 1 FROM todo_assignees a WHERE a.todo_id = t.id AND a.email = $1))) AS todos,
         (SELECT count(*)::int FROM todos t WHERE t.completed_by = $1 AND t.completed_at > now() - interval '30 days') AS done,
         (SELECT count(*)::int FROM inbox_items WHERE owner = $1) AS shared,
         (SELECT count(*)::int FROM inbox_shares WHERE email = $1) AS received`,
      [staff.email]
    ),
  ]).catch(() => [null, null] as const);
  const row = profile?.rows[0];
  const numbers = stats?.rows[0] ?? { todos: 0, done: 0, shared: 0, received: 0 };
  const granted = permissionsFor(staff);

  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <div>
        <h1 className="font-serif text-3xl">Your account</h1>
        <p className="mt-1 break-all text-sm text-white/55">{staff.email} · {staff.groupName ?? roleLabel(staff.role)}</p>
      </div>

      <dl className="grid grid-cols-2 gap-px border border-white/10 bg-white/10 sm:grid-cols-4">
        {[
          { label: "Open to-dos", value: numbers.todos, href: "/admin/tasks", Icon: PiCalendarCheck },
          { label: "Done in 30 days", value: numbers.done, href: "/admin/tasks", Icon: PiCalendarCheck },
          { label: "You shared", value: numbers.shared, href: "/admin/shared", Icon: PiShareNetwork },
          { label: "Shared with you", value: numbers.received, href: "/admin/shared", Icon: PiTray },
        ].map(({ label, value, href, Icon }) => (
          <Link key={label} href={href} className="bg-[#171232] p-4 transition-colors hover:bg-[#1d1740]">
            <dt className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-white/45"><Icon size={13} aria-hidden="true" />{label}</dt>
            <dd className="mt-2 font-serif text-3xl tabular-nums">{value}</dd>
          </Link>
        ))}
      </dl>

      <section className={CARD} aria-labelledby="profile-heading">
        <h2 id="profile-heading" className={`${HEADING} mb-4`}>Profile</h2>
        <ProfileForm
          storage={bucketReady()}
          initial={{ email: staff.email, name: row?.display_name ?? staff.name, title: row?.title ?? "", phone: row?.phone ?? "", bio: row?.bio ?? "", avatarUrl: row?.avatar_url ?? null }}
        />
      </section>

      <section id="notifications" className={`${CARD} scroll-mt-20`} aria-labelledby="notify-heading">
        <h2 id="notify-heading" className={HEADING}>Notifications</h2>
        <p className="mb-4 mt-1 text-sm text-white/55">Do you want to be notified? Choose what reaches you and where: in the app, on your phone, or by email.</p>
        <NotificationSettings kinds={NOTIFICATION_KINDS} defaults={DEFAULT_CHANNELS} initial={row?.notify_prefs ?? {}} permissions={granted} />
        {!integrationValue("MAILTRAP_API_KEY") && <p className="mt-3 text-xs text-white/40">Email delivery is not set up on this server, so email choices are saved but not sent.</p>}
      </section>

      <section className={CARD} aria-labelledby="install-heading">
        <h2 id="install-heading" className={`${HEADING} mb-4`}>Kaara on this device</h2>
        <InstallPanel />
      </section>

      <section className={CARD} aria-labelledby="access-heading">
        <h2 id="access-heading" className={HEADING}>Your access</h2>
        <p className="mt-1 text-sm text-white/55">{staff.groupName ? `You are in the ${staff.groupName} group.` : `Your role is ${roleLabel(staff.role)}.`} Ask an admin to change it.</p>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {PERMISSIONS.map((permission) => {
            const on = granted.includes(permission.id);
            const level = permission.levels ? levelFor(granted, permission.id as LeveledModule) : null;
            return <li key={permission.id} className={`border px-2.5 py-1 text-xs ${on ? "border-[#4f9d8f]/60 text-[#7fd0c1]" : "border-white/10 text-white/30 line-through"}`}>{level ? permissionLabel(levelPermission(permission.id as LeveledModule, level)) : permission.label}</li>;
          })}
        </ul>
      </section>

      <section className={CARD} aria-labelledby="password-heading">
        <h2 id="password-heading" className={HEADING}>Change password</h2>
        <PasswordForm />
      </section>

      <div className="flex justify-end"><SignOutButton /></div>
    </div>
  );
}
