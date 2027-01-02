import "server-only";
import { getPool } from "@/lib/db";
import { indexNowKey, pageUrl, submitToIndexNow } from "@/lib/indexnow";
import { notify } from "@/lib/notify";
import { peopleWith } from "@/lib/people";
import { SITE_URL, publicUrl } from "@/lib/seo";
import { sanityWriter } from "@/lib/sanityAdmin";

/**
 * Getting new listings and Market Insights articles seen: finds published pages that search engines were never told
 * about, turns each into a to-do (kind "Indexing", with the "Get it seen" quick actions) and a notification for the
 * people with Edit on Search, and closes the to-do once the page is sent.
 */
export const INDEXING_KIND = "Indexing";

/** A page published a moment ago is not flagged before its publish-time send has been recorded. */
const GRACE_MS = 30 * 60_000;
/** One run never opens more than this many to-dos. */
const MAX_NEW = 25;

export type PromoteType = "property" | "post";
export type PromoteItem = { type: PromoteType; id: string; title: string; url: string; updatedAt: string | null };

const LISTING_PAGES: Record<string, string> = { buy: "/buy", sell: "/sell", stay: "/stay" };

/** Every published listing and article, read fresh from Sanity (drafts are not public, so they never count). */
export async function publishedItems(): Promise<PromoteItem[]> {
  const rows = await sanityWriter().fetch<{ _id: string; _type: PromoteType; title: string | null; slug: string; updatedAt: string | null }[]>(
    `*[_type in ["property", "post"] && defined(slug.current) && !(_id in path("drafts.**"))]{ _id, _type, title, "slug": slug.current, "updatedAt": _updatedAt }`
  );
  return rows.map((row) => ({
    type: row._type,
    id: row._id,
    title: (row.title ?? "").trim() || row.slug,
    url: pageUrl(row._type, row.slug),
    updatedAt: row.updatedAt,
  }));
}

/**
 * Published pages with no successful send since they last changed. Pages last changed before index_submissions
 * existed (its "baseline:" row) are left alone, so deploying this does not flood the to-do list.
 */
export async function unsentItems(): Promise<PromoteItem[]> {
  const pool = getPool();
  if (!pool) return [];
  const items = await publishedItems();
  type Row = { url: string; ok: boolean; submitted_at: string };
  const { rows } = await pool
    .query<Row>("SELECT url, ok, submitted_at FROM index_submissions WHERE url = ANY($1) OR url = 'baseline:'", [items.map((item) => item.url)])
    .catch(() => ({ rows: [] as Row[] }));
  const baselineRow = rows.find((row) => row.url === "baseline:");
  // Before migration 0013 there is nothing to compare with, so nothing is flagged.
  if (!baselineRow) return [];
  const baseline = Date.parse(baselineRow.submitted_at);
  const sent = new Map(rows.map((row) => [row.url, row]));
  return items.filter((item) => {
    const changed = item.updatedAt ? Date.parse(item.updatedAt) : 0;
    if (!changed || changed < baseline || Date.now() - changed < GRACE_MS) return false;
    const last = sent.get(item.url);
    return !last || !last.ok || Date.parse(last.submitted_at) < changed - 60_000;
  });
}

/**
 * Closes open Indexing to-dos whose page has been sent successfully since the to-do was opened (by any route: publish,
 * the Sanity webhook, "Send to search engines", the SEO & Indexing page or the daily re-send), or which is no longer
 * on the website.
 */
async function closeSentIndexingTodos(items: PromoteItem[]) {
  const pool = getPool();
  // An empty read from Sanity is more likely a fault than an empty website: close nothing then.
  if (!pool || !items.length) return 0;
  const { rows: open } = await pool.query<{ id: string; property_id: string; created_at: string }>(
    "SELECT id, property_id, created_at FROM todos WHERE kind = $1 AND status = 'open'",
    [INDEXING_KIND]
  );
  if (!open.length) return 0;
  const byKey = new Map(items.map((item) => [`${item.type}:${item.id}`, item]));
  type Row = { url: string; ok: boolean; submitted_at: string };
  const { rows } = await pool
    .query<Row>("SELECT url, ok, submitted_at FROM index_submissions WHERE url = ANY($1)", [items.map((item) => item.url)])
    .catch(() => ({ rows: [] as Row[] }));
  const sent = new Map(rows.map((row) => [row.url, row]));
  const done = open
    .filter((todo) => {
      const item = byKey.get(todo.property_id);
      if (!item) return true;
      const last = sent.get(item.url);
      return Boolean(last?.ok && Date.parse(last.submitted_at) >= Date.parse(todo.created_at));
    })
    .map((todo) => todo.id);
  if (!done.length) return 0;
  await pool.query(
    "UPDATE todos SET status = 'done', completed_by = 'workspace', completed_at = now(), updated_at = now() WHERE id = ANY($1::uuid[]) AND status = 'open'",
    [done]
  );
  return done.length;
}

/** Opens one to-do per unsent page (never a duplicate of an open one) and tells the people who look after Search. */
export async function raiseIndexingTodos(items?: PromoteItem[]) {
  const pool = getPool();
  // Without an IndexNow key nothing can be sent, so a to-do would only ask for something impossible.
  if (!pool || !indexNowKey()) return { created: 0 };
  // The daily run (no items given) first closes to-dos for pages that have since been sent.
  if (!items) await closeSentIndexingTodos(await publishedItems()).catch((error) => console.error("Closing Indexing to-dos failed:", error));
  const list = items ?? (await unsentItems());
  if (!list.length) return { created: 0 };
  const refs = list.map((item) => `${item.type}:${item.id}`);
  const { rows: open } = await pool.query<{ property_id: string }>(
    "SELECT property_id FROM todos WHERE kind = $1 AND status = 'open' AND property_id = ANY($2)",
    [INDEXING_KIND, refs]
  );
  const already = new Set(open.map((row) => row.property_id));
  const fresh = list.filter((item) => !already.has(`${item.type}:${item.id}`)).slice(0, MAX_NEW);
  if (!fresh.length) return { created: 0 };
  const recipients = (await peopleWith("search:edit")).map((person) => person.email);
  let created = 0;
  for (const item of fresh) {
    const noun = item.type === "property" ? "listing" : "article";
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO todos (title, notes, kind, priority, tags, property_id, property_title, created_by)
       VALUES ($1, $2, $3, 'normal', $4, $5, $6, 'workspace') RETURNING id`,
      [
        `Send to search engines: ${item.title}`.slice(0, 200),
        `This ${noun} is live on the website, but search engines have not been told about it yet.\n\n${item.url}\n\nUse “Send to search engines” below. You can also promote it with Google Ads or share it on social.`,
        INDEXING_KIND,
        ["seo", item.type === "property" ? "listing" : "insight"],
        `${item.type}:${item.id}`,
        item.title.slice(0, 200),
      ]
    );
    const todoId = rows[0]?.id;
    if (!todoId) continue;
    created++;
    if (recipients.length) {
      await pool
        .query("INSERT INTO todo_assignees (todo_id, email, assigned_by) SELECT $1, unnest($2::text[]), 'workspace' ON CONFLICT DO NOTHING", [todoId, recipients])
        .catch((error) => console.error("Indexing to-do assignees failed:", error));
    }
    await notify(recipients, {
      kind: "seo.unsent",
      title: `Not yet sent to search engines: ${item.title}`.slice(0, 200),
      body: `The ${noun} is live, but Google, Bing and AI search have not been told. Open the to-do to send it, promote it or share it.`,
      link: `/admin/tasks?todo=${todoId}`,
    });
  }
  return { created };
}

/** The public pages a listing or article appears on, as the Sanity webhook sends them. */
function pagesFor(item: PromoteItem, listingType: string | null) {
  if (item.type === "post") return [item.url, `${SITE_URL}/market-insights`];
  const index = listingType ? LISTING_PAGES[listingType] : undefined;
  return [item.url, SITE_URL, `${SITE_URL}/properties`, ...(index ? [publicUrl(index)] : [])];
}

/** Sends one page (and the lists it appears on) now, and closes its Indexing to-do when the engines accept it. */
export async function sendNow(type: PromoteType, id: string, actor: string) {
  if (!indexNowKey()) throw new Error("Telling Bing isn’t set up on this website yet (the web team needs to add INDEXNOW_KEY).");
  const doc = await sanityWriter().fetch<{ _id: string; title: string | null; slug: string | null; listingType: string | null; updatedAt: string } | null>(
    `*[_type == $type && _id == $id][0]{ _id, title, "slug": slug.current, listingType, "updatedAt": _updatedAt }`,
    { type, id }
  );
  if (!doc?.slug) throw new Error("That page is not published on the website yet. Publish it first.");
  const item: PromoteItem = { type, id, title: doc.title ?? doc.slug, url: pageUrl(type, doc.slug), updatedAt: doc.updatedAt };
  const result = await submitToIndexNow(pagesFor(item, doc.listingType));
  if (result.ok) await closeIndexingTodo(type, id, actor);
  return { ...result, url: item.url };
}

export async function closeIndexingTodo(type: PromoteType, id: string, actor: string) {
  await getPool()
    ?.query(
      "UPDATE todos SET status = 'done', completed_by = $2, completed_at = now(), updated_at = now() WHERE kind = $1 AND status = 'open' AND property_id = $3",
      [INDEXING_KIND, actor, `${type}:${id}`]
    )
    .catch((error) => console.error("Could not close the Indexing to-do:", error));
}

/**
 * After a publish from the workspace: tell IndexNow straight away (the Sanity webhook may also do it; a second send is
 * harmless), close any open Indexing to-do on success, and open one at once if the engines could not be told.
 */
export async function sendAfterPublish(type: string, id: string, doc: Record<string, unknown> | null, actor: string, previousSlug: string | null = null) {
  if (type !== "property" && type !== "post") return;
  const slug = (doc?.slug as { current?: string } | undefined)?.current;
  if (!slug || !indexNowKey()) return;
  const item: PromoteItem = { type, id, title: String(doc?.title ?? slug), url: pageUrl(type, slug), updatedAt: null };
  // A renamed page's old address goes too, so the engines learn it is gone.
  const old = previousSlug && previousSlug !== slug ? [pageUrl(type, previousSlug)] : [];
  const sent = await submitToIndexNow([...pagesFor(item, typeof doc?.listingType === "string" ? doc.listingType : null), ...old]);
  if (sent.ok) await closeIndexingTodo(type, id, actor);
  else await raiseIndexingTodos([item]).catch((error) => console.error("Indexing to-do failed:", error));
}
