import { audit } from "@/lib/auth/admin";
import { checkToken, redeemToken } from "@/lib/auth/invites";
import { passwordProblem } from "@/lib/auth/passwords";
import { withinRateLimit } from "@/lib/leads";

/** Public: sets a password from an invite or reset link (see /admin/set-password). The token is the only credential. */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (origin && host && new URL(origin).host !== host) return Response.json({ error: "Open the link from your email." }, { status: 403 });
  if (!(await withinRateLimit(request, "set-password", 20))) return Response.json({ error: "Too many tries. Wait a few minutes and try again." }, { status: 429 });

  const body = (await request.json().catch(() => ({}))) as { token?: unknown; password?: unknown };
  const token = typeof body.token === "string" ? body.token : "";
  const password = typeof body.password === "string" ? body.password : "";
  const problem = passwordProblem(password);
  if (problem) return Response.json({ error: problem }, { status: 400 });

  const state = await checkToken(token);
  if (!state.ok) {
    const message = state.reason === "used" ? "This link was already used. Sign in with your password, or ask an admin for a new link." : state.reason === "expired" ? "This link has expired. Ask an admin on your team for a new one." : "This link doesn't work. Open it from your email again.";
    return Response.json({ error: message }, { status: 410 });
  }
  try {
    const email = await redeemToken(token, password);
    if (!email) return Response.json({ error: "This link can no longer be used. Ask an admin on your team for a new one." }, { status: 410 });
    await audit(email, state.purpose === "invite" ? "staff.invite_accepted" : "staff.password_reset", email);
    return Response.json({ email });
  } catch (error) {
    console.error("Set password failed:", error);
    return Response.json({ error: "Your password could not be set. Please try again." }, { status: 500 });
  }
}
