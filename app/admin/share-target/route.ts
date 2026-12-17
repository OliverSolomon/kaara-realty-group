import { NextResponse } from "next/server";
import { currentStaff } from "@/lib/auth/admin";
import { getPool } from "@/lib/db";
import { linkPreview } from "@/lib/linkPreview";

/**
 * Fallback for a share that arrives before the service worker is active (the very first
 * share after installing). Links and text are saved here; files need the worker, which
 * is active from the next share on.
 */
export async function POST(request: Request) {
  const staff = await currentStaff();
  if (!staff) return NextResponse.redirect(new URL("/admin/login", request.url), 303);
  const form = await request.formData().catch(() => null);
  const title = String(form?.get("title") ?? "").slice(0, 300) || null;
  const text = String(form?.get("text") ?? "").slice(0, 10_000) || null;
  const url = String(form?.get("url") ?? "") || text?.match(/https?:\/\/[^\s<>"']+/i)?.[0] || null;
  const hadFiles = (form?.getAll("files") ?? []).some((item) => typeof item === "object" && "size" in item && item.size > 0);
  const pool = getPool();
  if (pool && (url || text)) {
    const preview = url ? await linkPreview(url).catch(() => ({ url })) : {};
    await pool.query(
      "INSERT INTO inbox_items (owner, kind, title, text, url, preview) VALUES ($1, $2, $3, $4, $5, $6)",
      [staff.email, url ? "link" : "text", title ?? (preview as { title?: string }).title ?? null, url && text?.trim() === url ? null : text, url, JSON.stringify(preview)]
    );
  }
  return NextResponse.redirect(new URL(`/admin/shared${hadFiles ? "?incoming=failed" : ""}`, request.url), 303);
}
