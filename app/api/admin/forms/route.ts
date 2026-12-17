import { randomBytes } from "node:crypto";
import { adminFromRequest, audit } from "@/lib/auth/admin";
import { getPool } from "@/lib/db";
import { FORM_TEMPLATES, QUESTION_TYPES, withIds, type Question } from "@/lib/forms";
import { recordLead } from "@/lib/leads";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const UUID = /^[0-9a-f-]{36}$/i;
const TYPES = new Set(QUESTION_TYPES.map((item) => item.value));
const clip = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function db() {
  const pool = getPool();
  if (!pool) throw new Error("The database is not configured.");
  return pool;
}

const slugify = (text: string) => text.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 60) || "form";

function cleanQuestions(raw: unknown): Question[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 80).flatMap((item) => {
    const label = clip(item?.label, 300);
    if (!label || !TYPES.has(item.type)) return [];
    const options = Array.isArray(item.options) ? [...new Set(item.options.map((option: unknown) => clip(option, 120)).filter(Boolean))].slice(0, 30) as string[] : undefined;
    return [{
      id: clip(item.id, 20).replace(/[^\w-]/g, "") || randomBytes(4).toString("hex"),
      type: item.type,
      label,
      help: clip(item.help, 300) || undefined,
      required: Boolean(item.required),
      options: ["choice", "checkbox", "dropdown"].includes(item.type) ? options ?? [] : undefined,
      role: ["name", "email", "phone"].includes(item.role) ? item.role : undefined,
    }];
  });
}

export async function GET(request: Request) {
  const staff = await adminFromRequest(request, "leads");
  if (!staff) return json({ error: "Unauthorized" }, 401);
  const id = new URL(request.url).searchParams.get("id");
  if (id) {
    if (!UUID.test(id)) return json({ error: "Not found" }, 404);
    const [form, responses] = await Promise.all([
      db().query("SELECT * FROM forms WHERE id = $1", [id]),
      db().query("SELECT id, answers, name, email, phone, score, status, lead_id, note, source, created_at FROM form_responses WHERE form_id = $1 ORDER BY created_at DESC LIMIT 1000", [id]),
    ]);
    if (!form.rows[0]) return json({ error: "Not found" }, 404);
    return json({ form: form.rows[0], responses: responses.rows });
  }
  const { rows } = await db().query(
    `SELECT f.id, f.slug, f.title, f.kind, f.status, f.updated_at, f.property_title,
            (SELECT count(*)::int FROM form_responses r WHERE r.form_id = f.id) AS responses,
            (SELECT count(*)::int FROM form_responses r WHERE r.form_id = f.id AND r.status = 'new') AS fresh,
            (SELECT round(avg(score), 1) FROM form_responses r WHERE r.form_id = f.id AND score IS NOT NULL) AS average
       FROM forms f ORDER BY f.updated_at DESC`
  );
  return json({ forms: rows, templates: FORM_TEMPLATES });
}

export async function POST(request: Request) {
  const staff = await adminFromRequest(request, "leads");
  if (!staff) return json({ error: "Unauthorized" }, 401);
  const body = await request.json().catch(() => ({}));
  try {
    switch (body.op) {
      case "create": {
        const template = FORM_TEMPLATES.find((item) => item.id === body.template);
        const title = template?.title ?? (clip(body.title, 150) || "Untitled form");
        const slug = `${slugify(title)}-${randomBytes(3).toString("hex")}`;
        const { rows } = await db().query<{ id: string }>(
          `INSERT INTO forms (slug, title, description, kind, questions, settings, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          [slug, title, template?.description ?? "", template?.kind ?? "Survey", JSON.stringify(template ? withIds(template.questions) : []), JSON.stringify(template?.settings ?? { leadCapture: true }), staff.email]
        );
        await audit(staff.email, "form.created", rows[0].id, { template: template?.id ?? null });
        return json({ ok: true, id: rows[0].id });
      }

      case "save": {
        const id = String(body.id ?? "");
        if (!UUID.test(id)) return json({ error: "Not found" }, 404);
        const title = clip(body.title, 150);
        if (!title) return json({ error: "Give the form a title." }, 400);
        const questions = cleanQuestions(body.questions);
        const status = ["draft", "open", "closed"].includes(body.status) ? body.status : "draft";
        if (status === "open" && !questions.some((question) => question.type !== "section")) return json({ error: "Add at least one question before opening the form." }, 400);
        const slug = slugify(clip(body.slug, 80) || title);
        if (slug.length < 3) return json({ error: "The link name is too short." }, 400);
        const taken = await db().query("SELECT 1 FROM forms WHERE slug = $1 AND id <> $2", [slug, id]);
        if (taken.rowCount) return json({ error: "Another form already uses that link. Choose a different one." }, 409);
        const settings = {
          confirmation: clip(body.settings?.confirmation, 500) || undefined,
          leadCapture: Boolean(body.settings?.leadCapture),
          notify: Array.isArray(body.settings?.notify) ? body.settings.notify.map(String).slice(0, 20) : [],
        };
        await db().query(
          `UPDATE forms SET title=$2, description=$3, slug=$4, status=$5, questions=$6, settings=$7, property_id=$8, property_title=$9, updated_at=now() WHERE id=$1`,
          [id, title, clip(body.description, 2000), slug, status, JSON.stringify(questions), JSON.stringify(settings), clip(body.propertyId, 100) || null, clip(body.propertyTitle, 200) || null]
        );
        return json({ ok: true, slug });
      }

      case "delete": {
        await db().query("DELETE FROM forms WHERE id = $1", [String(body.id ?? "")]);
        await audit(staff.email, "form.deleted", String(body.id ?? ""));
        return json({ ok: true });
      }

      case "response": {
        const id = String(body.id ?? "");
        if (!UUID.test(id)) return json({ error: "Not found" }, 404);
        if (body.status && ["new", "reviewed", "actioned", "archived"].includes(body.status)) await db().query("UPDATE form_responses SET status = $2 WHERE id = $1", [id, body.status]);
        if (typeof body.note === "string") await db().query("UPDATE form_responses SET note = $2 WHERE id = $1", [id, body.note.slice(0, 2000)]);
        if (body.delete) await db().query("DELETE FROM form_responses WHERE id = $1", [id]);
        return json({ ok: true });
      }

      case "lead": {
        const id = String(body.id ?? "");
        const { rows } = await db().query<{ name: string | null; email: string | null; phone: string | null; title: string; property_title: string | null; lead_id: string | null }>(
          "SELECT r.name, r.email, r.phone, r.lead_id, f.title, f.property_title FROM form_responses r JOIN forms f ON f.id = r.form_id WHERE r.id = $1",
          [id]
        );
        const row = rows[0];
        if (!row) return json({ error: "Not found" }, 404);
        if (row.lead_id) return json({ ok: true, leadId: row.lead_id });
        if (!row.phone && !row.email) return json({ error: "This response has no phone or email to follow up." }, 400);
        const lead = await recordLead({ kind: "form", name: row.name, email: row.email, phone: row.phone, message: `Answered “${row.title}”`, listingTitle: row.property_title, path: "/forms" });
        if (!lead) return json({ error: "The lead could not be created." }, 500);
        await db().query("UPDATE form_responses SET lead_id = $2, status = 'actioned' WHERE id = $1", [id, lead.id]);
        return json({ ok: true, leadId: lead.id });
      }

      default:
        return json({ error: "Unknown request." }, 400);
    }
  } catch (error) {
    console.error("Form request failed:", error);
    return json({ error: error instanceof Error ? error.message : "That did not work." }, 400);
  }
}
