import { cronAuthorised } from "@/lib/cronAuth";
import { submitToIndexNow } from "@/lib/indexnow";
import { notify } from "@/lib/notify";
import { listPeople } from "@/lib/people";
import { SITE_URL } from "@/lib/seo";
import { runSeoHealth, summariseFindings } from "@/lib/seoHealth";
import sitemap from "@/app/(site)/sitemap";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const RECENT_MS = 48 * 60 * 60 * 1000;

/** Catch-up for missed webhooks: every sitemap URL changed in the last 48 hours goes to IndexNow again. */
async function resubmitRecent() {
  const since = Date.now() - RECENT_MS;
  const recent = (await sitemap())
    .filter((entry) => entry.lastModified && new Date(entry.lastModified).getTime() >= since)
    // The sitemap escapes "&" for XML; IndexNow wants the plain URL.
    .map((entry) => entry.url.replace(/&amp;/g, "&"));
  return { recent: recent.length, ...(recent.length ? await submitToIndexNow(recent) : { ok: true, status: null, submitted: 0 }) };
}

async function alertAdmins(title: string, body: string) {
  const admins = (await listPeople()).filter((person) => person.role === "super_admin" || person.role === "admin");
  await notify(admins.map((person) => person.email), { kind: "seo.alert", title, body, link: "/admin/notifications" });
}

/**
 * Daily at 05:00 UTC from the Vercel cron in vercel.json, which sends `Bearer CRON_SECRET`: check the live site the way a
 * crawler reads it, alert admins on any problem, then nudge IndexNow. A GitHub workflow with audience "kaara-seo-health"
 * can call it too.
 */
async function run(request: Request) {
  if (!(await cronAuthorised(request, { audience: "kaara-seo-health", workflow: "seo-health.yml" }))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [report, indexNow] = await Promise.all([
    runSeoHealth(SITE_URL),
    resubmitRecent().catch((error) => {
      console.error("IndexNow catch-up failed:", error);
      return { recent: 0, ok: false, status: null, submitted: 0 };
    }),
  ]);
  if (!report.ok) {
    console.error("[seo-health]", JSON.stringify(report.findings));
    await alertAdmins(
      "Search crawl problem",
      `The daily check of ${SITE_URL} found ${report.findings.length} problem(s) that can stop Google or Bing reading the site:\n${summariseFindings(report)}`
    );
  }
  return Response.json({ ...report, indexNow });
}

export const GET = run;
export const POST = run;
