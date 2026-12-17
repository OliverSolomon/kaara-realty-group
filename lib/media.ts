/**
 * Media URLs. Sanity images and files are served through the Cloudflare edge
 * (Worker "kaara-media") when NEXT_PUBLIC_MEDIA_CDN_URL is set, and straight
 * from cdn.sanity.io otherwise. Files shared into the admin live in R2 behind
 * the same Worker.
 *
 * Safe to import on the client: nothing here holds a secret.
 */
const CDN = (process.env.NEXT_PUBLIC_MEDIA_CDN_URL || "").replace(/\/$/, "");
const PROJECT = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID;
const DATASET = process.env.NEXT_PUBLIC_SANITY_DATASET;
const SANITY_PREFIX = `https://cdn.sanity.io/`;

export const mediaCdnEnabled = Boolean(CDN);

/** Rewrites a cdn.sanity.io URL for this project to the edge. Other URLs pass through. */
export function edgeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (!CDN || !url.startsWith(SANITY_PREFIX)) return url;
  const match = url.match(/^https:\/\/cdn\.sanity\.io\/(images|files)\/([^/]+)\/([^/]+)\/(.+)$/);
  if (!match || match[2] !== PROJECT || match[3] !== DATASET) return url;
  return `${CDN}/s/${match[1]}/${match[4]}`;
}

/** image-<hash>-<w>x<h>-<ext>  →  URL, optionally resized. */
export function imageRefUrl(ref: string | null | undefined, params?: string) {
  const match = ref?.match(/^image-([a-f0-9]+-\d+x\d+)-([a-z0-9]+)$/i);
  if (!match) return null;
  const base = CDN ? `${CDN}/s/images/${match[1]}.${match[2]}` : `https://cdn.sanity.io/images/${PROJECT}/${DATASET}/${match[1]}.${match[2]}`;
  return params ? `${base}?${params}` : base;
}

/** file-<hash>-<ext>  →  URL, with the extension, for videos, PDFs and other files. */
export function fileRefUrl(ref: string | null | undefined) {
  const match = ref?.match(/^file-([a-f0-9]+)-([a-z0-9]+)$/i);
  if (!match) return null;
  return CDN ? `${CDN}/s/files/${match[1]}.${match[2]}` : `https://cdn.sanity.io/files/${PROJECT}/${DATASET}/${match[1]}.${match[2]}`;
}

export const fileRefExtension = (ref: string | null | undefined) => ref?.match(/^file-[a-f0-9]+-([a-z0-9]+)$/i)?.[1]?.toLowerCase() ?? null;

const VIDEO_EXT = new Set(["mp4", "mov", "webm", "m4v", "ogv"]);
export const isVideoRef = (ref: string | null | undefined) => VIDEO_EXT.has(fileRefExtension(ref) ?? "");

/** A file in R2 by its key. */
export function bucketUrl(key: string | null | undefined) {
  if (!key) return null;
  return CDN ? `${CDN}/r/${key.split("/").map(encodeURIComponent).join("/")}` : null;
}

/** Google Drive share links → a direct preview URL that a <video> or <iframe> can load. */
export function driveEmbedUrl(url: string | null | undefined) {
  const id = url?.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]{20,})/)?.[1];
  return id ? `https://drive.google.com/file/d/${id}/preview` : null;
}
