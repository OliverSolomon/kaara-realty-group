import { adminFromRequest, audit } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import { INTEGRATION_KEYS, integrationFields, saveIntegrationValues, type IntegrationKey } from "@/lib/integrations/secrets";

/**
 * Saves WhatsApp or email-sending keys from Workspace → Integrations.
 * Email keys need an admin or super admin (Team access); WhatsApp keys need that and WhatsApp.
 */
export async function PUT(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return Response.json({ error: "Sign in again." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { group?: unknown; values?: Record<string, unknown> };
  const group = body.group;
  if (group !== "whatsapp" && group !== "email") return Response.json({ error: "Unknown integration." }, { status: 400 });
  const allowed = group === "whatsapp" ? can(staff, "users") && can(staff, "whatsapp") : can(staff, "users");
  if (!allowed) {
    return Response.json({ error: group === "whatsapp" ? "This needs an admin with WhatsApp access." : "This needs an admin or super admin." }, { status: 403 });
  }
  const values: Partial<Record<IntegrationKey, string>> = {};
  for (const [name, value] of Object.entries(body.values ?? {})) {
    const meta = INTEGRATION_KEYS[name as IntegrationKey];
    if (meta?.group === group && typeof value === "string") values[name as IntegrationKey] = value.slice(0, 2000);
  }
  try {
    await saveIntegrationValues(values, staff.email);
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
  // Which keys changed, never their values.
  await audit(staff.email, `integrations.${group}`, null, { keys: Object.keys(values) });
  return Response.json({ fields: await integrationFields(group) });
}
