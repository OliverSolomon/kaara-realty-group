import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { bucketUrl } from "@/lib/media";

const CDN = (process.env.NEXT_PUBLIC_MEDIA_CDN_URL || "").replace(/\/$/, "");
export const bucketReady = () => Boolean(CDN && process.env.MEDIA_UPLOAD_SECRET);

export const MAX_SHARED_FILE = 200 * 1024 * 1024;

const extensionOf = (name: string) => name.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toLowerCase() ?? "bin";

/**
 * A short-lived URL the browser PUTs one file to. The Worker checks the signature,
 * the content type and the size, so the URL cannot be reused for anything else.
 */
export function signUpload(owner: string, fileName: string, type: string, size: number, folder = "inbox") {
  const secret = process.env.MEDIA_UPLOAD_SECRET;
  if (!CDN || !secret) throw new Error("File storage is not configured.");
  if (!Number.isFinite(size) || size <= 0) throw new Error("The file is empty.");
  if (size > MAX_SHARED_FILE) throw new Error("Files can be up to 200 MB.");
  const safeType = /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : "application/octet-stream";
  const ownerSlug = createHmac("sha256", secret).update(owner).digest("hex").slice(0, 12);
  const key = `${folder}/${ownerSlug}/${new Date().toISOString().slice(0, 7)}/${randomBytes(16).toString("hex")}.${extensionOf(fileName)}`;
  const exp = Math.floor(Date.now() / 1000) + 15 * 60;
  const max = size + 1024;
  const sig = createHmac("sha256", secret).update(`${key}\n${exp}\n${safeType}\n${max}`).digest("hex");
  const query = new URLSearchParams({ exp: String(exp), sig, type: safeType, max: String(max), name: fileName.slice(0, 150) });
  return { key, uploadUrl: `${CDN}/r/${key}?${query}`, url: bucketUrl(key)!, type: safeType };
}
