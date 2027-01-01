import "server-only";
import { can, type StaffRole } from "@/lib/auth/roles";
import { getAuth } from "@/lib/auth/server";

type AuthReply<T = unknown> = Promise<{ data?: T | null; error?: { message?: string } | null }>;

/** The parts of the login service's staff API used here. Its published types leave them untyped. */
interface LoginAdmin {
  listUsers(input: { query: { searchField: "email"; searchOperator: "contains"; searchValue: string; limit: number } }): AuthReply<{ users: { id: string; email: string }[] }>;
  createUser(input: { email: string; password: string; name: string; role: "user" | "admin" }): AuthReply;
  setRole(input: { userId: string; role: "user" | "admin" }): AuthReply;
  revokeUserSessions(input: { userId: string }): AuthReply;
  setUserPassword(input: { userId: string; newPassword: string }): AuthReply;
}

function authAdmin() {
  const auth = getAuth();
  if (!auth) throw new Error("Staff login is not configured.");
  return auth.admin as unknown as LoginAdmin;
}

export async function loginId(email: string) {
  const { data, error } = await authAdmin().listUsers({
    query: { searchField: "email", searchOperator: "contains", searchValue: email, limit: 10 },
  });
  // The login service's staff tools only answer sessions whose login role is admin (see syncLogin).
  if (error) throw new Error("The login service refused this change. If you were made an admin recently, sign out and back in; if it persists, ask a super admin to open Team once.");
  return (data?.users ?? []).find((user) => user.email.toLowerCase() === email)?.id;
}

/**
 * Only people who manage the Team (admins and super admins on their role, not in a custom group) may use the login
 * service's staff tools, so the login role follows that. Pass null for anyone who must not have them.
 */
export async function syncLogin(email: string, role: StaffRole | null, endSessions: boolean) {
  const userId = await loginId(email);
  if (!userId) return;
  const { error } = await authAdmin().setRole({ userId, role: role && can(role, "users") ? "admin" : "user" });
  if (error) throw new Error("The login account could not be updated.");
  if (endSessions) await authAdmin().revokeUserSessions({ userId });
}

/**
 * Gives this person a login with the password the admin chose. If they already have one
 * (for example they were removed and are being added back), its password is replaced.
 * Returns true when a new login was created. The password is never stored by the app.
 */
export async function ensureLogin(email: string, name: string, password: string) {
  if (await loginId(email)) {
    await setLoginPassword(email, password);
    return false;
  }
  const { error } = await authAdmin().createUser({ email, password, name: name || email, role: "user" });
  if (error) throw new Error("The login account could not be created.");
  return true;
}

/** Replaces a person's password and signs them out everywhere, so only the new one works. */
export async function setLoginPassword(email: string, password: string) {
  const userId = await loginId(email);
  if (!userId) throw new Error("This person has no login yet.");
  const { error } = await authAdmin().setUserPassword({ userId, newPassword: password });
  if (error) throw new Error("The password could not be changed.");
  await authAdmin().revokeUserSessions({ userId });
}
