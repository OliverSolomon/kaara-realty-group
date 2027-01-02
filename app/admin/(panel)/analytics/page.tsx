import { requireAdmin } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import AnalyticsApp from "./AnalyticsApp";

export const metadata = { title: "Analytics" };

/** Analytics comes with View on SEO & Indexing, the same access as the Search page it sits beside. */
export default async function AnalyticsPage() {
  const staff = await requireAdmin("search");
  return <AnalyticsApp canManage={can(staff, ["search:manage", "ads:manage"])} />;
}
