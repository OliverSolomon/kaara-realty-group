import { getPool } from "@/lib/db";
import { responseScore, validateAnswers, type Question } from "@/lib/forms";
import { withinRateLimit } from "@/lib/leads";
import { notify, notifyPermission } from "@/lib/notify";

export const dynamic = "force-dynamic";

/** A visitor answers a public form. Rate limited, honeypot-checked, and only for open forms. */
export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const pool = getPool();
  if (!pool) return Response.json({ error: "Forms are unavailable right now." }, { status: 503 });
  if (!(await withinRateLimit(request, "form", 10))) return Response.json({ error: "Too many submissions. Please try again in a few minutes." }, { status: 429 });

  const body = await request.json().catch(() => ({}));
  // Bots fill every field; people never see this one.
  if (body.website) return Response.json({ ok: true });

  const { rows } = await pool.query<{ id: string; title: string; questions: Question[]; settings: { notify?: string[] }; status: string }>(
    "SELECT id, title, questions, settings, status FROM forms WHERE slug = $1",
    [slug]
  );
  const form = rows[0];
  if (!form || form.status !== "open") return Response.json({ error: "This form is not taking responses." }, { status: 404 });

  const checked = validateAnswers(form.questions, body.answers ?? {});
  if (!checked.ok) return Response.json({ error: checked.error, field: checked.field }, { status: 400 });
  const answers = checked.answers;
  const pick = (role: string) => {
    const question = form.questions.find((item) => item.role === role);
    const value = question ? answers[question.id] : undefined;
    return typeof value === "string" ? value : null;
  };
  const score = responseScore(form.questions, answers);
  const { rows: saved } = await pool.query<{ id: string }>(
    "INSERT INTO form_responses (form_id, answers, name, email, phone, score, source) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
    [form.id, JSON.stringify(answers), pick("name"), pick("email"), pick("phone"), score, String(body.source ?? "").slice(0, 100) || null]
  );

  const input = {
    kind: "form.response" as const,
    title: `New response to “${form.title}”`,
    body: [pick("name"), score !== null ? `Score ${score}/5` : null].filter(Boolean).join(" · ") || null,
    link: `/admin/forms/${form.id}?response=${saved[0].id}`,
    meta: { id: saved[0].id },
  };
  if (form.settings?.notify?.length) await notify(form.settings.notify, input);
  else await notifyPermission("leads", input);
  return Response.json({ ok: true });
}
