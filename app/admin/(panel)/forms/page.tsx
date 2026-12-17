import { requireAdmin } from "@/lib/auth/admin";
import FormsHome from "./FormsHome";

export const metadata = { title: "Forms · Kaara" };

export default async function FormsPage() {
  await requireAdmin("leads");
  return <FormsHome />;
}
