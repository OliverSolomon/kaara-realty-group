"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PiCamera } from "react-icons/pi";
import { Avatar } from "@/components/admin/Avatars";
import { putFile } from "@/lib/clientMedia";

const FIELD = "min-h-11 w-full min-w-0 border border-white/15 bg-transparent px-3 text-base outline-none placeholder:text-white/30 focus:border-[#4f9d8f] sm:text-sm";
const LABEL = "mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-white/50";

async function resize(file: File) {
  const bitmap = await createImageBitmap(file);
  const size = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 400;
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, 400, 400);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The photo could not be read."))), "image/webp", 0.86));
}

export default function ProfileForm({ initial, storage }: { initial: { email: string; name: string; title: string; phone: string; bio: string; avatarUrl: string | null }; storage: boolean }) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  async function upload(file?: File) {
    if (!file) return;
    setUploading(true);
    try {
      const blob = await resize(file);
      const response = await fetch("/api/admin/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "avatar-sign", file: { name: "avatar.webp", type: "image/webp", size: blob.size } }) });
      const signed = await response.json();
      if (!response.ok) throw new Error(signed.error);
      await putFile(signed.uploadUrl, blob, signed.type);
      setForm((current) => ({ ...current, avatarUrl: signed.url }));
      toast.success("Photo ready. Save to keep it.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The photo could not be uploaded.");
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "save", ...form }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Your profile could not be saved.");
      toast.success("Profile saved");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Your profile could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5 sm:grid-cols-[auto_1fr]">
      <div className="flex flex-col items-center gap-2">
        <label className={`press group relative block cursor-pointer rounded-full ${storage ? "" : "pointer-events-none opacity-70"}`} aria-label="Change photo">
          <Avatar person={{ email: form.email, name: form.name || form.email, avatarUrl: form.avatarUrl }} size={96} ring={false} />
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
            <PiCamera size={22} aria-hidden="true" />
          </span>
          <input type="file" accept="image/*" className="sr-only" disabled={!storage || uploading} onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }} />
        </label>
        <span className="text-[11px] text-white/45">{uploading ? "Uploading…" : storage ? "Tap to change" : "Photo storage is off"}</span>
      </div>
      <div className="grid gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className={LABEL} htmlFor="p-name">Name</label><input id="p-name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className={FIELD} autoComplete="name" /></div>
          <div><label className={LABEL} htmlFor="p-title">Role or title</label><input id="p-title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Property scout" className={FIELD} /></div>
        </div>
        <div><label className={LABEL} htmlFor="p-phone">Phone</label><input id="p-phone" type="tel" inputMode="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="+254 …" className={FIELD} autoComplete="tel" /></div>
        <div><label className={LABEL} htmlFor="p-bio">About you</label><textarea id="p-bio" rows={2} maxLength={500} value={form.bio} onChange={(event) => setForm({ ...form, bio: event.target.value })} placeholder="Areas you cover, languages, anything your team should know" className={`${FIELD} resize-y py-2.5`} /></div>
        <button type="button" disabled={busy || !dirty} onClick={() => void save()} className="press min-h-11 justify-self-start border border-[#4f9d8f] bg-[#2e7d6f] px-5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8] disabled:opacity-40">{busy ? "Saving" : "Save profile"}</button>
      </div>
    </div>
  );
}
