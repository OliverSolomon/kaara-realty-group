"use client";

/** Browser-side helpers: first-page/first-frame thumbnails and direct uploads to the media edge. */

export type InboxKindGuess = "image" | "video" | "audio" | "document";

export function kindOf(type: string, name: string): InboxKindGuess {
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  if (/\.(jpe?g|png|webp|gif|heic|avif)$/i.test(name)) return "image";
  if (/\.(mp4|mov|webm|m4v)$/i.test(name)) return "video";
  return "document";
}

/** Thumbnails need pdf.js and mammoth, so they load only when a file is actually shared. */
export async function makePreview(file: File): Promise<{ thumb: Blob | null; pages?: number; excerpt?: string }> {
  const { makePreview: run } = await import("./clientPreview");
  return run(file);
}

/** PUT to a signed URL with progress. */
export function putFile(url: string, body: Blob, type: string, onProgress?: (fraction: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", type);
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress?.(event.loaded / event.total); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(xhr.status === 413 ? "That file is too large." : "The upload failed.")));
    xhr.onerror = () => reject(new Error("The upload failed. Check your connection."));
    xhr.send(body);
  });
}

export const formatBytes = (size: number | null | undefined) => {
  if (!size) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / 1024 / 1024).toFixed(size < 10 * 1024 * 1024 ? 1 : 0)} MB`;
};

/** Android often puts a shared link inside the text. */
export const firstUrl = (text: string) => text.match(/https?:\/\/[^\s<>"']+/i)?.[0]?.replace(/[).,;!?]+$/, "") ?? null;
