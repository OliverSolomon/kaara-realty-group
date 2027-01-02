import "server-only";
import { getPool } from "@/lib/db";
import { notify } from "@/lib/notify";
import { peopleWith } from "@/lib/people";

/**
 * Requests for a login from /admin/request-access (db/migrations/0014). Each pending request has one To-do, given to
 * everyone who manages the Team, and a notification. Approving (Team → Add person, prefilled) creates the person and
 * sends them an invite link; approving or declining closes the To-do.
 */
export const ACCESS_KIND = "Access request";
/** Requests accepted from one email address in a day. */
const PER_EMAIL_PER_DAY = 3;

export interface AccessRequest {
  id: string;
  email: string;
  name: string;
  message: string;
  createdAt: string;
}

function db() {
  const pool = getPool();
  if (!pool) throw new Error("The database is not configured.");
  return pool;
}

/**
 * Stores a request and tells the Team managers. Never reveals whether the email is already on the team: the caller
 * always shows the same reply. A repeat while one is pending updates that one instead of opening another To-do.
 */
export async function submitAccessRequest(input: { email: string; name: string; message: string }) {
  const pool = db();
  const { rows: recent } = await pool.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM access_requests WHERE email = $1 AND created_at > now() - interval '1 day'",
    [input.email]
  );
  if ((recent[0]?.count ?? 0) >= PER_EMAIL_PER_DAY) return;

  const { rows: pending } = await pool.query<{ id: string }>("SELECT id FROM access_requests WHERE email = $1 AND status = 'pending' ORDER BY created_at DESC LIMIT 1", [input.email]);
  if (pending[0]) {
    await pool.query("UPDATE access_requests SET name = $2, message = $3 WHERE id = $1", [pending[0].id, input.name, input.message]);
    return;
  }

  const { rows } = await pool.query<{ id: string }>(
    "INSERT INTO access_requests (email, name, message) VALUES ($1, $2, $3) RETURNING id",
    [input.email, input.name, input.message]
  );
  const id = rows[0].id;
  const link = `/admin/team?request=${id}`;
  const title = `Access request: ${input.name} (${input.email})`.slice(0, 200);
  const managers = (await peopleWith("users")).map((person) => person.email);
  try {
    const { rows: todo } = await pool.query<{ id: string }>(
      `INSERT INTO todos (title, notes, kind, priority, tags, deal_ref, created_by)
       VALUES ($1, $2, $3, 'normal', $4, $5, 'workspace') RETURNING id`,
      [
        title,
        `${input.name} asked for a login to the workspace.${input.message ? `\n\nTheir message: ${input.message}` : ""}\n\nApprove or decline it in Team: ${link}\nApproving lets you choose their role or group; nothing is granted until you do.`,
        ACCESS_KIND,
        ["access"],
        `access:${id}`,
      ]
    );
    const todoId = todo[0]?.id;
    if (todoId) {
      await pool.query("UPDATE access_requests SET todo_id = $2 WHERE id = $1", [id, todoId]);
      if (managers.length) await pool.query("INSERT INTO todo_assignees (todo_id, email, assigned_by) SELECT $1, unnest($2::text[]), 'workspace' ON CONFLICT DO NOTHING", [todoId, managers]);
    }
  } catch (error) {
    console.error("Access request to-do failed:", error);
  }
  await notify(managers, {
    kind: "access.request",
    title,
    body: input.message ? input.message.slice(0, 300) : "Approve or decline it in Team.",
    link,
    meta: { id },
  });
}

export async function pendingAccessRequests(): Promise<AccessRequest[]> {
  const { rows } = await db().query<{ id: string; email: string; name: string; message: string; created_at: Date }>(
    "SELECT id, email, name, message, created_at FROM access_requests WHERE status = 'pending' ORDER BY created_at DESC LIMIT 50"
  );
  return rows.map((row) => ({ id: row.id, email: row.email, name: row.name, message: row.message, createdAt: row.created_at.toISOString() }));
}

/** Marks a pending request approved or declined and closes its To-do. Returns the request, or null if it was not pending. */
export async function decideAccessRequest(id: string, status: "approved" | "declined", actor: string) {
  const { rows } = await db().query<{ id: string; email: string; name: string; todo_id: string | null }>(
    `UPDATE access_requests SET status = $2, decided_by = $3, decided_at = now()
      WHERE id = $1 AND status = 'pending' RETURNING id, email, name, todo_id`,
    [id, status, actor]
  );
  const row = rows[0];
  if (!row) return null;
  await db().query(
    `UPDATE todos SET status = 'done', completed_by = $2, completed_at = now(), updated_at = now()
      WHERE status = 'open' AND (id = $1 OR deal_ref = $3)`,
    [row.todo_id, actor, `access:${row.id}`]
  );
  return row;
}

export async function accessRequest(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { rows } = await db().query<{ id: string; email: string; name: string; status: string }>("SELECT id, email, name, status FROM access_requests WHERE id = $1", [id]);
  return rows[0] ?? null;
}
