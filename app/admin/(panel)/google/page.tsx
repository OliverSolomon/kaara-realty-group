import { requireAdmin } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import { getGoogleSettings, toStatus } from "@/lib/google/settings";
import GoogleApp from "./GoogleApp";

export const metadata = { title: "Google" };

export default async function GooglePage() {
  const staff = await requireAdmin(["search", "ads"]);
  return <GoogleApp initial={toStatus(await getGoogleSettings())} canManage={{ search: can(staff, "search:manage"), ads: can(staff, "ads:manage") }} />;
}
