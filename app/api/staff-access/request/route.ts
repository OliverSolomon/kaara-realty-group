import { submitAccessRequest } from "@/lib/auth/accessRequests";
import { withinRateLimit } from "@/lib/leads";

const SENT = { ok: true, message: "Request sent. You'll get an email once it's approved." };

/**
 * Public: a request for a login from /admin/request-access. The reply is the same whether or not the email is already
 * on the team, was already asked for, or was caught by the honeypot or the per-email limit, so it reveals nothing.
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (origin && host && new URL(origin).host !== host) return Response.json({ error: "Send the request from the sign-in page." }, { status: 403 });
  if (!(await withinRateLimit(request, "access-request", 5))) return Response.json({ error: "Too many requests. Wait a few minutes and try again." }, { status: 429 });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const name = text(body.name, 80);
  const email = text(body.email, 200).toLowerCase();
  const message = typeof body.message === "string" ? body.message.trim().slice(0, 1000) : "";
  if (!name) return Response.json({ error: "Enter your name." }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
  if (text(body.website, 200)) return Response.json(SENT);

  try {
    await submitAccessRequest({ email, name, message });
  } catch (error) {
    console.error("Access request failed:", error);
    return Response.json({ error: "Your request could not be sent. Please try again." }, { status: 500 });
  }
  return Response.json(SENT);
}
