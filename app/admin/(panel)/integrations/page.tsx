import { headers } from "next/headers";
import { requireAdmin } from "@/lib/auth/admin";
import { INTEGRATIONS_VISIBLE_TO, can } from "@/lib/auth/roles";
import { getPool } from "@/lib/db";
import { getGoogleSettings, toStatus } from "@/lib/google/settings";
import { indexNowKey } from "@/lib/indexnow";
import { integrationFields } from "@/lib/integrations/secrets";
import { mediaCdnEnabled } from "@/lib/media";
import { bucketReady } from "@/lib/mediaServer";
import { GTM_CONTAINER_ID } from "@/lib/site";
import { CHANNEL_INFO, type Channel } from "@/lib/social/channels";
import IntegrationsApp, { type IntegrationsData } from "./IntegrationsApp";

export const metadata = { title: "Integrations" };

/** Every connection the workspace relies on, with its status, in one place. */
export default async function IntegrationsPage() {
  const staff = await requireAdmin(INTEGRATIONS_VISIBLE_TO);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const pool = getPool();
  const [google, whatsapp, email, mailboxes, social] = await Promise.all([
    getGoogleSettings().then(toStatus).catch(() => null),
    integrationFields("whatsapp"),
    integrationFields("email"),
    pool?.query<{ email: string }>("SELECT email FROM mail_accounts ORDER BY email").then((r) => r.rows.map((row) => row.email)).catch(() => [] as string[]),
    pool?.query<{ channel: string; account_name: string | null }>("SELECT channel, account_name FROM social_connections ORDER BY channel").then((r) => r.rows).catch(() => []),
  ]);
  const data: IntegrationsData = {
    google: {
      account: google ? google.oauthAccountEmail || google.serviceAccountEmail : null,
      ready: google?.ready ?? { account: false, searchConsole: false, analytics: false, ads: false },
    },
    tracking: { gtm: GTM_CONTAINER_ID, ga4Property: google?.ga4PropertyId ?? null },
    whatsapp,
    email,
    mailboxes: mailboxes ?? [],
    social: (social ?? []).map((row) => ({ channel: CHANNEL_INFO[row.channel as Channel]?.label ?? row.channel, account: row.account_name })),
    indexNow: Boolean(indexNowKey()),
    media: { cdn: mediaCdnEnabled, uploads: bucketReady() },
    webhookUrl: `${origin}/api/whatsapp/webhook`,
    can: {
      google: can(staff, ["search:manage", "ads:manage"]),
      googleView: can(staff, ["search", "ads"]),
      search: can(staff, "search"),
      // WhatsApp has no levels in Kaara, so its keys need an admin who also has WhatsApp.
      whatsapp: can(staff, "users") && can(staff, "whatsapp"),
      email: can(staff, "users"),
      mail: can(staff, "mail"),
      posts: can(staff, "posts"),
      content: can(staff, "content"),
    },
  };
  return <IntegrationsApp data={data} />;
}
