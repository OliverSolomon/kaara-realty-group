import "server-only";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getPool } from "@/lib/db";

/**
 * Integration keys kept in the workspace (Workspace → Integrations), so nobody has to edit the hosting settings to
 * connect WhatsApp or email sending. Each key falls back to the environment variable of the same name, then to a
 * built-in default where one exists. Secret values are encrypted at rest and never sent to the browser: only whether
 * they are set, and non-secret values, are.
 *
 * Call loadIntegrationSecrets() once at the start of a request that needs them, then read with integrationValue().
 */
export const INTEGRATION_KEYS = {
  WHATSAPP_PHONE_NUMBER_ID: { group: "whatsapp", label: "Phone number ID", secret: false, hint: "Meta Business → WhatsApp → API setup" },
  WHATSAPP_ACCESS_TOKEN: { group: "whatsapp", label: "Access token", secret: true, hint: "A permanent system-user token with whatsapp_business_messaging" },
  WHATSAPP_APP_SECRET: { group: "whatsapp", label: "App secret", secret: true, hint: "Meta app → Settings → Basic; proves messages come from Meta" },
  WHATSAPP_VERIFY_TOKEN: { group: "whatsapp", label: "Webhook verify token", secret: true, hint: "Any long random text; paste the same into Meta's webhook settings" },
  MAILTRAP_API_KEY: { group: "email", label: "Mailtrap API token", secret: true, hint: "Mailtrap → Sending → API tokens" },
  ENQUIRY_FROM_EMAIL: {
    group: "email",
    label: "Website emails sent from",
    secret: false,
    hint: "Enquiry and newsletter emails. An address on a domain verified in Mailtrap.",
    fallback: "noreply@www.kaararealtygroup.com",
  },
  NOTIFY_FROM_EMAIL: { group: "email", label: "Workspace notifications sent from", secret: false, hint: "Optional; uses the address above when empty" },
} as const satisfies Record<string, { group: IntegrationGroup; label: string; secret: boolean; hint: string; fallback?: string }>;

export type IntegrationGroup = "whatsapp" | "email";
export type IntegrationKey = keyof typeof INTEGRATION_KEYS;

const fallbackFor = (name: IntegrationKey): string | undefined => {
  const meta = INTEGRATION_KEYS[name];
  return "fallback" in meta ? meta.fallback : undefined;
};

let cache: { at: number; values: Map<string, string> } | null = null;

export async function loadIntegrationSecrets(force = false) {
  if (!force && cache && Date.now() - cache.at < 60_000) return;
  const values = new Map<string, string>();
  try {
    const rows = (await getPool()?.query<{ name: string; value: string; secret: boolean }>("SELECT name, value, secret FROM integration_secrets"))?.rows ?? [];
    for (const row of rows) {
      try {
        values.set(row.name, row.secret ? decryptSecret(row.value) : row.value);
      } catch {
        // An unreadable value (for example after ADMIN_ENCRYPTION_KEY changed) falls back to the environment.
      }
    }
  } catch {
    // Before migration 0012 the table does not exist; the environment variables still work.
  }
  cache = { at: Date.now(), values };
}

/** The workspace value if set, otherwise the environment variable, otherwise the built-in default. */
export function integrationValue(name: IntegrationKey): string | undefined {
  return cache?.values.get(name) || process.env[name] || fallbackFor(name) || undefined;
}

export type IntegrationField = {
  name: IntegrationKey;
  label: string;
  hint: string;
  secret: boolean;
  set: boolean;
  /** Non-secret values only. */
  value: string | null;
  /** The default used when nothing is set, shown as a placeholder. */
  fallback: string | null;
  source: "workspace" | "environment" | null;
};

/** What Integrations may show: non-secret values, and for secrets only whether and where they are set. */
export async function integrationFields(group: IntegrationGroup): Promise<IntegrationField[]> {
  await loadIntegrationSecrets(true);
  return (Object.keys(INTEGRATION_KEYS) as IntegrationKey[])
    .filter((name) => INTEGRATION_KEYS[name].group === group)
    .map((name) => {
      const meta = INTEGRATION_KEYS[name];
      const fromWorkspace = cache?.values.get(name);
      const value = fromWorkspace || process.env[name] || null;
      return {
        name,
        label: meta.label,
        hint: meta.hint,
        secret: meta.secret,
        set: Boolean(value),
        value: meta.secret ? null : value,
        fallback: fallbackFor(name) ?? null,
        source: fromWorkspace ? "workspace" : value ? "environment" : null,
      };
    });
}

/** Saves values; an empty string clears the workspace value (the environment variable, if any, applies again). */
export async function saveIntegrationValues(values: Partial<Record<IntegrationKey, string>>, actor: string) {
  const pool = getPool();
  if (!pool) throw new Error("The workspace database is not configured.");
  for (const [name, raw] of Object.entries(values) as [IntegrationKey, string][]) {
    const meta = INTEGRATION_KEYS[name];
    if (!meta) continue;
    const value = raw.trim();
    if (!value) {
      await pool.query("DELETE FROM integration_secrets WHERE name = $1", [name]);
      continue;
    }
    if (name.endsWith("_EMAIL") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error(`${meta.label}: enter a valid email address.`);
    await pool.query(
      `INSERT INTO integration_secrets (name, value, secret, updated_by) VALUES ($1, $2, $3, $4)
       ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value, secret = EXCLUDED.secret, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [name, meta.secret ? encryptSecret(value) : value, meta.secret, actor]
    );
  }
  await loadIntegrationSecrets(true);
}
