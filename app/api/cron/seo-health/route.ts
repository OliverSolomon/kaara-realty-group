import { cronAuthorised } from "@/lib/cronAuth";
import { runAndRecordSeoHealth } from "@/lib/seoRuns";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * The daily run, at 05:00 UTC from the Vercel cron in vercel.json (Hobby allows daily crons only), which sends
 * `Bearer CRON_SECRET`. A GitHub workflow with audience "kaara-seo-health" can call it too.
 *
 * - Checks the live site the way a crawler reads it and alerts admins on anything that stops pages being found; every
 *   run is kept and shown in Workspace → SEO & Indexing → Daily site check.
 * - Re-sends the last 48 hours of changes to IndexNow, and asks Google (Search Console) to read the sitemap again.
 * - Raises Indexing to-dos for pages never sent, and closes the ones whose page has been sent since.
 * - Publishes due social posts and sends to-do reminders as a backstop. The frequent run is the GitHub workflow
 *   .github/workflows/publish-posts.yml calling /api/cron/publish-posts every 30 minutes; if GitHub ever pauses it
 *   (it disables schedules in repositories with no activity for 60 days), nothing waits more than a day. Each job
 *   claims its own work, so running both is safe.
 */
async function run(request: Request) {
  if (!(await cronAuthorised(request, { audience: "kaara-seo-health", workflow: "seo-health.yml" }))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const [{ report, indexNow, sitemapResubmission }, backstop] = await Promise.all([
    runAndRecordSeoHealth("cron", { resubmit: true }),
    frequentJobs(),
  ]);
  // Listings and articles that went live but were never sent to search engines become Indexing to-dos.
  const indexing = await (await import("@/lib/promote")).raiseIndexingTodos().catch((error) => {
    console.error("Indexing to-dos failed:", error);
    return { created: 0 };
  });
  return Response.json({ ...report, indexNow, sitemapResubmission, indexingTodos: indexing.created, ...backstop });
}

/** The same light jobs as /api/cron/publish-posts. Never throws. */
async function frequentJobs() {
  const [{ publishDue }, { sendDueReminders }] = await Promise.all([import("@/lib/social/publish"), import("@/lib/todos")]);
  const [posts, todos] = await Promise.all([
    publishDue().catch((error) => {
      console.error("Scheduled publishing failed:", error);
      return { postsError: true };
    }),
    sendDueReminders().catch((error) => {
      console.error("To-do reminders failed:", error);
      return { reminders: 0 };
    }),
  ]);
  return { ...posts, ...todos };
}

export const GET = run;
export const POST = run;
