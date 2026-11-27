import { adminFromRequest, audit } from "@/lib/auth/admin";
import { getPool } from "@/lib/db";
import { canSeeCollection, canSeeItem, listInbox, ownsCollection, ownsItem, type InboxKind } from "@/lib/inbox";
import { linkPreview } from "@/lib/linkPreview";
import { bucketReady, signUpload } from "@/lib/mediaServer";
import { notify } from "@/lib/notify";
import { listPeople } from "@/lib/people";

export const dynamic = "force-dynamic";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const KINDS: InboxKind[] = ["link", "image", "video", "audio", "document", "text"];
const UUID = /^[0-9a-f-]{36}$/i;
const clip = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);

function db() {
  const pool = getPool();
  if (!pool) throw new Error("The database is not configured.");
  return pool;
}

export async function GET(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  const [inbox, people] = await Promise.all([listInbox(staff.email), listPeople()]);
  return json({ ...inbox, people: people.map(({ email, name, avatarUrl, title }) => ({ email, name, avatarUrl, title })), me: staff.email, storage: bucketReady() });
}

export async function POST(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return json({ error: "Unauthorized" }, 401);
  const body = await request.json().catch(() => ({}));
  const me = staff.email;

  try {
    switch (body.op) {
      case "sign": {
        const files = Array.isArray(body.files) ? body.files.slice(0, 20) : [];
        return json({ uploads: files.map((file: { name?: string; type?: string; size?: number }) => signUpload(me, String(file.name || "file"), String(file.type || ""), Number(file.size))) });
      }

      case "preview": {
        const url = clip(body.url, 2000);
        if (!url) return json({ error: "Add a link." }, 400);
        return json({ preview: await linkPreview(url) });
      }

      case "create": {
        const list = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
        const collectionId = typeof body.collectionId === "string" && UUID.test(body.collectionId) ? body.collectionId : null;
        if (collectionId && !(await canSeeCollection(me, collectionId))) return json({ error: "That group is not available." }, 403);
        const created: string[] = [];
        for (const raw of list) {
          const kind = KINDS.includes(raw.kind) ? raw.kind : "text";
          let preview = raw.preview && typeof raw.preview === "object" ? raw.preview : {};
          const url = clip(raw.url, 2000);
          if (kind === "link" && url && !preview.title) preview = await linkPreview(url).catch(() => ({ url }));
          // Only keys this person was just given an upload URL for are accepted (they start with their folder).
          const fileKey = clip(raw.fileKey, 300);
          const thumbKey = clip(raw.thumbKey, 300);
          const { rows } = await db().query<{ id: string }>(
            `INSERT INTO inbox_items (owner, kind, title, text, url, preview, file_key, file_name, mime, size, thumb_key, collection_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
            [me, kind, clip(raw.title, 300) ?? clip(preview.title, 300), clip(raw.text, 10_000), url, JSON.stringify(preview), fileKey, clip(raw.fileName, 200), clip(raw.mime, 120), Number(raw.size) || null, thumbKey, collectionId]
          );
          created.push(rows[0].id);
        }
        if (collectionId) await db().query("UPDATE inbox_collections SET updated_at = now() WHERE id = $1", [collectionId]);
        return json({ ok: true, ids: created });
      }

      case "update": {
        const id = String(body.id ?? "");
        if (!UUID.test(id) || !(await canSeeItem(me, id))) return json({ error: "That item is not available." }, 404);
        const owner = await ownsItem(me, id);
        if ("collectionId" in body) {
          const target = body.collectionId === null ? null : String(body.collectionId);
          if (target && (!UUID.test(target) || !(await canSeeCollection(me, target)))) return json({ error: "That group is not available." }, 403);
          if (!owner && !target) return json({ error: "Only the person who added it can remove it from a group." }, 403);
          await db().query("UPDATE inbox_items SET collection_id = $2 WHERE id = $1", [id, target]);
          if (target) await db().query("UPDATE inbox_collections SET updated_at = now() WHERE id = $1", [target]);
        }
        if ("title" in body) {
          if (!owner) return json({ error: "Only the person who added it can rename it." }, 403);
          await db().query("UPDATE inbox_items SET title = $2 WHERE id = $1", [id, clip(body.title, 300)]);
        }
        return json({ ok: true });
      }

      case "delete": {
        const ids = (Array.isArray(body.ids) ? body.ids : [body.id]).map(String).filter((id: string) => UUID.test(id)).slice(0, 100);
        const { rowCount } = await db().query("DELETE FROM inbox_items WHERE id = ANY($1) AND owner = $2", [ids, me]);
        return json({ ok: true, removed: rowCount });
      }

      case "collection.save": {
        const name = clip(body.name, 100);
        if (!name) return json({ error: "Name the group." }, 400);
        const kind = ["group", "property", "deal"].includes(body.kind) ? body.kind : "group";
        const values = [name, kind, clip(body.propertyId, 100), clip(body.propertyTitle, 200), clip(body.dealRef, 100)];
        if (body.id) {
          if (!UUID.test(String(body.id)) || !(await ownsCollection(me, String(body.id)))) return json({ error: "Only the owner can change this group." }, 403);
          await db().query(
            "UPDATE inbox_collections SET name = $2, kind = $3, property_id = $4, property_title = $5, deal_ref = $6, updated_at = now() WHERE id = $1",
            [body.id, ...values]
          );
          return json({ ok: true, id: body.id });
        }
        const { rows } = await db().query<{ id: string }>(
          "INSERT INTO inbox_collections (owner, name, kind, property_id, property_title, deal_ref) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
          [me, ...values]
        );
        const itemIds = (Array.isArray(body.itemIds) ? body.itemIds : []).map(String).filter((id: string) => UUID.test(id)).slice(0, 200);
        if (itemIds.length) await db().query("UPDATE inbox_items SET collection_id = $1 WHERE id = ANY($2) AND owner = $3", [rows[0].id, itemIds, me]);
        return json({ ok: true, id: rows[0].id });
      }

      case "collection.delete": {
        const id = String(body.id ?? "");
        if (!UUID.test(id) || !(await ownsCollection(me, id))) return json({ error: "Only the owner can delete this group." }, 403);
        await db().query("DELETE FROM inbox_collections WHERE id = $1", [id]);
        return json({ ok: true });
      }

      case "share": {
        const people = await listPeople();
        const known = new Set(people.map((person) => person.email));
        const emails = [...new Set<string>((Array.isArray(body.emails) ? body.emails : []).map((email: unknown) => String(email).toLowerCase()))].filter((email) => known.has(email) && email !== me).slice(0, 40);
        if (!emails.length) return json({ error: "Choose at least one person." }, 400);
        const note = clip(body.note, 300);
        const sender = people.find((person) => person.email === me)?.name ?? staff.name;

        if (body.collectionId) {
          const id = String(body.collectionId);
          if (!UUID.test(id) || !(await canSeeCollection(me, id))) return json({ error: "That group is not available." }, 404);
          await db().query(
            `INSERT INTO inbox_shares (collection_id, email, shared_by) SELECT $1, e, $2 FROM unnest($3::text[]) e ON CONFLICT DO NOTHING`,
            [id, me, emails]
          );
          const { rows } = await db().query<{ name: string; count: number }>("SELECT name, (SELECT count(*)::int FROM inbox_items WHERE collection_id = $1) AS count FROM inbox_collections WHERE id = $1", [id]);
          await notify(emails, { kind: "shared.item", actor: me, title: `${sender} shared “${rows[0]?.name}” with you`, body: note ?? `${rows[0]?.count ?? 0} items`, link: `/admin/shared?group=${id}`, meta: { id } });
        } else {
          const ids = (Array.isArray(body.itemIds) ? body.itemIds : []).map(String).filter((id: string) => UUID.test(id)).slice(0, 100);
          const visible = [];
          for (const id of ids) if (await canSeeItem(me, id)) visible.push(id);
          if (!visible.length) return json({ error: "Choose something to share." }, 400);
          await db().query(
            `INSERT INTO inbox_shares (item_id, email, shared_by) SELECT i, e, $1 FROM unnest($2::uuid[]) i CROSS JOIN unnest($3::text[]) e ON CONFLICT DO NOTHING`,
            [me, visible, emails]
          );
          const { rows } = await db().query<{ title: string | null; kind: string }>("SELECT title, kind FROM inbox_items WHERE id = $1", [visible[0]]);
          const what = visible.length === 1 ? `“${rows[0]?.title || `a ${rows[0]?.kind}`}”` : `${visible.length} items`;
          await notify(emails, { kind: "shared.item", actor: me, title: `${sender} shared ${what} with you`, body: note, link: `/admin/shared?item=${visible[0]}`, meta: { id: visible[0] } });
        }
        await audit(me, "inbox.shared", body.collectionId ?? null, { emails });
        return json({ ok: true });
      }

      case "unshare": {
        const email = String(body.email ?? "").toLowerCase();
        if (body.collectionId && (await ownsCollection(me, String(body.collectionId)))) {
          await db().query("DELETE FROM inbox_shares WHERE collection_id = $1 AND email = $2", [body.collectionId, email]);
        } else if (body.itemId && (await ownsItem(me, String(body.itemId)))) {
          await db().query("DELETE FROM inbox_shares WHERE item_id = $1 AND email = $2", [body.itemId, email]);
        } else if (email === me) {
          // Anyone can take themself off something shared with them.
          await db().query("DELETE FROM inbox_shares WHERE email = $1 AND (item_id = $2 OR collection_id = $3)", [me, body.itemId ?? null, body.collectionId ?? null]);
        } else return json({ error: "Only the owner can change who sees this." }, 403);
        return json({ ok: true });
      }

      default:
        return json({ error: "Unknown request." }, 400);
    }
  } catch (error) {
    console.error("Inbox request failed:", error);
    return json({ error: error instanceof Error ? error.message : "That did not work." }, 400);
  }
}
