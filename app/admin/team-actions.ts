"use server";

import { revalidatePath } from "next/cache";
import { audit, isOwnerEmail, ownerEmails, requireAdmin } from "@/lib/auth/admin";
import { ensureLogin, syncLogin } from "@/lib/auth/logins";
import { passwordProblem } from "@/lib/auth/passwords";
import { isPermission, isStaffRole, type StaffRole } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";

/**
 * Team rules, for admins and super admins (the "users" permission):
 * - Anyone's role or group can be changed, super admins included, except your own and the founding owners
 *   (ADMIN_EMAILS), who are always super admins.
 * - Anyone's password can be set, admins, super admins and founding owners included. Your own is changed on Account.
 * - At least one super admin always remains: founding owners count, and so does any active super admin who is not in a
 *   custom group (a group replaces the role's modules, Team included).
 */

type Result = { ok: true; newLogin?: boolean } | { ok: false; error: string };

function db() {
  const pool = getPool();
  if (!pool) throw new Error("The database is not configured.");
  return pool;
}

async function attempt(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error && String(error.digest).startsWith("NEXT_REDIRECT")) throw error;
    console.error("Team change failed:", error);
    return { ok: false, error: error instanceof Error ? error.message : "The change could not be saved." };
  }
}

const cleanEmail = (value: string) => value.trim().toLowerCase().slice(0, 200);

function targetEmail(value: string, actor: string) {
  const email = cleanEmail(value);
  if (isOwnerEmail(email)) throw new Error("Founding owners are always super admins. Only their password can be set here.");
  if (email === actor) throw new Error("You cannot change your own access. Ask another admin.");
  return email;
}

/** What a person's login role should follow: their role, or nothing while they are off or in a custom group. */
const loginRole = (row: { role: StaffRole; active: boolean; group_id: string | null }) => (row.active && !row.group_id ? row.role : null);

/** Throws if `email` changing to `next` (or being removed, with null) would leave nobody who is a super admin. */
async function keepASuperAdmin(email: string, next: { role: StaffRole; active: boolean; groupId: string | null } | null) {
  if (ownerEmails().length) return;
  const { rows } = await db().query<{ count: number }>(
    "SELECT count(*)::int AS count FROM staff_users WHERE email <> $1 AND active AND role = 'super_admin' AND group_id IS NULL",
    [email]
  );
  const self = next && next.active && next.role === "super_admin" && !next.groupId ? 1 : 0;
  if ((rows[0]?.count ?? 0) + self < 1) throw new Error("This would leave no super admin. Make someone else a super admin first.");
}

async function member(email: string) {
  const { rows } = await db().query<{ role: StaffRole; active: boolean; group_id: string | null; name: string | null }>(
    "SELECT role, active, group_id, name FROM staff_users WHERE email = $1",
    [email]
  );
  if (!rows[0]) throw new Error("That person is not on the team.");
  return rows[0];
}

/** Adds a person with the email, name, role and password the admin entered. */
export async function addStaff(rawEmail: string, rawName: string, role: StaffRole, password: string) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = cleanEmail(rawEmail);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
    if (!isStaffRole(role)) throw new Error("Choose a role.");
    targetEmail(email, admin.email);
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem);
    const name = rawName.trim().slice(0, 80);
    const taken = await db().query("SELECT 1 FROM staff_users WHERE email = $1", [email]);
    if (taken.rowCount) throw new Error("That person is already on the team.");

    const newLogin = await ensureLogin(email, name, password);
    await syncLogin(email, role, false);
    await db().query("INSERT INTO staff_users (email, name, role, created_by) VALUES ($1, $2, $3, $4)", [email, name || null, role, admin.email]);
    await audit(admin.email, "staff.added", email, { role });
    revalidatePath("/admin/team");
    return { ok: true, newLogin };
  });
}

export async function changeStaffRole(rawEmail: string, role: StaffRole) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = targetEmail(rawEmail, admin.email);
    if (!isStaffRole(role)) throw new Error("Choose a role.");
    const current = await member(email);
    if (current.role === "super_admin" && role !== "super_admin") await keepASuperAdmin(email, { role, active: current.active, groupId: current.group_id });
    await db().query("UPDATE staff_users SET role = $2, updated_at = now() WHERE email = $1", [email, role]);
    await syncLogin(email, loginRole({ ...current, role }), false);
    await audit(admin.email, "staff.role_changed", email, { from: current.role, role });
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

export async function setStaffActive(rawEmail: string, active: boolean) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = targetEmail(rawEmail, admin.email);
    const current = await member(email);
    if (!active) await keepASuperAdmin(email, { role: current.role, active: false, groupId: current.group_id });
    await db().query("UPDATE staff_users SET active = $2, updated_at = now() WHERE email = $1", [email, active]);
    await syncLogin(email, loginRole({ ...current, active }), !active);
    await audit(admin.email, active ? "staff.reactivated" : "staff.deactivated", email);
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

/**
 * Sets a new password for anyone on the team, admins, super admins and founding owners included, and signs them out
 * everywhere so only the new one works. Someone without a login yet (for example a founding owner who never signed in)
 * gets one. Your own password is changed on the Account page.
 */
export async function setStaffPassword(rawEmail: string, password: string) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = cleanEmail(rawEmail);
    if (email === admin.email) throw new Error("Change your own password on your Account page.");
    const problem = passwordProblem(password);
    if (problem) throw new Error(problem);
    const owner = isOwnerEmail(email);
    const { rows } = await db().query<{ role: StaffRole; active: boolean; group_id: string | null; name: string | null }>(
      "SELECT role, active, group_id, name FROM staff_users WHERE email = $1",
      [email]
    );
    if (!rows[0] && !owner) throw new Error("That person is not on the team.");
    const newLogin = await ensureLogin(email, rows[0]?.name ?? "", password);
    // ensureLogin replaces an existing password; a new login needs its role, and nobody else's sessions survive a reset.
    if (newLogin) await syncLogin(email, owner ? "super_admin" : loginRole(rows[0]!), false);
    await audit(admin.email, "staff.password_set", email, { owner });
    return { ok: true, newLogin };
  });
}

export async function removeStaff(rawEmail: string) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = targetEmail(rawEmail, admin.email);
    const current = await member(email);
    if (current.active) await keepASuperAdmin(email, null);
    await db().query("DELETE FROM staff_users WHERE email = $1", [email]);
    await syncLogin(email, null, true);
    await audit(admin.email, "staff.removed", email);
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

/** Custom groups: a named set of modules. Team management itself is never part of a group. */
export async function saveGroup(input: { id?: string; name: string; description: string; permissions: string[] }) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const name = input.name.trim().slice(0, 60);
    if (!name) throw new Error("Name the group.");
    const permissions = [...new Set(input.permissions.filter((permission) => isPermission(permission) && permission !== "users"))];
    const description = input.description.trim().slice(0, 300);
    try {
      if (input.id) {
        const updated = await db().query("UPDATE staff_groups SET name = $2, description = $3, permissions = $4, updated_at = now() WHERE id = $1", [input.id, name, description, permissions]);
        if (!updated.rowCount) throw new Error("That group no longer exists.");
      } else {
        await db().query("INSERT INTO staff_groups (name, description, permissions, created_by) VALUES ($1, $2, $3, $4)", [name, description, permissions, admin.email]);
      }
    } catch (error) {
      if ((error as { code?: string }).code === "23505") throw new Error("A group with that name already exists.");
      throw error;
    }
    await audit(admin.email, input.id ? "group.updated" : "group.created", name, { permissions });
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

export async function deleteGroup(id: string) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const { rows } = await db().query<{ email: string; role: StaffRole; active: boolean }>(
      "SELECT email, role, active FROM staff_users WHERE group_id = $1",
      [id]
    );
    const deleted = await db().query<{ name: string }>("DELETE FROM staff_groups WHERE id = $1 RETURNING name", [id]);
    if (!deleted.rows[0]) throw new Error("That group no longer exists.");
    // Its members go back to their roles, and their logins follow.
    await Promise.allSettled(rows.map((row) => syncLogin(row.email, row.active ? row.role : null, false)));
    await audit(admin.email, "group.deleted", deleted.rows[0].name);
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

/** Put a person in a group (its modules replace their role's) or back on their role with null. */
export async function setStaffGroup(rawEmail: string, groupId: string | null) {
  return attempt(async () => {
    const admin = await requireAdmin("users");
    const email = targetEmail(rawEmail, admin.email);
    const current = await member(email);
    const next = groupId || null;
    if (next) await keepASuperAdmin(email, { role: current.role, active: current.active, groupId: next });
    const updated = await db().query("UPDATE staff_users SET group_id = $2, updated_at = now() WHERE email = $1", [email, next]);
    if (!updated.rowCount) throw new Error("That person is not on the team.");
    await syncLogin(email, loginRole({ ...current, group_id: next }), false);
    await audit(admin.email, "staff.group_changed", email, { groupId: next });
    revalidatePath("/admin/team");
    return { ok: true };
  });
}

/**
 * Brings every login's role in line with the team (see syncLogin). Admins only gained Team access in January 2027, so
 * their logins need the staff-tools role before they can add people or set passwords. Team runs this once per visit
 * for someone whose own login already has it; failures are ignored.
 */
export async function syncTeamLogins() {
  return attempt(async () => {
    await requireAdmin("users");
    const { rows } = await db().query<{ email: string; role: StaffRole; active: boolean; group_id: string | null }>(
      "SELECT email, role, active, group_id FROM staff_users WHERE role IN ('super_admin', 'admin')"
    );
    await Promise.allSettled(rows.map((row) => syncLogin(row.email, loginRole(row), false)));
    return { ok: true };
  });
}
