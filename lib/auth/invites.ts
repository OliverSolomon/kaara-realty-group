import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { MailtrapClient } from "mailtrap";
import { getPool } from "@/lib/db";
import { integrationValue, loadIntegrationSecrets } from "@/lib/integrations/secrets";

/**
 * Set-password links (db/migrations/0014): an invite for someone new, a reset for someone who already has a login.
 * Only the SHA-256 hash of a token is stored. The link is emailed and shown once to the admin who made it, so it can
 * also be shared another way (for example WhatsApp) or copied if the email fails.
 *
 * The website's database role cannot reach the login tables, so logins are created and passwords set through the two
 * narrow functions in the migration (staff_login_ensure and redeem_password_token).
 */
export const LINK_HOURS = 72;
/** Links one admin can send one person in an hour. */
export const LINKS_PER_HOUR = 5;
export type LinkPurpose = "invite" | "reset";

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://kaararealtygroup.com").replace(/\/$/, "");

function db() {
  const pool = getPool();
  if (!pool) throw new Error("The database is not configured.");
  return pool;
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const setPasswordUrl = (token: string) => `${SITE}/admin/set-password?token=${encodeURIComponent(token)}`;

/**
 * Gives a person on the team a login with a long random password nobody knows, so the link is the only way in.
 * With replace, an existing login's password is replaced too (and they are signed out); otherwise it is kept.
 * Returns true when a new login was created.
 */
export async function createLinkLogin(email: string, name: string, replace: boolean) {
  const hash = await hashPassword(randomBytes(32).toString("base64url"));
  const { rows } = await db().query<{ created: boolean }>("SELECT staff_login_ensure($1, $2, $3, $4) AS created", [email, name, hash, replace]);
  return Boolean(rows[0]?.created);
}

/** Makes a new link for this person and revokes their older ones. Throws when the hourly limit is reached. */
export async function createPasswordLink(email: string, purpose: LinkPurpose, createdBy: string) {
  const { rows } = await db().query<{ count: number }>(
    "SELECT count(*)::int AS count FROM password_tokens WHERE email = $1 AND created_at > now() - interval '1 hour'",
    [email]
  );
  if ((rows[0]?.count ?? 0) >= LINKS_PER_HOUR) throw new Error(`${LINKS_PER_HOUR} links were already sent to ${email} in the last hour. Try again later.`);
  const token = randomBytes(32).toString("base64url");
  await db().query("UPDATE password_tokens SET revoked_at = now() WHERE email = $1 AND used_at IS NULL AND revoked_at IS NULL", [email]);
  const { rows: created } = await db().query<{ expires_at: Date }>(
    `INSERT INTO password_tokens (token_hash, email, purpose, expires_at, created_by)
     VALUES ($1, $2, $3, now() + make_interval(hours => $4), $5) RETURNING expires_at`,
    [hashToken(token), email, purpose, LINK_HOURS, createdBy]
  );
  return { token, url: setPasswordUrl(token), expiresAt: created[0].expires_at.toISOString() };
}

/** Revokes every unused link for this person, for example when they are removed from the team. */
export async function revokePasswordLinks(email: string) {
  await db().query("UPDATE password_tokens SET revoked_at = now() WHERE email = $1 AND used_at IS NULL AND revoked_at IS NULL", [email]);
}

export type TokenState = { ok: true; email: string; purpose: LinkPurpose; expiresAt: string } | { ok: false; reason: "invalid" | "used" | "expired" };

/** What the set-password page shows for a token. */
export async function checkToken(token: string): Promise<TokenState> {
  if (!token || token.length > 200) return { ok: false, reason: "invalid" };
  const { rows } = await db().query<{ email: string; purpose: LinkPurpose; expires_at: Date; used_at: Date | null; revoked_at: Date | null }>(
    "SELECT email, purpose, expires_at, used_at, revoked_at FROM password_tokens WHERE token_hash = $1",
    [hashToken(token)]
  );
  const row = rows[0];
  if (!row) return { ok: false, reason: "invalid" };
  if (row.used_at) return { ok: false, reason: "used" };
  // A link replaced by a newer one reads as expired: the newer email has the link to use.
  if (row.revoked_at || row.expires_at.getTime() <= Date.now()) return { ok: false, reason: "expired" };
  return { ok: true, email: row.email, purpose: row.purpose, expiresAt: row.expires_at.toISOString() };
}

/** Sets the password for a valid token, marks it used and signs the person out everywhere. Returns their email, or null. */
export async function redeemToken(token: string, password: string) {
  const hash = await hashPassword(password);
  const { rows } = await db().query<{ email: string | null }>("SELECT redeem_password_token($1, $2) AS email", [hashToken(token), hash]);
  return rows[0]?.email ?? null;
}

/** The latest link per person, for the Team list. */
export async function linkStatuses(emails: string[]) {
  if (!emails.length) return new Map<string, { purpose: LinkPurpose; expiresAt: string; expired: boolean }>();
  const { rows } = await db().query<{ email: string; purpose: LinkPurpose; expires_at: Date; used_at: Date | null; ever_used: boolean }>(
    `SELECT DISTINCT ON (email) email, purpose, expires_at, used_at,
            EXISTS (SELECT 1 FROM password_tokens u WHERE u.email = t.email AND u.used_at IS NOT NULL) AS ever_used
       FROM password_tokens t WHERE email = ANY($1) AND revoked_at IS NULL
      ORDER BY email, created_at DESC`,
    [emails]
  );
  const map = new Map<string, { purpose: LinkPurpose; expiresAt: string; expired: boolean }>();
  for (const row of rows) {
    if (row.used_at) continue;
    const expired = row.expires_at.getTime() <= Date.now();
    // An expired reset link, or an invite for someone who has since set a password, is not worth showing.
    if (expired && (row.purpose === "reset" || row.ever_used)) continue;
    map.set(row.email, { purpose: row.purpose, expiresAt: row.expires_at.toISOString(), expired });
  }
  return map;
}

/* ---------- Email ---------- */

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
let mailer: { token: string; client: MailtrapClient } | null = null;

/** Sends one plain, branded email through Mailtrap (Workspace → Integrations). Returns false when it could not be sent. */
export async function sendStaffEmail(to: string, subject: string, paragraphs: string[], button?: { label: string; url: string }, footnote?: string) {
  try {
    await loadIntegrationSecrets();
    const token = integrationValue("MAILTRAP_API_KEY");
    const from = integrationValue("NOTIFY_FROM_EMAIL") || integrationValue("ENQUIRY_FROM_EMAIL");
    if (!token || !from) {
      console.error("No Mailtrap token or sender address, staff email not sent.");
      return false;
    }
    if (mailer?.token !== token) mailer = { token, client: new MailtrapClient({ token }) };
    const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#1a1530">
    <p style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#4f9d8f;margin:0 0 12px">Kaara Realty Group</p>
    <h1 style="font-size:20px;margin:0 0 12px">${escapeHtml(subject)}</h1>
    ${paragraphs.map((text) => `<p style="font-size:14px;line-height:1.6;color:#4a4560;margin:0 0 14px">${escapeHtml(text)}</p>`).join("\n    ")}
    ${button ? `<p style="margin:22px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#2e7d6f;color:#fff;text-decoration:none;padding:12px 20px;font-size:12px;letter-spacing:.12em;text-transform:uppercase">${escapeHtml(button.label)}</a></p>
    <p style="font-size:12px;line-height:1.5;color:#8a85a0;margin:0 0 14px;word-break:break-all">Or open this link: ${escapeHtml(button.url)}</p>` : ""}
    ${footnote ? `<p style="font-size:12px;line-height:1.5;color:#8a85a0;margin-top:24px">${escapeHtml(footnote)}</p>` : ""}
  </div>`;
    const text = [subject, "", ...paragraphs, ...(button ? ["", `${button.label}: ${button.url}`] : []), ...(footnote ? ["", footnote] : [])].join("\n");
    // Mailtrap throws when it refuses a message.
    await mailer.client.send({ from: { email: from, name: "Kaara Workspace" }, to: [{ email: to }], subject: subject.slice(0, 150), html, text, category: "staff" });
    return true;
  } catch (error) {
    console.error("Staff email failed:", error instanceof Error ? error.message : error);
    return false;
  }
}

/** The invite or reset email. Returns whether it was sent. */
export function sendPasswordLinkEmail(input: { to: string; name: string | null; inviter: string; purpose: LinkPurpose; url: string; expiresAt: string }) {
  const expires = new Date(input.expiresAt).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi", timeZoneName: "short" });
  const hello = input.name ? `Hello ${input.name},` : "Hello,";
  return input.purpose === "invite"
    ? sendStaffEmail(
        input.to,
        "You're invited to the Kaara workspace",
        [hello, `${input.inviter} has added you to the Kaara Realty Group workspace. Choose your password to sign in.`, `The link works once and expires on ${expires}.`],
        { label: "Set your password", url: input.url },
        "If you weren't expecting this, you can ignore this email. Nothing happens until the link is used."
      )
    : sendStaffEmail(
        input.to,
        "Set a new password for the Kaara workspace",
        [hello, `${input.inviter} sent you a link to set a new password for the Kaara Realty Group workspace. Your current password keeps working until you use it.`, `The link works once and expires on ${expires}.`],
        { label: "Set a new password", url: input.url },
        "If you weren't expecting this, you can ignore this email."
      );
}
