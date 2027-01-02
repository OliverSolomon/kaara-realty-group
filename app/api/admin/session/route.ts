import { currentStaff } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import { hasAnyShare } from "@/lib/auth/shares";

export const dynamic = "force-dynamic";

/**
 * Lets the public website know whether the visitor is signed in to the workspace, so it can show the signed-in bar and,
 * for people who edit content, on-page text editing. Visitors who are not signed in get { signedIn: false } only.
 * Content access publishes; a co-editor with an item shared to them saves drafts of that item only.
 */
export async function GET() {
  const headers = { "cache-control": "private, no-store" };
  const staff = await currentStaff().catch(() => null);
  if (!staff) return Response.json({ signedIn: false }, { headers });
  const canPublish = can(staff, "content");
  const canEdit = canPublish || (await hasAnyShare(staff.email, "content"));
  return Response.json({ signedIn: true, name: staff.name, email: staff.email, canEdit, canPublish }, { headers });
}
