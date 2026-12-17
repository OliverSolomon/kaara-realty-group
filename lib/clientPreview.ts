"use client";

import { kindOf } from "./clientMedia";

const canvasBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));

/** The first page of a PDF, drawn 480px wide. */
async function pdfThumb(file: Blob): Promise<{ blob: Blob | null; pages: number }> {
  const pdfjs = await import("pdfjs-dist");
  // A real worker, so pdf.js never runs its worker code on the page itself.
  pdfjs.GlobalWorkerOptions.workerPort ??= new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: 480 / base.width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport }).promise;
  const pages = doc.numPages;
  void doc.destroy();
  return { blob: await canvasBlob(canvas), pages };
}

/** A frame one second in (or a tenth of the way, for short clips). */
function videoThumb(file: Blob): Promise<Blob | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.src = url;
    const done = (blob: Blob | null) => { URL.revokeObjectURL(url); resolve(blob); };
    video.onloadedmetadata = () => { video.currentTime = Math.min(1, (video.duration || 1) / 10); };
    video.onseeked = async () => {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 640 / (video.videoWidth || 640));
      canvas.width = Math.round((video.videoWidth || 640) * scale);
      canvas.height = Math.round((video.videoHeight || 360) * scale);
      canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
      done(await canvasBlob(canvas));
    };
    video.onerror = () => done(null);
    setTimeout(() => done(null), 8000);
  });
}

/** A short text excerpt from the first page of a Word document. */
async function docxExcerpt(file: Blob) {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return value.replace(/\s+/g, " ").trim().slice(0, 600);
}

export async function makePreview(file: File): Promise<{ thumb: Blob | null; pages?: number; excerpt?: string }> {
  try {
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      const { blob, pages } = await pdfThumb(file);
      return { thumb: blob, pages };
    }
    if (kindOf(file.type, file.name) === "video") return { thumb: await videoThumb(file) };
    if (/\.docx$/i.test(file.name)) return { thumb: null, excerpt: await docxExcerpt(file) };
  } catch (error) {
    console.warn("Preview failed:", error);
  }
  return { thumb: null };
}

