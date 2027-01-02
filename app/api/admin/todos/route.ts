import { adminFromRequest, audit } from "@/lib/auth/admin";
import { notify } from "@/lib/notify";
import { listPeople } from "@/lib/people";
import { canEditTodo, checklistFor, db, itemDone, listCategories, listTodos, type ChecklistItem } from "@/lib/todos";
import { TODO_TEMPLATES } from "@/lib/todoTemplates";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const UUID = /^[0-9a-f-]{36}$/i;
const clip = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);
const CHECK_TYPES = ["check", "text", "number", "photos", "link", "date"];

function cleanChecklist(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 40).flatMap((item, index) => {
    const label = clip(item?.label, 120);
    if (!label) return [];
    return [{
      id: clip(item.id, 40)?.replace(/[^\w-]/g, "") || `item-${index}-${Date.now().toString(36)}`,
      label,
      type: CHECK_TYPES.includes(item.type) ? item.type : "check",
      required: Boolean(item.required),
      kinds: Array.isArray(item.kinds) ? item.kinds.map((kind: unknown) => String(kind).slice(0, 30)).slice(0, 10) : [],
      ...(item.type === "photos" ? { min: Math.max(1, Math.min(50, Number(item.min) || 1)) } : {}),
    }];
  });
}

export async function GET(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  const all = staff.role === "super_admin";
  const [todos, categories, people] = await Promise.all([listTodos(staff.email, all), listCategories(), listPeople()]);
  return json({ todos, categories, people: people.map(({ email, name, avatarUrl, title }) => ({ email, name, avatarUrl, title })), me: staff.email, canManage: staff.role !== "guest", templates: TODO_TEMPLATES });
}

export async function POST(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  const me = staff.email;
  const all = staff.role === "super_admin";
  const body = await request.json().catch(() => ({}));

  try {
    switch (body.op) {
      case "save": {
        const title = clip(body.title, 200);
        if (!title) return json({ error: "Give the to-do a title." }, 400);
        const id = body.id ? String(body.id) : null;
        if (id && (!UUID.test(id) || !(await canEditTodo(me, id, all)))) return json({ error: "You cannot change this to-do." }, 403);
        const parentId = body.parentId ? String(body.parentId) : null;
        if (parentId && (!UUID.test(parentId) || !(await canEditTodo(me, parentId, all)))) return json({ error: "You cannot add to this to-do." }, 403);
        const categoryId = typeof body.categoryId === "string" && UUID.test(body.categoryId) ? body.categoryId : null;
        const due = body.dueAt ? new Date(body.dueAt) : null;
        const tags = Array.isArray(body.tags) ? [...new Set(body.tags.map((tag: unknown) => String(tag).trim().toLowerCase().slice(0, 30)).filter(Boolean))].slice(0, 12) : [];
        const values = [
          title,
          clip(body.notes, 5000) ?? "",
          categoryId,
          clip(body.kind, 30),
          ["low", "normal", "high"].includes(body.priority) ? body.priority : "normal",
          due && !Number.isNaN(due.getTime()) ? due.toISOString() : null,
          tags,
          clip(body.propertyId, 100),
          clip(body.propertyTitle, 200),
          clip(body.dealRef, 100),
        ];
        let todoId = id;
        if (id) {
          await db().query(
            // A to-do keeps the checklist it was made with. Moving it to another category (or into one) takes that category's current checklist.
            `UPDATE todos SET title=$2, notes=$3, category_id=$4, kind=$5, priority=$6, due_at=$7, tags=$8, property_id=$9, property_title=$10, deal_ref=$11,
               checklist_def = CASE WHEN category_id IS DISTINCT FROM $4 OR (checklist_def IS NULL AND $4::uuid IS NOT NULL) THEN (SELECT c.checklist FROM todo_categories c WHERE c.id = $4) ELSE checklist_def END,
               publish_hint  = CASE WHEN category_id IS DISTINCT FROM $4 OR (checklist_def IS NULL AND $4::uuid IS NOT NULL) THEN (SELECT c.publish_hint FROM todo_categories c WHERE c.id = $4) ELSE publish_hint END,
               reminded_at = CASE WHEN due_at IS DISTINCT FROM $7 THEN NULL ELSE reminded_at END, updated_at=now() WHERE id=$1`,
            [id, ...values]
          );
        } else {
          const { rows } = await db().query<{ id: string }>(
            `INSERT INTO todos (title, notes, category_id, kind, priority, due_at, tags, property_id, property_title, deal_ref, parent_id, created_by, checklist_def, publish_hint)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,
               (SELECT c.checklist FROM todo_categories c WHERE c.id = $3), (SELECT c.publish_hint FROM todo_categories c WHERE c.id = $3)) RETURNING id`,
            [...values, parentId, me]
          );
          todoId = rows[0].id;
        }

        // Assignees: only people who can sign in. New ones are notified.
        if (Array.isArray(body.assignees)) {
          const known = new Set((await listPeople()).map((person) => person.email));
          const wanted = [...new Set<string>(body.assignees.map((email: unknown) => String(email).toLowerCase()))].filter((email) => known.has(email)).slice(0, 20);
          const { rows: before } = await db().query<{ email: string }>("SELECT email FROM todo_assignees WHERE todo_id = $1", [todoId]);
          const had = new Set(before.map((row) => row.email));
          await db().query("DELETE FROM todo_assignees WHERE todo_id = $1 AND NOT (email = ANY($2))", [todoId, wanted]);
          await db().query("INSERT INTO todo_assignees (todo_id, email, assigned_by) SELECT $1, e, $2 FROM unnest($3::text[]) e ON CONFLICT DO NOTHING", [todoId, me, wanted]);
          const added = wanted.filter((email) => !had.has(email));
          if (added.length) {
            const parent = parentId ? (await db().query<{ title: string }>("SELECT title FROM todos WHERE id = $1", [parentId])).rows[0]?.title : null;
            await notify(added, {
              kind: "todo.assigned",
              actor: me,
              title: parent ? `New task on “${parent}”: ${title}` : `To-do for you: ${title}`,
              body: [values[5] ? `Due ${new Date(values[5] as string).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" })}` : null, values[8]].filter(Boolean).join(" · ") || null,
              link: `/admin/tasks?todo=${parentId ?? todoId}`,
              meta: { id: todoId },
            });
          }
        }

        // Others working on the same property hear about new to-dos.
        if (!id && !parentId && values[7]) {
          const { rows: followers } = await db().query<{ email: string }>(
            `SELECT DISTINCT a.email FROM todos t JOIN todo_assignees a ON a.todo_id = t.id WHERE t.property_id = $1 AND t.id <> $2
             UNION SELECT DISTINCT created_by FROM todos WHERE property_id = $1 AND id <> $2`,
            [values[7], todoId]
          );
          await notify(followers.map((row) => row.email), { kind: "todo.added", actor: me, title: `New to-do on ${values[8]}: ${title}`, link: `/admin/tasks?todo=${todoId}`, meta: { id: todoId } });
        }
        return json({ ok: true, id: todoId });
      }

      case "status": {
        const id = String(body.id ?? "");
        if (!UUID.test(id) || !(await canEditTodo(me, id, all))) return json({ error: "You cannot change this to-do." }, 403);
        const done = body.status === "done";
        const { rows } = await db().query<{ title: string; created_by: string; parent_id: string | null }>(
          `UPDATE todos SET status = $2, completed_by = CASE WHEN $3 THEN $4 END, completed_at = CASE WHEN $3 THEN now() END, updated_at = now()
            WHERE id = $1 RETURNING title, created_by, parent_id`,
          [id, done ? "done" : "open", done, me]
        );
        if (done && rows[0]) {
          await notify([rows[0].created_by], { kind: "todo.done", actor: me, title: `Done: ${rows[0].title}`, body: `Completed by ${staff.name}`, link: `/admin/tasks?todo=${rows[0].parent_id ?? id}`, meta: { id } });
        }
        return json({ ok: true });
      }

      case "checklist": {
        const id = String(body.id ?? "");
        if (!UUID.test(id) || !(await canEditTodo(me, id, all))) return json({ error: "You cannot change this to-do." }, 403);
        const key = clip(body.key, 40);
        if (!key) return json({ error: "Missing item." }, 400);
        const value = typeof body.value === "string" ? body.value.slice(0, 2000) : typeof body.value === "number" || typeof body.value === "boolean" ? body.value : Array.isArray(body.value) ? body.value.slice(0, 60).map(String) : null;
        await db().query("UPDATE todos SET checklist = jsonb_set(checklist, $2, $3::jsonb, true), updated_at = now() WHERE id = $1", [id, `{${key}}`, JSON.stringify(value)]);
        // Is everything required now done?
        const { rows } = await db().query("SELECT t.checklist, t.kind, COALESCE(t.checklist_def, c.checklist) AS items FROM todos t LEFT JOIN todo_categories c ON c.id = t.category_id WHERE t.id = $1", [id]);
        const items = checklistFor(rows[0]?.items ? { checklist: rows[0].items } as never : undefined, rows[0]?.kind ?? null);
        const ready = items.filter((item) => item.required).every((item) => itemDone(item, rows[0]?.checklist?.[item.id]));
        return json({ ok: true, ready });
      }

      case "delete": {
        const id = String(body.id ?? "");
        const { rowCount } = await db().query("DELETE FROM todos WHERE id = $1 AND ($3 OR created_by = $2 OR parent_id IN (SELECT id FROM todos WHERE created_by = $2))", [id, me, all]);
        if (!rowCount) return json({ error: "Only the person who created it can delete it." }, 403);
        return json({ ok: true });
      }

      case "category.save": {
        if (staff.role === "guest") return json({ error: "Guests cannot change categories." }, 403);
        const name = clip(body.name, 60);
        if (!name) return json({ error: "Name the category." }, 400);
        const kinds = Array.isArray(body.kinds) ? [...new Set(body.kinds.map((kind: unknown) => String(kind).trim().slice(0, 30)).filter(Boolean))].slice(0, 10) : [];
        const values = [name, /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : "#4f9d8f", clip(body.icon, 30) ?? "tag", kinds, JSON.stringify(cleanChecklist(body.checklist)), Boolean(body.publishHint)];
        if (body.id) {
          await db().query("UPDATE todo_categories SET name=$2, color=$3, icon=$4, kinds=$5, checklist=$6, publish_hint=$7, updated_at=now() WHERE id=$1", [body.id, ...values]);
          await audit(me, "todo.category_updated", String(body.id));
          return json({ ok: true, id: body.id });
        }
        const { rows } = await db().query<{ id: string }>(
          "INSERT INTO todo_categories (name, color, icon, kinds, checklist, publish_hint, sort, created_by) VALUES ($1,$2,$3,$4,$5,$6,(SELECT COALESCE(max(sort),0)+1 FROM todo_categories),$7) RETURNING id",
          [...values, me]
        );
        return json({ ok: true, id: rows[0].id });
      }

      case "template.latest": {
        // "Use latest": this to-do takes its category's current checklist. Answers already given are kept.
        const id = String(body.id ?? "");
        if (!UUID.test(id) || !(await canEditTodo(me, id, all))) return json({ error: "You cannot change this to-do." }, 403);
        const { rowCount } = await db().query(
          `UPDATE todos t SET checklist_def = c.checklist, publish_hint = c.publish_hint, updated_at = now()
             FROM todo_categories c WHERE c.id = t.category_id AND t.id = $1`,
          [id]
        );
        if (!rowCount) return json({ error: "This to-do has no category to update from." }, 404);
        return json({ ok: true });
      }

      case "category.template": {
        // A starter template becomes the team's own category, which they then edit like any other.
        if (staff.role === "guest") return json({ error: "Guests cannot change categories." }, 403);
        const template = TODO_TEMPLATES.find((item) => item.id === body.template);
        if (!template) return json({ error: "That template does not exist." }, 400);
        const { rows: taken } = await db().query<{ name: string }>("SELECT name FROM todo_categories");
        const names = new Set(taken.map((row) => row.name.toLowerCase()));
        let name = template.name;
        for (let copy = 2; names.has(name.toLowerCase()); copy++) name = `${template.name} ${copy}`;
        const { rows } = await db().query<{ id: string }>(
          "INSERT INTO todo_categories (name, color, icon, kinds, checklist, publish_hint, sort, created_by) VALUES ($1,$2,$3,$4,$5,$6,(SELECT COALESCE(max(sort),0)+1 FROM todo_categories),$7) RETURNING id",
          [name, template.color, template.icon, template.kinds, JSON.stringify(cleanChecklist(template.checklist)), template.publishHint, me]
        );
        await audit(me, "todo.category_created", rows[0].id, { template: template.id });
        return json({ ok: true, id: rows[0].id, name });
      }

      case "category.delete": {
        if (staff.role === "guest") return json({ error: "Guests cannot change categories." }, 403);
        await db().query("DELETE FROM todo_categories WHERE id = $1", [String(body.id ?? "")]);
        await audit(me, "todo.category_deleted", String(body.id ?? ""));
        return json({ ok: true });
      }

      default:
        return json({ error: "Unknown request." }, 400);
    }
  } catch (error) {
    console.error("To-do request failed:", error);
    return json({ error: error instanceof Error ? error.message : "That did not work." }, 400);
  }
}
