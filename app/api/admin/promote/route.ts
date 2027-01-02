import { adminFromRequest, audit } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import { sendNow, unsentItems } from "@/lib/promote";

export const maxDuration = 30;

/**
 * ?view=access: which "Get it seen" quick actions this person can use (asked by the buttons, so none is shown that
 * would only fail). Otherwise: pages that are published but were never sent to search engines.
 */
export async function GET(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return Response.json({ error: "No access." }, { status: 403 });
  if (new URL(request.url).searchParams.get("view") === "access") {
    return Response.json(
      { send: can(staff, ["search:edit", "content"]), inspect: can(staff, "search:edit"), ads: can(staff, "ads:edit"), posts: can(staff, "posts") },
      { headers: { "cache-control": "private, no-store" } }
    );
  }
  if (!can(staff, ["search", "content"])) return Response.json({ error: "No access." }, { status: 403 });
  return Response.json({ unsent: await unsentItems() });
}

/** "Send to search engines" on a listing or article: IndexNow now, and its Indexing to-do is closed. */
export async function POST(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff || !can(staff, ["search:edit", "content"])) {
    return Response.json({ error: "Sending pages to search engines needs Edit on SEO & Indexing, or Content access." }, { status: 403 });
  }
  const body = (await request.json().catch(() => ({}))) as { action?: string; type?: string; id?: string };
  if (body.action !== "send" || (body.type !== "property" && body.type !== "post") || !/^[A-Za-z0-9_-]{1,120}$/.test(body.id ?? "")) {
    return Response.json({ error: "Unknown action." }, { status: 400 });
  }
  try {
    const result = await sendNow(body.type, body.id!, staff.email);
    await audit(staff.email, "promote.send", `${body.type}:${body.id}`, { ok: result.ok });
    if (!result.ok) return Response.json({ ...result, error: "Search engines did not accept it. Try again in a few minutes." }, { status: 502 });
    return Response.json(result);
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 400 });
  }
}
