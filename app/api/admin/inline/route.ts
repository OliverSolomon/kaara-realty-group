import { randomUUID } from "node:crypto";
import { adminFromRequest, audit } from "@/lib/auth/admin";
import { can } from "@/lib/auth/roles";
import { isSharedWith } from "@/lib/auth/shares";
import { CmsError, getDocument, publishDocument, saveDraft } from "@/lib/cms/server";
import { CMS_TYPES, HIDDEN_TYPES, SINGLETONS, type CmsField } from "@/lib/cms/types";
import { sanityWriter } from "@/lib/sanityAdmin";

/**
 * Saves one piece of text edited directly on the public website (components/SiteEditor.tsx). Only plain text fields
 * (string/text, not pick-lists) can be changed this way; articles' rich text, photos and lists of links open in the
 * workspace. With Content access the change is published at once; a co-editor the item was shared with saves a draft.
 *
 * Publishing changes only this one field of the live document (and of a pending draft, so the draft does not put the
 * old text back): someone's unfinished draft of the same page is never published by an on-page edit.
 */
// Dotted paths, with numbers for items in lists: "headline", "price.amount", "commitments.2.detail", "keyTakeaways.0".
const PATH_RE = /^[A-Za-z][A-Za-z0-9]*(\.([A-Za-z][A-Za-z0-9]*|\d{1,3})){0,4}$/;
const TEXT = new Set(["string", "text"]);

function fieldAt(fields: CmsField[], path: string[]): CmsField | null {
  const [head, ...rest] = path;
  const field = fields.find((item) => item.name === head);
  if (!field) return null;
  if (!rest.length) return field;
  if (field.type === "object") return fieldAt(field.fields ?? [], rest);
  if (field.type === "array" && /^\d+$/.test(rest[0])) {
    // A list of plain strings ("keyTakeaways.2") or of objects ("commitments.2.detail").
    if (rest.length === 1) {
      const member = (field.of ?? []).find((item) => TEXT.has(item.type));
      return member && !field.list ? { ...member, name: field.name, title: field.title } : null;
    }
    const member = (field.of ?? []).find((item) => item.fields?.length);
    return member ? fieldAt(member.fields ?? [], rest.slice(1)) : null;
  }
  return null;
}

/** Sets a value along the path, copying each level; list items must already exist (the page shows saved content). */
function setPath(target: Record<string, unknown>, path: string[], value: string) {
  const copy = { ...target };
  let node: Record<string, unknown> | unknown[] = copy;
  path.forEach((key, index) => {
    const last = index === path.length - 1;
    if (Array.isArray(node)) {
      const i = Number(key);
      if (!(i in node)) throw new CmsError("This item is not saved in the workspace yet. Open the page there once, then edit here.", 409);
      if (last) node[i] = value;
      else {
        node[i] = { ...(node[i] as Record<string, unknown>) };
        node = node[i] as Record<string, unknown>;
      }
      return;
    }
    const record = node as Record<string, unknown>;
    if (last) record[key] = value;
    else {
      const next = record[key];
      if (Array.isArray(next)) record[key] = [...next];
      else if (/^\d+$/.test(path[index + 1] ?? "")) throw new CmsError("This list is not saved in the workspace yet. Open the page there once, then edit here.", 409);
      else record[key] = { ...((next as Record<string, unknown>) ?? {}) };
      node = record[key] as Record<string, unknown> | unknown[];
    }
  });
  return copy;
}

/** The saved text at a path, so undo restores exactly what was stored (the page may show it in capitals). */
function getPath(target: unknown, path: string[]): string | null {
  let node = target;
  for (const key of path) {
    if (node === null || typeof node !== "object") return null;
    node = Array.isArray(node) ? node[Number(key)] : (node as Record<string, unknown>)[key];
  }
  return typeof node === "string" ? node : null;
}

/** "commitments.2.detail" as Sanity patch syntax: "commitments[2].detail". */
const sanityPath = (path: string[]) => path.reduce((out, key) => (/^\d+$/.test(key) ? `${out}[${key}]` : out ? `${out}.${key}` : key), "");

/**
 * A page that was never saved from the workspace or Studio shows the copy written into the page component, which is
 * the same as the schema's starting values. Before its first edit it is created from those starting values (text
 * only, lists get keys), so the first edit works and nothing else on the page changes.
 */
function seedSingleton(type: string): Record<string, unknown> {
  const seed: Record<string, unknown> = {};
  for (const field of CMS_TYPES[type]?.fields ?? []) {
    const value = field.initialValue;
    if (value === undefined) continue;
    seed[field.name] = Array.isArray(value)
      ? value.map((item) => (item && typeof item === "object" ? { _key: randomUUID().slice(0, 12), ...(item as object) } : item))
      : value;
  }
  return seed;
}

export async function POST(request: Request) {
  const staff = await adminFromRequest(request);
  if (!staff) return Response.json({ error: "Sign in to the workspace to edit the website." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { type?: string; id?: string; path?: string; value?: unknown };
  const type = typeof body.type === "string" ? body.type : "";
  const path = typeof body.path === "string" ? body.path : "";
  const schema = CMS_TYPES[type];
  if (!schema || HIDDEN_TYPES.has(type) || !PATH_RE.test(path) || typeof body.value !== "string" || body.value.length > 20_000) {
    return Response.json({ error: "That text cannot be edited here." }, { status: 400 });
  }
  const singleton = SINGLETONS.has(type);
  const docId = singleton ? type : typeof body.id === "string" ? body.id : "";
  const publish = can(staff, "content");
  if (!publish && !(await isSharedWith("content", `${type}:${docId}`, staff.email))) {
    return Response.json({ error: "Editing this needs Content access, or this item shared with you." }, { status: 403 });
  }

  const keys = path.split(".");
  const field = fieldAt(schema.fields, keys);
  if (!field || !TEXT.has(field.type) || field.list) {
    return Response.json({ error: "Only plain text can be edited on the page. Open it in the workspace for this one." }, { status: 400 });
  }
  const value = body.value.replace(/ /g, " ").replace(field.type === "string" ? /\s+/g : /[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (field.required && !value) return Response.json({ error: `${field.title} cannot be empty.` }, { status: 400 });
  const max = field.max ?? field.maxLength;
  if (max && value.length > max) return Response.json({ error: `${field.title} is limited to ${max} characters.` }, { status: 400 });

  try {
    const { current, published, draft } = await getDocument(type, docId);
    if (!current && !singleton) return Response.json({ error: "This item is not in the workspace. Open it there to edit." }, { status: 409 });

    if (publish && published) {
      // What visitors see is the published copy: that is what undo must put back.
      const previous = getPath(published, keys);
      setPath(published, keys, value); // Throws a clear 409 when a list item is missing.
      const client = sanityWriter();
      const tx = client.transaction().patch(published._id, (patch) => patch.ifRevisionId(published._rev!).set({ [sanityPath(keys)]: value }));
      if (draft) {
        // Keep a pending draft in step, so publishing it later does not bring the old text back.
        try {
          setPath(draft, keys, value);
          tx.patch(draft._id, (patch) => patch.ifRevisionId(draft._rev!).set({ [sanityPath(keys)]: value }));
        } catch {}
      }
      await tx.commit();
      await audit(staff.email, "content.inline_publish", `${type}:${docId}`, { path });
      return Response.json({ ok: true, published: true, value, previous });
    }

    // Never published (a page singleton that still shows its built-in copy, or a draft-only item), or a co-editor.
    // A page that still shows its built-in copy (nothing saved yet) is published with this change; a draft-only item
    // keeps being a draft, so its other unfinished changes do not go live. Co-editors save a draft.
    const base: Record<string, unknown> = { ...(singleton && !current ? seedSingleton(type) : {}), ...((current as Record<string, unknown>) ?? {}) };
    const goLive = publish && !draft;
    const previous = getPath(goLive ? base : (current ?? base), keys);
    const next = setPath(base, keys, value);
    if (goLive) await publishDocument(type, docId, next, current?._rev ?? null);
    else await saveDraft(type, docId, next, current?._rev ?? null);
    await audit(staff.email, goLive ? "content.inline_publish" : "content.inline_draft", `${type}:${docId}`, { path });
    return Response.json({ ok: true, published: goLive, value, previous });
  } catch (error) {
    if (error instanceof CmsError) return Response.json({ error: error.message }, { status: error.status });
    if ((error as { statusCode?: number })?.statusCode === 409) {
      return Response.json({ error: "Someone changed this page just now. Reload to get the latest version." }, { status: 409 });
    }
    console.error("Inline edit failed:", error);
    return Response.json({ error: "The change could not be saved." }, { status: 500 });
  }
}
