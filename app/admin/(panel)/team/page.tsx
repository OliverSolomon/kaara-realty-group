import { isOwnerEmail, ownerEmails, requireAdmin } from "@/lib/auth/admin";
import { isPermission, isStaffRole, type Permission } from "@/lib/auth/roles";
import { pendingAccessRequests } from "@/lib/auth/accessRequests";
import { linkStatuses } from "@/lib/auth/invites";
import { getPool } from "@/lib/db";
import TeamApp, { type StaffGroup, type TeamMember } from "./TeamApp";

export const metadata = { title: "Team" };

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const admin = await requireAdmin("users");
  const { request } = await searchParams;
  const pool = getPool();
  const [result, groupRows, profiles, invited] = await Promise.all([
    pool?.query<{ email: string; name: string | null; role: string; active: boolean; group_id: string | null }>(
      "SELECT email, name, role, active, group_id FROM staff_users ORDER BY active DESC, lower(coalesce(name, email))"
    ),
    pool?.query<{ id: string; name: string; description: string; permissions: string[]; members: number }>(
      "SELECT g.id, g.name, g.description, g.permissions, (SELECT count(*)::int FROM staff_users s WHERE s.group_id = g.id) AS members FROM staff_groups g ORDER BY g.name"
    ),
    pool?.query<{ email: string; display_name: string | null; avatar_url: string | null }>("SELECT email, display_name, avatar_url FROM staff_profiles"),
    pool?.query<{ email: string }>("SELECT DISTINCT email FROM shared_items ORDER BY email"),
  ]);
  const profile = new Map((profiles?.rows ?? []).map((row) => [row.email, row]));
  const owners: TeamMember[] = ownerEmails().map((email) => ({ email, name: profile.get(email)?.display_name ?? null, role: "super_admin", active: true, owner: true, avatarUrl: profile.get(email)?.avatar_url }));
  const staff: TeamMember[] = (result?.rows ?? [])
    .filter((row) => !isOwnerEmail(row.email) && isStaffRole(row.role))
    .map((row) => ({ email: row.email, name: profile.get(row.email)?.display_name ?? row.name, role: row.role as TeamMember["role"], active: row.active, owner: false, groupId: row.group_id, avatarUrl: profile.get(row.email)?.avatar_url }));
  const known = new Set([...owners, ...staff].map((member) => member.email));
  const pending = (invited?.rows ?? []).map((row) => row.email).filter((email) => !known.has(email));
  const links = await linkStatuses([...owners, ...staff].map((member) => member.email)).catch(() => new Map());
  for (const member of [...owners, ...staff]) member.link = links.get(member.email) ?? null;
  const requests = await pendingAccessRequests().catch(() => []);
  const groups: StaffGroup[] = (groupRows?.rows ?? []).map((row) => ({ ...row, permissions: row.permissions.filter(isPermission) as Permission[] }));
  // A super admin's login already has the staff-tools role, so Team can bring everyone else's in line (see syncTeamLogins).
  return <TeamApp members={[...owners, ...staff]} me={admin.email} pending={pending} requests={requests} openRequest={request ?? null} groups={groups} syncLogins={admin.role === "super_admin" && !admin.permissions} />;
}
