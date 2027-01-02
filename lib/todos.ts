import "server-only";
import { getPool } from "@/lib/db";

export type ChecklistType = "check" | "text" | "number" | "photos" | "link" | "date";

export interface ChecklistItem {
  id: string;
  label: string;
  type: ChecklistType;
  required: boolean;
  /** Only for these kinds (for example "stay"); empty means every kind. */
  kinds?: string[];
  /** For photos: how many are needed. */
  min?: number;
}

export interface TodoCategory {
  id: string;
  name: string;
  color: string;
  icon: string;
  kinds: string[];
  checklist: ChecklistItem[];
  publishHint: boolean;
  sort: number;
}

export interface Todo {
  id: string;
  parentId: string | null;
  title: string;
  notes: string;
  categoryId: string | null;
  kind: string | null;
  status: "open" | "done";
  priority: "low" | "normal" | "high";
  dueAt: string | null;
  tags: string[];
  propertyId: string | null;
  propertyTitle: string | null;
  dealRef: string | null;
  checklist: Record<string, unknown>;
  /** The category's checklist as it was when this to-do was made (or moved to the category). Null for to-dos with no copy: read the category. */
  checklistDef: ChecklistItem[] | null;
  /** The category's "suggest the website" setting at the same moment. */
  publishHint: boolean | null;
  createdBy: string;
  completedBy: string | null;
  completedAt: string | null;
  createdAt: string;
  assignees: string[];
  /** True when this person sees the to-do only because a sub-task is theirs. */
  partial: boolean;
}

/** Two starting categories offered on first use. The person edits them before saving. */
export const SUGGESTED_CATEGORIES: Omit<TodoCategory, "id" | "sort">[] = [
  {
    name: "New property",
    color: "#4f9d8f",
    icon: "buildings",
    kinds: ["Stay", "Sale", "Rent"],
    publishHint: true,
    checklist: [
      { id: "owner", label: "Owner or agent name and phone", type: "text", required: true },
      { id: "location", label: "Exact location or map pin", type: "link", required: true },
      { id: "price", label: "Asking price", type: "number", required: true, kinds: ["Sale"] },
      { id: "rent", label: "Monthly rent", type: "number", required: true, kinds: ["Rent"] },
      { id: "rate", label: "Nightly rate", type: "number", required: true, kinds: ["Stay"] },
      { id: "photos", label: "Photos of every room", type: "photos", required: true, min: 8 },
      { id: "video", label: "Walk-through video", type: "check", required: false },
      { id: "ownership", label: "Ownership or title checked", type: "check", required: true, kinds: ["Sale"] },
      { id: "rules", label: "House rules and check-in time", type: "text", required: true, kinds: ["Stay"] },
      { id: "amenities", label: "Amenities listed", type: "check", required: true },
      { id: "description", label: "Description written", type: "check", required: true },
    ],
  },
  {
    name: "Client follow-up",
    color: "#d8c07a",
    icon: "handshake",
    kinds: ["Buyer", "Tenant", "Guest"],
    publishHint: false,
    checklist: [
      { id: "client", label: "Client name and phone", type: "text", required: true },
      { id: "budget", label: "Budget", type: "number", required: true },
      { id: "areas", label: "Preferred areas", type: "text", required: false },
      { id: "viewing", label: "Viewing date booked", type: "date", required: true },
      { id: "feedback", label: "Feedback after viewing recorded", type: "check", required: true },
    ],
  },
];

/** A to-do's checklist: its own copy when it has one, otherwise the category's current one. */
export function checklistFor(source: { checklist: ChecklistItem[] } | undefined, kind: string | null) {
  return (source?.checklist ?? []).filter((item) => !item.kinds?.length || (kind && item.kinds.includes(kind)));
}

export function itemDone(item: ChecklistItem, value: unknown) {
  if (item.type === "check") return value === true;
  if (item.type === "photos") return Array.isArray(value) ? value.length >= (item.min ?? 1) : Number(value) >= (item.min ?? 1);
  if (item.type === "number") return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  return typeof value === "string" && value.trim().length > 0;
}

export function db() {
  const pool = getPool();
  if (!pool) throw new Error("The database is not configured.");
  return pool;
}

export async function listCategories(): Promise<TodoCategory[]> {
  const { rows } = await db().query("SELECT id, name, color, icon, kinds, checklist, publish_hint, sort FROM todo_categories ORDER BY sort, created_at");
  return rows.map((row) => ({ id: row.id, name: row.name, color: row.color, icon: row.icon, kinds: row.kinds, checklist: row.checklist, publishHint: row.publish_hint, sort: row.sort }));
}

/**
 * What this person may see:
 *  - to-dos they created or are assigned to, with every sub-task;
 *  - for a sub-task given to them, the parent (marked partial) and only their own sub-tasks.
 * People with full access ("all") see everything.
 */
export async function listTodos(email: string, all = false): Promise<Todo[]> {
  const { rows } = await db().query(
    `WITH mine AS (
       SELECT t.id FROM todos t
        WHERE $2 OR t.created_by = $1 OR EXISTS (SELECT 1 FROM todo_assignees a WHERE a.todo_id = t.id AND a.email = $1)
     ),
     full_parents AS (
       SELECT id FROM mine WHERE id IN (SELECT id FROM todos WHERE parent_id IS NULL)
     ),
     visible AS (
       SELECT id, false AS partial FROM mine
       UNION
       SELECT c.id, false FROM todos c WHERE c.parent_id IN (SELECT id FROM full_parents)
       UNION
       SELECT p.id, true FROM todos p WHERE p.id IN (SELECT parent_id FROM todos WHERE id IN (SELECT id FROM mine) AND parent_id IS NOT NULL)
         AND p.id NOT IN (SELECT id FROM mine)
     )
     SELECT t.*, bool_and(v.partial) AS partial,
            COALESCE(ARRAY(SELECT a.email FROM todo_assignees a WHERE a.todo_id = t.id ORDER BY a.created_at), '{}') AS assignees
       FROM todos t JOIN visible v ON v.id = t.id
      GROUP BY t.id
      ORDER BY (t.status = 'done'), t.due_at NULLS LAST, t.sort, t.created_at DESC
      LIMIT 1000`,
    [email, all]
  );
  return rows.map((row) => ({
    id: row.id,
    parentId: row.parent_id,
    title: row.title,
    notes: row.notes,
    categoryId: row.category_id,
    kind: row.kind,
    status: row.status,
    priority: row.priority,
    dueAt: row.due_at ? new Date(row.due_at).toISOString() : null,
    tags: row.tags,
    propertyId: row.property_id,
    propertyTitle: row.property_title,
    dealRef: row.deal_ref,
    checklist: row.checklist ?? {},
    checklistDef: Array.isArray(row.checklist_def) ? row.checklist_def : null,
    publishHint: typeof row.publish_hint === "boolean" ? row.publish_hint : null,
    createdBy: row.created_by,
    completedBy: row.completed_by,
    completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    assignees: row.assignees,
    partial: Boolean(row.partial),
  }));
}

/** May this person change this to-do? Creator, an assignee, the parent's creator, or full access. */
export async function canEditTodo(email: string, id: string, all = false) {
  if (all) return true;
  const { rowCount } = await db().query(
    `SELECT 1 FROM todos t
      WHERE t.id = $2 AND (t.created_by = $1
        OR EXISTS (SELECT 1 FROM todo_assignees a WHERE a.todo_id = t.id AND a.email = $1)
        OR EXISTS (SELECT 1 FROM todos p WHERE p.id = t.parent_id AND (p.created_by = $1 OR EXISTS (SELECT 1 FROM todo_assignees a WHERE a.todo_id = p.id AND a.email = $1))))`,
    [email, id]
  );
  return Boolean(rowCount);
}

/** Remind owners and assignees once when an open to-do is due within a day (or overdue). Runs from the half-hourly GitHub workflow (/api/cron/publish-posts) and, as a backstop, the daily Vercel cron (/api/cron/seo-health). */
export async function sendDueReminders() {
  const { notify } = await import("@/lib/notify");
  const { rows } = await db().query<{ id: string; title: string; due_at: Date; created_by: string; parent_id: string | null; property_title: string | null; emails: string[] }>(
    `UPDATE todos t SET reminded_at = now()
      WHERE t.status = 'open' AND t.due_at IS NOT NULL AND t.due_at < now() + interval '24 hours' AND t.reminded_at IS NULL
      RETURNING t.id, t.title, t.due_at, t.created_by, t.parent_id, t.property_title,
        COALESCE(ARRAY(SELECT a.email FROM todo_assignees a WHERE a.todo_id = t.id), '{}') AS emails`
  );
  for (const row of rows) {
    const overdue = row.due_at.getTime() < Date.now();
    const when = row.due_at.toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" });
    await notify(row.emails.length ? row.emails : [row.created_by], {
      kind: "todo.due",
      title: `${overdue ? "Overdue" : "Due soon"}: ${row.title}`,
      body: [overdue ? `Was due ${when}` : `Due ${when}`, row.property_title].filter(Boolean).join(" · "),
      link: `/admin/tasks?todo=${row.parent_id ?? row.id}`,
      meta: { id: row.id },
    });
  }
  return { reminders: rows.length };
}
