import { adminFromRequest } from "@/lib/auth/admin";
import { getPool } from "@/lib/db";
import { integrationValue, loadIntegrationSecrets } from "@/lib/integrations/secrets";
import { bucketReady, signUpload } from "@/lib/mediaServer";
import { NOTIFICATION_KINDS, DEFAULT_CHANNELS, type NotificationPrefs } from "@/lib/notify";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const clip = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) || null : null);

export async function GET(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  await loadIntegrationSecrets();
  const pool = getPool();
  const { rows } = (await pool?.query("SELECT display_name, title, phone, avatar_url, bio, notify_prefs FROM staff_profiles WHERE email = $1", [staff.email])) ?? { rows: [] };
  const row = rows[0] ?? {};
  const devices = (await pool?.query<{ count: number }>("SELECT count(*)::int AS count FROM push_subscriptions WHERE email = $1", [staff.email]))?.rows[0]?.count ?? 0;
  return json({
    email: staff.email,
    name: row.display_name ?? staff.name,
    title: row.title ?? "",
    phone: row.phone ?? "",
    avatarUrl: row.avatar_url ?? null,
    bio: row.bio ?? "",
    prefs: (row.notify_prefs ?? {}) as NotificationPrefs,
    kinds: NOTIFICATION_KINDS,
    defaults: DEFAULT_CHANNELS,
    devices,
    storage: bucketReady(),
    emailEnabled: Boolean(integrationValue("MAILTRAP_API_KEY")),
  });
}

/** { op: "save", ...fields } | { op: "prefs", prefs } | { op: "avatar-sign", file } */
export async function POST(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  const pool = getPool();
  if (!pool) return json({ error: "The database is not configured." }, 503);
  const body = await request.json().catch(() => ({}));

  if (body.op === "avatar-sign") {
    const file = body.file ?? {};
    if (!String(file.type ?? "").startsWith("image/")) return json({ error: "Choose an image." }, 400);
    if (Number(file.size) > 8 * 1024 * 1024) return json({ error: "Photos can be up to 8 MB." }, 400);
    return json(signUpload(staff.email, String(file.name ?? "avatar.jpg"), String(file.type), Number(file.size), "avatars"));
  }

  if (body.op === "save") {
    const avatar = clip(body.avatarUrl, 600);
    const allowedAvatar = !avatar || avatar.startsWith((process.env.NEXT_PUBLIC_MEDIA_CDN_URL || "https://invalid.example").replace(/\/$/, "") + "/r/avatars/");
    if (!allowedAvatar) return json({ error: "Upload the photo here rather than linking it." }, 400);
    await pool.query(
      `INSERT INTO staff_profiles (email, display_name, title, phone, avatar_url, bio, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (email) DO UPDATE SET display_name = $2, title = $3, phone = $4, avatar_url = $5, bio = $6, updated_at = now()`,
      [staff.email, clip(body.name, 80), clip(body.title, 80), clip(body.phone, 40), avatar, clip(body.bio, 500)]
    );
    return json({ ok: true });
  }

  if (body.op === "prefs") {
    const raw = body.prefs ?? {};
    const channels: NotificationPrefs["channels"] = {};
    for (const kind of Object.keys(NOTIFICATION_KINDS) as (keyof typeof NOTIFICATION_KINDS)[]) {
      const entry = raw.channels?.[kind];
      if (entry && typeof entry === "object") channels[kind] = { app: entry.app !== false, push: Boolean(entry.push), email: Boolean(entry.email) };
    }
    const prefs: NotificationPrefs = { enabled: raw.enabled !== false, asked: true, channels };
    await pool.query(
      `INSERT INTO staff_profiles (email, notify_prefs, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (email) DO UPDATE SET notify_prefs = staff_profiles.notify_prefs || $2, updated_at = now()`,
      [staff.email, JSON.stringify(prefs)]
    );
    return json({ ok: true, prefs });
  }

  if (body.op === "onboarded") {
    // Remembers that the welcome flow ran, so it shows once per person, not once per browser.
    await pool.query(
      `INSERT INTO staff_profiles (email, notify_prefs, updated_at) VALUES ($1, '{"onboarded": true}', now())
       ON CONFLICT (email) DO UPDATE SET notify_prefs = staff_profiles.notify_prefs || '{"onboarded": true}', updated_at = now()`,
      [staff.email]
    );
    return json({ ok: true });
  }

  return json({ error: "Unknown request." }, 400);
}
