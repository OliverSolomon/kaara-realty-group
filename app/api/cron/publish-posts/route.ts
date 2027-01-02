import { cronAuthorised } from "@/lib/cronAuth";
import { publishDue } from "@/lib/social/publish";
import { sendDueReminders } from "@/lib/todos";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function run(request: Request) {
  if (!(await cronAuthorised(request, { audience: "kaara-publish-posts", workflow: "publish-posts.yml" }))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    // The same half-hourly run (.github/workflows/publish-posts.yml) also sends to-do reminders, so no extra schedule keeps
    // the database awake. The daily /api/cron/seo-health runs both again as a backstop.
    const [posts, todos] = await Promise.all([publishDue(), sendDueReminders().catch((error) => { console.error("To-do reminders failed:", error); return { reminders: 0 }; })]);
    return Response.json({ ok: true, ...posts, ...todos });
  } catch (error) {
    console.error("Scheduled publishing failed:", error);
    return Response.json({ ok: false }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
