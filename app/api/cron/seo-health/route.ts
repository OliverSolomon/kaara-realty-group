import { cronAuthorised } from "@/lib/cronAuth";
import { runAndRecordSeoHealth } from "@/lib/seoRuns";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Daily at 05:00 UTC from the Vercel cron in vercel.json, which sends `Bearer CRON_SECRET`: check the live site the way a
 * crawler reads it, alert admins on any problem, then nudge IndexNow. A GitHub workflow with audience "kaara-seo-health"
 * can call it too. Every run is kept and shown in Workspace → Search → Crawl health.
 */
async function run(request: Request) {
  if (!(await cronAuthorised(request, { audience: "kaara-seo-health", workflow: "seo-health.yml" }))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { report, indexNow } = await runAndRecordSeoHealth("cron");
  // Listings and articles that went live but were never sent to search engines become Indexing to-dos.
  const indexing = await (await import("@/lib/promote")).raiseIndexingTodos().catch((error) => {
    console.error("Indexing to-dos failed:", error);
    return { created: 0 };
  });
  return Response.json({ ...report, indexNow, indexingTodos: indexing.created });
}

export const GET = run;
export const POST = run;
