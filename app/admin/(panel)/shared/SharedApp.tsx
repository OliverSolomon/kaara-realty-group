"use client";
/* eslint-disable @next/next/no-img-element -- previews come from many hosts and the media edge. */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  PiArrowLeft,
  PiArrowSquareOut,
  PiBuildings,
  PiCheck,
  PiCheckSquare,
  PiFileDoc,
  PiFilePdf,
  PiFileText,
  PiFolderSimple,
  PiFolderSimplePlus,
  PiHandshake,
  PiImage,
  PiLink,
  PiMagnifyingGlass,
  PiMusicNote,
  PiNote,
  PiPaperPlaneTilt,
  PiPlayFill,
  PiPlus,
  PiShareNetwork,
  PiTrash,
  PiUploadSimple,
  PiX,
} from "react-icons/pi";
import { confirmDialog } from "@/components/admin/Dialogs";
import { Avatar, AvatarStack, type AvatarPerson } from "@/components/admin/Avatars";
import { PeoplePicker, PropertyPicker, type PersonOption } from "@/components/admin/Pickers";
import Select from "@/components/admin/Select";
import Sheet from "@/components/admin/Sheet";
import { firstUrl, formatBytes, kindOf, makePreview, putFile } from "@/lib/clientMedia";
import type { InboxCollection, InboxItem } from "@/lib/inbox";

type Filter = "all" | "link" | "media" | "document" | "text";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "link", label: "Links" },
  { id: "media", label: "Photos & video" },
  { id: "document", label: "Documents" },
  { id: "text", label: "Notes" },
];

async function api<T = Record<string, unknown>>(body: object): Promise<T> {
  const response = await fetch("/api/admin/inbox", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "That did not work.");
  return data as T;
}

interface Pending {
  title?: string;
  text?: string;
  url?: string;
  files: File[];
}

/** Uploads files and saves items. Shared by the share target, drag and drop and the Add sheet. */
async function saveAll(pending: Pending, collectionId: string | null, onProgress: (text: string) => void) {
  const items: Record<string, unknown>[] = [];
  const link = pending.url || firstUrl(pending.text ?? "");
  if (link) items.push({ kind: "link", url: link, title: pending.title || null, text: pending.text && pending.text.trim() !== link ? pending.text : null });
  else if (pending.text?.trim()) items.push({ kind: "text", title: pending.title || null, text: pending.text });

  if (pending.files.length) {
    const { uploads } = await api<{ uploads: { key: string; uploadUrl: string; type: string }[] }>({
      op: "sign",
      files: pending.files.map((file) => ({ name: file.name, type: file.type, size: file.size })),
    });
    for (let index = 0; index < pending.files.length; index += 1) {
      const file = pending.files[index];
      const upload = uploads[index];
      const label = pending.files.length > 1 ? `${index + 1} of ${pending.files.length}` : file.name;
      onProgress(`Preparing ${label}`);
      const preview = await makePreview(file);
      onProgress(`Uploading ${label}`);
      await putFile(upload.uploadUrl, file, upload.type, (fraction) => onProgress(`Uploading ${label} · ${Math.round(fraction * 100)}%`));
      let thumbKey: string | null = null;
      if (preview.thumb) {
        const { uploads: [thumb] } = await api<{ uploads: { key: string; uploadUrl: string; type: string }[] }>({ op: "sign", files: [{ name: "thumb.webp", type: "image/webp", size: preview.thumb.size }] });
        await putFile(thumb.uploadUrl, preview.thumb, thumb.type).then(() => { thumbKey = thumb.key; }).catch(() => undefined);
      }
      items.push({
        kind: kindOf(file.type, file.name),
        title: pending.files.length === 1 && pending.title ? pending.title : file.name,
        fileKey: upload.key,
        fileName: file.name,
        mime: upload.type,
        size: file.size,
        thumbKey,
        preview: { pages: preview.pages, excerpt: preview.excerpt },
      });
    }
  }
  if (!items.length) return 0;
  onProgress("Saving");
  await api({ op: "create", items, collectionId });
  return items.length;
}

const domainOf = (url: string | null) => {
  try { return url ? new URL(url).hostname.replace(/^www\./, "") : ""; } catch { return ""; }
};

function DocIcon({ item, size = 28 }: { item: InboxItem; size?: number }) {
  const name = item.fileName ?? "";
  if (item.mime === "application/pdf" || /\.pdf$/i.test(name)) return <PiFilePdf size={size} className="text-[#f0a08a]" aria-hidden="true" />;
  if (/\.(docx?|odt|rtf)$/i.test(name)) return <PiFileDoc size={size} className="text-[#8fb3ff]" aria-hidden="true" />;
  if (item.kind === "audio") return <PiMusicNote size={size} className="text-[#b9a8ff]" aria-hidden="true" />;
  return <PiFileText size={size} className="text-white/60" aria-hidden="true" />;
}

function Thumb({ item }: { item: InboxItem }) {
  const frame = "relative aspect-[4/3] w-full overflow-hidden bg-[#0f0b24]";
  if (item.kind === "link") {
    return (
      <div className={frame}>
        {item.preview.image ? (
          <img src={item.preview.image} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
        ) : (
          <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#1d1740] to-[#100b28]"><PiLink size={30} className="text-white/25" aria-hidden="true" /></div>
        )}
        <span className="absolute bottom-2 left-2 inline-flex max-w-[85%] items-center gap-1.5 bg-[#100b28]/85 px-2 py-1 text-[10px] text-white/80 backdrop-blur">
          {item.preview.icon && <img src={item.preview.icon} alt="" className="h-3 w-3" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
          <span className="truncate">{item.preview.siteName || domainOf(item.url)}</span>
        </span>
      </div>
    );
  }
  if (item.kind === "image") return <div className={frame}><img src={item.thumbUrl ?? item.fileUrl ?? ""} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" /></div>;
  if (item.kind === "video") {
    return (
      <div className={frame}>
        {item.thumbUrl ? <img src={item.thumbUrl} alt="" loading="lazy" className="h-full w-full object-cover" /> : <video src={`${item.fileUrl}#t=0.5`} preload="metadata" muted playsInline className="h-full w-full object-cover" />}
        <span className="absolute inset-0 flex items-center justify-center"><span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 backdrop-blur"><PiPlayFill size={18} className="ml-0.5 text-white" aria-hidden="true" /></span></span>
      </div>
    );
  }
  if (item.kind === "document" || item.kind === "audio") {
    return (
      <div className={`${frame} flex items-center justify-center`}>
        {item.thumbUrl ? (
          <img src={item.thumbUrl} alt="" loading="lazy" className="h-[92%] w-auto max-w-[80%] bg-white object-contain object-top shadow-[0_10px_30px_rgba(0,0,0,0.5)] transition-transform duration-300 group-hover:-translate-y-0.5" />
        ) : item.preview.excerpt ? (
          <div className="h-[92%] w-[72%] overflow-hidden bg-[#f6f3ec] p-3 text-[7px] leading-[1.45] text-[#3a3550] shadow-[0_10px_30px_rgba(0,0,0,0.5)]">{item.preview.excerpt}</div>
        ) : (
          <DocIcon item={item} size={40} />
        )}
        {item.preview.pages ? <span className="absolute bottom-2 right-2 bg-[#100b28]/85 px-1.5 py-0.5 text-[10px] text-white/70">{item.preview.pages} pages</span> : null}
      </div>
    );
  }
  return (
    <div className={`${frame} p-4`}>
      <PiNote size={18} className="text-[#d8c07a]" aria-hidden="true" />
      <p className="mt-2 line-clamp-5 whitespace-pre-wrap text-sm leading-relaxed text-white/75">{item.text}</p>
    </div>
  );
}

export default function SharedApp({ coEdits }: { coEdits: React.ReactNode }) {
  const router = useRouter();
  const params = useSearchParams();
  const [items, setItems] = useState<InboxItem[]>([]);
  const [collections, setCollections] = useState<InboxCollection[]>([]);
  const [people, setPeople] = useState<PersonOption[]>([]);
  const [me, setMe] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [progress, setProgress] = useState("");
  const [adding, setAdding] = useState(false);
  const [sharing, setSharing] = useState<{ itemIds?: string[]; collectionId?: string } | null>(null);
  const [grouping, setGrouping] = useState<{ itemIds: string[]; edit?: InboxCollection } | null>(null);
  const [viewing, setViewing] = useState<InboxItem | null>(null);
  const [dragging, setDragging] = useState(false);
  const handledIncoming = useRef<string | null>(null);
  const groupId = params.get("group");
  const group = collections.find((item) => item.id === groupId) ?? null;

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/inbox", { cache: "no-store" });
    if (!response.ok) return;
    const data = await response.json();
    setItems(data.items);
    setCollections(data.collections);
    setPeople(data.people);
    setMe(data.me);
    setLoaded(true);
  }, []);

  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);

  const byEmail = useMemo(() => new Map(people.map((person) => [person.email, person])), [people]);
  const personFor = useCallback((email: string): AvatarPerson => byEmail.get(email) ?? { email, name: email.split("@")[0] }, [byEmail]);

  const run = useCallback(async (pending: Pending, collectionId: string | null) => {
    const id = toast.loading("Saving to Shared");
    try {
      const count = await saveAll(pending, collectionId, (text) => { setProgress(text); toast.loading(text, { id }); });
      toast.success(count === 1 ? "Saved to Shared" : `${count} items saved to Shared`, { id });
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That could not be saved.", { id });
      throw error;
    } finally {
      setProgress("");
    }
  }, [load]);

  // Things shared from the phone arrive through the service worker.
  useEffect(() => {
    const incoming = params.get("incoming");
    if (!incoming || handledIncoming.current === incoming) return;
    handledIncoming.current = incoming;
    if (incoming === "failed") { toast.error("That share could not be received. Try sharing it again."); router.replace("/admin/shared"); return; }
    (async () => {
      try {
        const metaResponse = await fetch(`/admin/__share/${incoming}/meta`);
        if (!metaResponse.ok) throw new Error("gone");
        const meta = await metaResponse.json();
        const files: File[] = [];
        for (const file of meta.files as { key: string; name: string; type: string }[]) {
          const blob = await (await fetch(file.key)).blob();
          files.push(new File([blob], file.name, { type: file.type }));
        }
        await run({ title: meta.title, text: meta.text, url: meta.url, files }, null);
        navigator.serviceWorker?.controller?.postMessage({ type: "share-done", id: incoming });
      } catch (error) {
        if (error instanceof Error && error.message === "gone") toast.message("That share was already saved.");
      } finally {
        router.replace("/admin/shared");
      }
    })();
  }, [params, router, run]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return items.filter((item) => {
      if (groupId ? item.collectionId !== groupId : false) return false;
      if (filter === "media" && !["image", "video"].includes(item.kind)) return false;
      if (filter === "document" && !["document", "audio"].includes(item.kind)) return false;
      if ((filter === "link" || filter === "text") && item.kind !== filter) return false;
      if (!term) return true;
      return [item.title, item.text, item.url, item.fileName, item.preview.title, item.preview.description, item.preview.siteName].some((value) => value?.toLowerCase().includes(term));
    });
  }, [items, filter, query, groupId]);

  const toggle = (id: string) => setSelected((list) => (list.includes(id) ? list.filter((one) => one !== id) : [...list, id]));
  const stopSelecting = () => { setSelecting(false); setSelected([]); };

  async function remove(ids: string[]) {
    const mine = ids.filter((id) => items.find((item) => item.id === id)?.owner === me);
    if (!mine.length) { toast.error("You can only delete things you added."); return; }
    if (!(await confirmDialog({ title: mine.length === 1 ? "Delete this item?" : `Delete ${mine.length} items?`, body: "They are removed for everyone they were shared with.", confirmLabel: "Delete", danger: true }))) return;
    await api({ op: "delete", ids: mine });
    toast.success(mine.length === 1 ? "Deleted" : `${mine.length} items deleted`);
    stopSelecting();
    await load();
  }

  return (
    <div
      className="relative"
      onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }}
      onDragLeave={(event) => { if (event.currentTarget === event.target) setDragging(false); }}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        setDragging(false);
        void run({ files: [...event.dataTransfer.files] }, groupId).catch(() => undefined);
      }}
    >
      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center border-2 border-dashed border-[#7fd0c1] bg-[#100b28]/80">
          <p className="font-serif text-2xl">Drop to save to Shared</p>
        </div>
      )}

      {group ? (
        <div>
          <Link href="/admin/shared" className="inline-flex min-h-11 items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#4f9d8f]"><PiArrowLeft size={13} aria-hidden="true" /> All shared</Link>
          <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
                {group.kind === "property" ? <PiBuildings size={13} aria-hidden="true" /> : group.kind === "deal" ? <PiHandshake size={13} aria-hidden="true" /> : <PiFolderSimple size={13} aria-hidden="true" />}
                {group.kind === "property" ? "Property" : group.kind === "deal" ? "Deal" : "Group"}
                {group.propertyTitle ? ` · ${group.propertyTitle}` : ""}{group.dealRef ? ` · ${group.dealRef}` : ""}
              </p>
              <h1 className="mt-1 break-words font-serif text-3xl">{group.name}</h1>
              <p className="mt-1 text-sm text-white/55">{group.count} item{group.count === 1 ? "" : "s"}{group.owner !== me ? ` · from ${personFor(group.owner).name}` : ""}</p>
            </div>
            <div className="flex items-center gap-2">
              {group.sharedWith.length > 0 && <AvatarStack people={group.sharedWith.map(personFor)} />}
              <button type="button" onClick={() => setSharing({ collectionId: group.id })} className="press inline-flex min-h-11 items-center gap-2 border border-[#4f9d8f] bg-[#2e7d6f] px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8]"><PiShareNetwork size={15} aria-hidden="true" /> Share</button>
              {group.owner === me && (
                <button type="button" onClick={() => setGrouping({ itemIds: [], edit: group })} className="press min-h-11 border border-white/20 px-3 text-[10px] font-bold uppercase tracking-[0.14em]">Edit</button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-serif text-3xl">Shared</h1>
            <p className="mt-1 text-sm text-white/55">Links, photos and documents you share from your phone, grouped by property or deal.</p>
          </div>
          <button type="button" onClick={() => setAdding(true)} className="press hidden min-h-11 items-center gap-2 border border-[#4f9d8f] bg-[#2e7d6f] px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8] sm:inline-flex"><PiPlus size={15} aria-hidden="true" /> Add</button>
        </div>
      )}

      {!group && collections.length > 0 && (
        <section aria-label="Groups" className="mt-6">
          <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0 xl:grid-cols-4">
            {collections.map((item) => (
              <Link key={item.id} href={`/admin/shared?group=${item.id}`} className="press group flex w-56 shrink-0 snap-start flex-col justify-between gap-3 border border-white/10 bg-[#171232] p-4 transition-colors hover:border-white/25 lg:w-auto">
                <span className="flex items-center justify-between gap-2">
                  <span className="flex h-9 w-9 items-center justify-center bg-white/[0.06] text-[#7fd0c1]">
                    {item.kind === "property" ? <PiBuildings size={18} aria-hidden="true" /> : item.kind === "deal" ? <PiHandshake size={18} aria-hidden="true" /> : <PiFolderSimple size={18} aria-hidden="true" />}
                  </span>
                  {item.sharedWith.length > 0 && <AvatarStack people={item.sharedWith.map(personFor)} max={3} size={22} />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium">{item.name}</span>
                  <span className="block truncate text-xs text-white/45">{item.count} item{item.count === 1 ? "" : "s"}{item.propertyTitle ? ` · ${item.propertyTitle}` : ""}{item.owner !== me ? ` · ${personFor(item.owner).name}` : ""}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="sticky top-14 z-20 -mx-4 mt-5 border-b border-white/5 bg-[#100b28]/90 px-4 py-2 backdrop-blur-md lg:top-0 lg:mx-0 lg:px-0">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-0 flex-1 basis-56 items-center gap-2 border border-white/15 px-3 focus-within:border-[#4f9d8f]">
            <PiMagnifyingGlass size={15} aria-hidden="true" className="shrink-0 text-white/40" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search titles, sites and notes" aria-label="Search shared items" className="min-h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-white/30 sm:text-sm" />
          </label>
          <button type="button" aria-pressed={selecting} onClick={() => (selecting ? stopSelecting() : setSelecting(true))} className={`press inline-flex min-h-11 items-center gap-2 border px-3 text-[10px] font-bold uppercase tracking-[0.14em] ${selecting ? "border-[#7fd0c1] text-[#7fd0c1]" : "border-white/15 text-white/70"}`}>
            <PiCheckSquare size={15} aria-hidden="true" /> {selecting ? "Done" : "Select"}
          </button>
        </div>
        <nav aria-label="Filter shared items" className="no-scrollbar -mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4 lg:mx-0 lg:px-0">
          {FILTERS.map((item) => (
            <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => setFilter(item.id)} className={`min-h-9 shrink-0 border px-3 text-[10px] font-bold uppercase tracking-[0.14em] transition-colors ${filter === item.id ? "border-[#4f9d8f] bg-[#2e7d6f]/20 text-white" : "border-white/12 text-white/50 hover:text-white/80"}`}>
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      {progress && <p role="status" className="mt-4 border border-[#4f9d8f]/40 bg-[#2e7d6f]/10 px-3 py-2 text-sm text-[#7fd0c1]">{progress}</p>}

      {!loaded ? (
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4" aria-hidden="true">
          {Array.from({ length: 8 }, (_, index) => <div key={index} className="aspect-[4/5] animate-pulse bg-white/[0.04]" />)}
        </div>
      ) : visible.length === 0 ? (
        <div className="mt-5 border border-dashed border-white/15 px-6 py-14 text-center">
          <PiShareNetwork size={30} aria-hidden="true" className="mx-auto text-[#7fd0c1]" />
          <h2 className="mt-3 font-serif text-2xl">{items.length ? "Nothing matches" : "Share anything to Kaara"}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-white/55">
            {items.length ? "Try another filter or search." : "Install Kaara on your phone, then use Share in any app and pick Kaara. Links, photos, videos and documents land here with a preview. You can also drop files on this page."}
          </p>
          <button type="button" onClick={() => setAdding(true)} className="press mt-5 inline-flex min-h-11 items-center gap-2 border border-white/20 px-4 text-[10px] font-bold uppercase tracking-[0.14em]"><PiPlus size={14} aria-hidden="true" /> Add something</button>
        </div>
      ) : (
        <ul className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {visible.map((item) => {
            const on = selected.includes(item.id);
            const owner = personFor(item.owner);
            const shownTitle = item.title || item.preview.title || item.fileName || (item.kind === "text" ? "Note" : domainOf(item.url));
            return (
              <li key={item.id} className="min-w-0">
                <article className={`group relative flex h-full flex-col border bg-[#171232] transition-[border-color,transform] duration-200 ${on ? "border-[#7fd0c1]" : "border-white/10 hover:border-white/25"}`}>
                  <button type="button" onClick={() => (selecting ? toggle(item.id) : setViewing(item))} className="press block text-left" aria-label={selecting ? `${on ? "Deselect" : "Select"} ${shownTitle}` : `Open ${shownTitle}`}>
                    <Thumb item={item} />
                  </button>
                  {selecting && (
                    <span aria-hidden="true" className={`pointer-events-none absolute left-2 top-2 flex h-6 w-6 items-center justify-center border ${on ? "border-[#7fd0c1] bg-[#2e7d6f] text-white" : "border-white/60 bg-[#100b28]/70"}`}>{on && <PiCheck size={14} />}</span>
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-1 p-3">
                    <p className="line-clamp-2 text-sm font-medium leading-snug">{shownTitle}</p>
                    {item.kind === "link" && item.preview.description && <p className="line-clamp-2 text-xs leading-relaxed text-white/45">{item.preview.description}</p>}
                    {(item.kind === "document" || item.kind === "audio" || item.kind === "video" || item.kind === "image") && item.size ? <p className="text-xs text-white/40">{formatBytes(item.size)}</p> : null}
                    <div className="mt-auto flex items-center justify-between gap-2 pt-2">
                      <span className="flex min-w-0 items-center gap-1.5 text-[10px] uppercase tracking-[0.1em] text-white/35">
                        {item.owner !== me && <Avatar person={owner} size={16} ring={false} />}
                        <span className="truncate">{item.owner !== me ? owner.name : new Date(item.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                      </span>
                      {item.sharedWith.length > 0 && <AvatarStack people={item.sharedWith.map(personFor)} max={3} size={20} />}
                    </div>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}

      {!group && <div className="mt-10">{coEdits}</div>}

      {/* Floating add on phones, above the bottom navigation. */}
      {!selecting && (
        <button type="button" onClick={() => setAdding(true)} aria-label="Add to Shared" className="press fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#2e7d6f] text-white shadow-[0_12px_30px_-6px_rgba(46,125,111,0.7)] sm:hidden">
          <PiPlus size={24} aria-hidden="true" />
        </button>
      )}

      {selecting && (
        <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 px-3 lg:bottom-6 lg:left-auto lg:right-8 lg:w-auto">
          <div className="mx-auto flex max-w-xl items-center gap-1 border border-white/15 bg-[#1a1438]/95 p-1.5 shadow-[0_18px_50px_-12px_rgba(0,0,0,0.7)] backdrop-blur-xl">
            <span className="px-2 text-sm tabular-nums">{selected.length} selected</span>
            <span className="flex-1" />
            <button type="button" disabled={!selected.length} onClick={() => setGrouping({ itemIds: selected })} className="press inline-flex min-h-10 items-center gap-1.5 px-3 text-xs disabled:opacity-40"><PiFolderSimplePlus size={16} aria-hidden="true" /> Group</button>
            <button type="button" disabled={!selected.length} onClick={() => setSharing({ itemIds: selected })} className="press inline-flex min-h-10 items-center gap-1.5 px-3 text-xs disabled:opacity-40"><PiPaperPlaneTilt size={16} aria-hidden="true" /> Share</button>
            <button type="button" disabled={!selected.length} onClick={() => void remove(selected)} aria-label="Delete selected" className="press inline-flex min-h-10 items-center px-3 text-[#f0a08a] disabled:opacity-40"><PiTrash size={16} aria-hidden="true" /></button>
            <button type="button" onClick={stopSelecting} aria-label="Cancel selection" className="press inline-flex min-h-10 items-center px-2 text-white/60"><PiX size={16} aria-hidden="true" /></button>
          </div>
        </div>
      )}

      <AddSheet open={adding} onOpenChange={setAdding} onSave={(pending) => run(pending, groupId)} />
      {sharing && (
        <ShareSheet
          people={people}
          me={me}
          current={sharing.collectionId ? group?.sharedWith ?? [] : sharing.itemIds?.length === 1 ? items.find((item) => item.id === sharing.itemIds![0])?.sharedWith ?? [] : []}
          onClose={() => setSharing(null)}
          onShare={async (emails, note) => {
            await api({ op: "share", emails, note, ...sharing });
            toast.success(`Shared with ${emails.length === 1 ? personFor(emails[0]).name : `${emails.length} people`}`);
            setSharing(null);
            stopSelecting();
            await load();
          }}
        />
      )}
      {grouping && (
        <GroupSheet
          collections={collections.filter((item) => item.owner === me || item.sharedWith.includes(me))}
          edit={grouping.edit}
          onClose={() => setGrouping(null)}
          onSave={async (choice) => {
            if (choice.existingId) {
              for (const id of grouping.itemIds) await api({ op: "update", id, collectionId: choice.existingId });
              toast.success("Added to the group");
            } else {
              const { id } = await api<{ id: string }>({ op: "collection.save", ...choice.fields, id: grouping.edit?.id, itemIds: grouping.itemIds });
              toast.success(grouping.edit ? "Group updated" : "Group created");
              if (!grouping.edit) router.push(`/admin/shared?group=${id}`);
            }
            setGrouping(null);
            stopSelecting();
            await load();
          }}
          onDelete={grouping.edit ? async () => {
            if (!(await confirmDialog({ title: "Delete this group?", body: "The items stay in Shared; only the group is removed.", confirmLabel: "Delete group", danger: true }))) return;
            await api({ op: "collection.delete", id: grouping.edit!.id });
            setGrouping(null);
            router.push("/admin/shared");
            await load();
          } : undefined}
        />
      )}
      <Viewer
        item={viewing}
        me={me}
        personFor={personFor}
        collections={collections}
        onClose={() => setViewing(null)}
        onShare={(item) => { setViewing(null); setSharing({ itemIds: [item.id] }); }}
        onGroup={(item) => { setViewing(null); setGrouping({ itemIds: [item.id] }); }}
        onDelete={(item) => { setViewing(null); void remove([item.id]); }}
      />
    </div>
  );
}

function AddSheet({ open, onOpenChange, onSave }: { open: boolean; onOpenChange: (open: boolean) => void; onSave: (pending: Pending) => Promise<void> }) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ title?: string; image?: string; siteName?: string } | null>(null);
  const link = firstUrl(text);

  useEffect(() => {
    if (!link) { const reset = setTimeout(() => setPreview(null), 0); return () => clearTimeout(reset); }
    const timer = setTimeout(() => {
      api<{ preview: { title?: string; image?: string; siteName?: string } }>({ op: "preview", url: link }).then((data) => setPreview(data.preview)).catch(() => setPreview(null));
    }, 400);
    return () => clearTimeout(timer);
  }, [link]);

  async function save() {
    setBusy(true);
    try {
      await onSave({ text, files });
      setText("");
      setFiles([]);
      onOpenChange(false);
    } catch {
      // The toast explains.
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Add to Shared"
      description="Paste a link, write a note, or add files."
      footer={<button type="button" disabled={busy || (!text.trim() && !files.length)} onClick={save} className="press min-h-11 w-full border border-[#4f9d8f] bg-[#2e7d6f] text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8] disabled:opacity-40">{busy ? "Saving" : "Save"}</button>}
    >
      <textarea value={text} onChange={(event) => setText(event.target.value)} rows={4} placeholder="https://… or a note" aria-label="Link or note" className="w-full resize-y border border-white/15 bg-transparent px-3 py-2.5 text-base outline-none placeholder:text-white/30 focus:border-[#4f9d8f] sm:text-sm" />
      {preview && (
        <div className="mt-3 flex gap-3 border border-white/10 bg-white/[0.03] p-2">
          {preview.image && <img src={preview.image} alt="" className="h-16 w-24 shrink-0 object-cover" />}
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm">{preview.title}</p>
            <p className="mt-0.5 truncate text-xs text-white/45">{preview.siteName}</p>
          </div>
        </div>
      )}
      <label className="press mt-3 flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 border border-dashed border-white/20 text-sm text-white/65 hover:border-white/35">
        <PiUploadSimple size={20} aria-hidden="true" />
        Choose photos, videos or documents
        <input type="file" multiple className="sr-only" onChange={(event) => { setFiles((list) => [...list, ...Array.from(event.target.files ?? [])]); event.target.value = ""; }} />
      </label>
      {files.length > 0 && (
        <ul className="mt-2 grid gap-1">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="flex items-center gap-2 border border-white/10 px-2 py-1.5 text-xs">
              {kindOf(file.type, file.name) === "image" ? <PiImage size={14} aria-hidden="true" /> : <PiFileText size={14} aria-hidden="true" />}
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <span className="text-white/40">{formatBytes(file.size)}</span>
              <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles((list) => list.filter((_, position) => position !== index))} className="p-1 text-white/50"><PiX size={12} /></button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

function ShareSheet({ people, me, current, onClose, onShare }: { people: PersonOption[]; me: string; current: string[]; onClose: () => void; onShare: (emails: string[], note: string) => Promise<void> }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const already = people.filter((person) => current.includes(person.email));
  return (
    <Sheet
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Share with your people"
      description="They get a notification and can open it straight away."
      footer={
        <button type="button" disabled={busy || !chosen.length} onClick={async () => { setBusy(true); try { await onShare(chosen, note); } catch (error) { toast.error(error instanceof Error ? error.message : "Sharing failed."); } finally { setBusy(false); } }} className="press inline-flex min-h-11 w-full items-center justify-center gap-2 border border-[#4f9d8f] bg-[#2e7d6f] text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8] disabled:opacity-40">
          <PiPaperPlaneTilt size={15} aria-hidden="true" /> {busy ? "Sharing" : chosen.length ? `Share with ${chosen.length}` : "Share"}
        </button>
      }
    >
      {already.length > 0 && (
        <div className="mb-4 flex items-center gap-3 border border-white/10 bg-white/[0.03] p-3">
          <AvatarStack people={already} max={5} />
          <p className="text-xs text-white/55">Already shared with {already.map((person) => person.name).join(", ")}</p>
        </div>
      )}
      <PeoplePicker people={people} value={chosen} onChange={setChosen} exclude={[me, ...current]} />
      <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={300} placeholder="Add a note (optional)" aria-label="Note" className="mt-3 w-full resize-none border border-white/15 bg-transparent px-3 py-2.5 text-base outline-none placeholder:text-white/30 focus:border-[#4f9d8f] sm:text-sm" />
    </Sheet>
  );
}

function GroupSheet({ collections, edit, onClose, onSave, onDelete }: {
  collections: InboxCollection[];
  edit?: InboxCollection;
  onClose: () => void;
  onSave: (choice: { existingId?: string; fields?: Record<string, unknown> }) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [mode, setMode] = useState<"new" | "existing">(edit || !collections.length ? "new" : "existing");
  const [existing, setExisting] = useState(collections[0]?.id ?? "");
  const [name, setName] = useState(edit?.name ?? "");
  const [kind, setKind] = useState<"group" | "property" | "deal">(edit?.kind ?? "property");
  const [property, setProperty] = useState<{ id: string; title: string } | null>(edit?.propertyId ? { id: edit.propertyId, title: edit.propertyTitle ?? "" } : null);
  const [deal, setDeal] = useState(edit?.dealRef ?? "");
  const [busy, setBusy] = useState(false);
  const label = "mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-white/50";

  async function save() {
    setBusy(true);
    try {
      if (mode === "existing") await onSave({ existingId: existing });
      else await onSave({ fields: { name: name || property?.title || deal, kind, propertyId: kind === "property" ? property?.id : null, propertyTitle: kind === "property" ? property?.title : null, dealRef: kind === "deal" ? deal : null } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={edit ? "Edit group" : "Group items"}
      description="Tie them to a property or a deal so the whole team finds them in one place."
      footer={
        <div className="flex gap-2">
          {onDelete && <button type="button" onClick={() => void onDelete()} className="press min-h-11 border border-[#f0a08a]/40 px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f0a08a]">Delete</button>}
          <button type="button" disabled={busy || (mode === "new" && !name.trim() && !property && !deal.trim())} onClick={save} className="press min-h-11 flex-1 border border-[#4f9d8f] bg-[#2e7d6f] text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8] disabled:opacity-40">{busy ? "Saving" : edit ? "Save" : mode === "existing" ? "Add to group" : "Create group"}</button>
        </div>
      }
    >
      {!edit && collections.length > 0 && (
        <div className="mb-4 grid grid-cols-2 border border-white/15" role="group" aria-label="Group choice">
          {(["existing", "new"] as const).map((item) => (
            <button key={item} type="button" aria-pressed={mode === item} onClick={() => setMode(item)} className={`min-h-10 text-xs ${mode === item ? "bg-[#2e7d6f] text-white" : "text-white/60"}`}>{item === "existing" ? "Existing group" : "New group"}</button>
          ))}
        </div>
      )}
      {mode === "existing" ? (
        <div>
          <span className={label}>Group</span>
          <Select value={existing} onChange={setExisting} label="Group" options={collections.map((item) => ({ value: item.id, label: item.name, hint: item.propertyTitle ?? item.dealRef ?? `${item.count} items` }))} />
        </div>
      ) : (
        <div className="grid gap-4">
          <div>
            <span className={label}>Tie to</span>
            <div className="grid grid-cols-3 gap-1.5">
              {([["property", "Property", PiBuildings], ["deal", "Deal", PiHandshake], ["group", "Just a group", PiFolderSimple]] as const).map(([value, text, Icon]) => (
                <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)} className={`press flex min-h-16 flex-col items-center justify-center gap-1 border text-xs ${kind === value ? "border-[#4f9d8f] bg-[#2e7d6f]/20 text-white" : "border-white/12 text-white/55"}`}>
                  <Icon size={18} aria-hidden="true" /> {text}
                </button>
              ))}
            </div>
          </div>
          {kind === "property" && <div><span className={label}>Property</span><PropertyPicker value={property} onChange={(next) => { setProperty(next); if (next && !name) setName(next.title); }} /></div>}
          {kind === "deal" && <div><label className={label} htmlFor="deal-ref">Deal or client reference</label><input id="deal-ref" value={deal} onChange={(event) => setDeal(event.target.value)} placeholder="e.g. Mwangi family, Runda" className="min-h-11 w-full border border-white/15 bg-transparent px-3 text-base outline-none focus:border-[#4f9d8f] sm:text-sm" /></div>}
          <div><label className={label} htmlFor="group-name">Name</label><input id="group-name" value={name} onChange={(event) => setName(event.target.value)} placeholder={kind === "property" ? "Defaults to the property" : "Name this group"} className="min-h-11 w-full border border-white/15 bg-transparent px-3 text-base outline-none focus:border-[#4f9d8f] sm:text-sm" /></div>
        </div>
      )}
    </Sheet>
  );
}

function Viewer({ item, me, personFor, collections, onClose, onShare, onGroup, onDelete }: {
  item: InboxItem | null;
  me: string;
  personFor: (email: string) => AvatarPerson;
  collections: InboxCollection[];
  onClose: () => void;
  onShare: (item: InboxItem) => void;
  onGroup: (item: InboxItem) => void;
  onDelete: (item: InboxItem) => void;
}) {
  if (!item) return null;
  const title = item.title || item.preview.title || item.fileName || "Shared item";
  const isPdf = item.mime === "application/pdf" || /\.pdf$/i.test(item.fileName ?? "");
  const group = collections.find((one) => one.id === item.collectionId);
  return (
    <Sheet
      open
      wide
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={title}
      description={[item.owner !== me ? `From ${personFor(item.owner).name}` : null, group ? `In ${group.name}` : null, formatBytes(item.size) || null].filter(Boolean).join(" · ") || undefined}
      footer={
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onShare(item)} className="press inline-flex min-h-11 flex-1 items-center justify-center gap-2 border border-[#4f9d8f] bg-[#2e7d6f] px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8]"><PiPaperPlaneTilt size={15} aria-hidden="true" /> Share</button>
          <button type="button" onClick={() => onGroup(item)} className="press inline-flex min-h-11 items-center gap-2 border border-white/20 px-4 text-[10px] font-bold uppercase tracking-[0.14em]"><PiFolderSimplePlus size={15} aria-hidden="true" /> Group</button>
          {(item.url || item.fileUrl) && <a href={item.url ?? item.fileUrl!} target="_blank" rel="noopener noreferrer" className="press inline-flex min-h-11 items-center gap-2 border border-white/20 px-4 text-[10px] font-bold uppercase tracking-[0.14em]"><PiArrowSquareOut size={15} aria-hidden="true" /> Open</a>}
          {item.owner === me && <button type="button" onClick={() => onDelete(item)} aria-label="Delete" className="press inline-flex min-h-11 items-center border border-[#f0a08a]/40 px-3 text-[#f0a08a]"><PiTrash size={15} aria-hidden="true" /></button>}
        </div>
      }
    >
      {item.kind === "image" && <img src={item.fileUrl ?? ""} alt={title} className="mx-auto max-h-[60dvh] w-auto max-w-full object-contain" />}
      {item.kind === "video" && <video src={item.fileUrl ?? ""} poster={item.thumbUrl ?? undefined} controls playsInline className="max-h-[60dvh] w-full bg-black" />}
      {item.kind === "audio" && <audio src={item.fileUrl ?? ""} controls className="w-full" />}
      {item.kind === "document" && (isPdf ? (
        <div>
          {item.thumbUrl && <img src={item.thumbUrl} alt="First page" className="mx-auto max-h-[50dvh] w-auto bg-white shadow-xl sm:hidden" />}
          <iframe src={`${item.fileUrl}#view=FitH`} title={title} className="hidden h-[60dvh] w-full bg-white sm:block" />
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 py-6">
          {item.preview.excerpt ? <div className="max-h-[45dvh] w-full max-w-md overflow-y-auto bg-[#f6f3ec] p-5 text-sm leading-relaxed text-[#3a3550]">{item.preview.excerpt}…</div> : <DocIcon item={item} size={56} />}
          <p className="text-sm text-white/60">{item.fileName}</p>
        </div>
      ))}
      {item.kind === "link" && (
        <a href={item.url ?? "#"} target="_blank" rel="noopener noreferrer" className="block border border-white/10 bg-white/[0.03] transition-colors hover:border-white/25">
          {item.preview.image && <img src={item.preview.image} alt="" className="aspect-[1.91/1] w-full object-cover" />}
          <div className="p-4">
            <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.1em] text-white/45">
              {item.preview.icon && <img src={item.preview.icon} alt="" className="h-3.5 w-3.5" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
              {item.preview.siteName || domainOf(item.url)}
            </p>
            <p className="mt-1.5 font-medium leading-snug">{item.preview.title || item.url}</p>
            {item.preview.description && <p className="mt-1.5 text-sm leading-relaxed text-white/55">{item.preview.description}</p>}
          </div>
        </a>
      )}
      {item.text && item.kind !== "text" && <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-white/70">{item.text}</p>}
      {item.kind === "text" && <p className="whitespace-pre-wrap text-base leading-relaxed">{item.text}</p>}
      {item.sharedWith.length > 0 && (
        <div className="mt-5 flex items-center gap-3 border-t border-white/10 pt-4">
          <AvatarStack people={item.sharedWith.map(personFor)} max={6} size={28} />
          <p className="text-xs text-white/50">Shared with {item.sharedWith.map((email) => personFor(email).name).join(", ")}</p>
        </div>
      )}
    </Sheet>
  );
}
