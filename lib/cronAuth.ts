import { timingSafeEqual } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";

const GITHUB_ISSUER = "https://token.actions.githubusercontent.com";
const REPOSITORY = "OliverSolomon/kaara-realty-group";
const githubKeys = createRemoteJWKSet(new URL(`${GITHUB_ISSUER}/.well-known/jwks`));

/**
 * A scheduled job may call a cron route with `Bearer CRON_SECRET`, or, from a GitHub workflow on main, with a short-lived
 * identity token for this audience, so no secret is stored in GitHub.
 */
export async function cronAuthorised(request: Request, job: { audience: string; workflow: string }) {
  const header = request.headers.get("authorization") ?? "";
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const expected = Buffer.from(`Bearer ${secret}`);
    const given = Buffer.from(header);
    if (given.length === expected.length && timingSafeEqual(given, expected)) return true;
  }
  if (!header.startsWith("Bearer ")) return false;
  try {
    const { payload } = await jwtVerify(header.slice(7), githubKeys, { issuer: GITHUB_ISSUER, audience: job.audience });
    return (
      payload.repository === REPOSITORY &&
      payload.ref === "refs/heads/main" &&
      String(payload.workflow_ref ?? "").startsWith(`${REPOSITORY}/.github/workflows/${job.workflow}@`)
    );
  } catch {
    return false;
  }
}
