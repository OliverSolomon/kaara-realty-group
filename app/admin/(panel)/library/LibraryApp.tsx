"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PiArrowLeft,
  PiArrowSquareOut,
  PiArrowsClockwise,
  PiCheck,
  PiCopy,
  PiDownloadSimple,
  PiFilePdf,
  PiFileText,
  PiFolderSimple,
  PiHouseLine,
  PiMagnifyingGlass,
  PiPaintBrush,
  PiPlus,
  PiTrash,
  PiUploadSimple,
  PiX,
} from "react-icons/pi";
import { confirmDialog } from "@/components/admin/Dialogs";
import { uploadAsset } from "@/lib/cms/upload";
import { pagesFromImages, type DesignImage, type DesignLayout } from "@/lib/design/fromAssets";
import Select from "@/components/admin/Select";

export interface LibraryAsset {
  id: string;
  kind: string;
  url: string;
  name: string | null;
  mimeType: string | null;
  size: number | null;
  width?: number | null;
  height?: number | null;
  createdAt: string;
  uses: number;
}

export interface PropertyFolder {
  id: string;
  title: string | null;
  listingType: string | null;
  bedrooms: number | null;
  location: string | null;
  district: string | null;
  assetIds: string[];
  draft?: boolean;
}

/** A district to place a new listing in (its county is filled in from it). */
export interface AreaOption {
  id: string;
  name: string;
  county?: string | null;
}

export interface DesignOption {
  id: string;
  name: string;
  width: number;
  height: number;
}

const FILE_FILTERS = [
  { key: "all", label: "All" },
  { key: "image", label: "Images" },
  { key: "loose", label: "Not on a listing" },
  { key: "pdf", label: "PDFs" },
  { key: "unused", label: "Unused" },
] as const;
const TYPE_FILTERS = [
  { key: "all", label: "All" },
  { key: "buy", label: "Buy" },
  { key: "sell", label: "Sell" },
  { key: "stay", label: "Stay" },
  { key: "draft", label: "Drafts" },
] as const;
const SIZES = [
  { label: "Instagram post", width: 1080, height: 1080 },
  { label: "Instagram portrait", width: 1080, height: 1350 },
  { label: "Story or WhatsApp status", width: 1080, height: 1920 },
  { label: "Facebook post", width: 1200, height: 630 },
  { label: "LinkedIn post", width: 1200, height: 627 },
  { label: "Property flyer (A4)", width: 2480, height: 3508 },
];
const MAX_SELECTED = 60;
const MAX_UPLOAD = 40;
const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,application/pdf,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** One "New media" notification for a whole upload session (the server checks the files and each person's settings). */
async function announceUploads(ids: string[]) {
  if (!ids.length) return;
  await fetch("/api/admin/library", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "added", ids: ids.slice(0, 100) }) }).catch(() => undefined);
}
const CHIP = "min-h-11 shrink-0 border px-3 text-xs";
const PRIMARY = "press inline-flex min-h-11 items-center justify-center gap-2 border border-[#4f9d8f] bg-[#2e7d6f] px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8] disabled:opacity-50";
const SECONDARY = "press inline-flex min-h-11 items-center justify-center gap-2 border border-white/20 px-4 text-xs text-white/85 hover:border-white/40 disabled:opacity-40";
const FIELD = "mt-1.5 min-h-11 w-full min-w-0 border border-white/15 bg-transparent px-3 text-base outline-none placeholder:text-white/30 focus:border-[#4f9d8f] sm:text-sm";
const LISTING_LABEL: Record<string, string> = { buy: "Buy", sell: "Sell", stay: "Stay" };

const sizeLabel = (bytes: number | null) => (!bytes ? "" : bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const isPhoto = (asset: LibraryAsset) => asset.kind === "sanity.imageAsset";
const thumb = (asset: LibraryAsset, w = 360, h = 270) => `${asset.url}?w=${w}&h=${h}&fit=crop&auto=format`;
const folderTitle = (folder: PropertyFolder) => folder.title?.trim() || "Untitled property";
const folderDetail = (folder: PropertyFolder) =>
  [folder.draft ? "Draft" : null, folder.bedrooms ? `${folder.bedrooms} bed` : null, folder.location || folder.district, LISTING_LABEL[folder.listingType ?? ""]].filter(Boolean).join(" · ");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Deletes files; anything still used on the site is skipped and reported. */
async function deleteFiles(ids: string[]) {
  const response = await fetch("/api/admin/library", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "delete", ids }) });
  const body = (await response.json().catch(() => ({}))) as { deleted?: string[]; skipped?: { id: string; reason: string }[]; error?: string };
  if (!response.ok && !body.deleted) throw new Error(body.error || "The files could not be deleted.");
  return { deleted: body.deleted ?? [], skipped: body.skipped ?? [] };
}

export type Assigned = { listingId: string; title: string; kind: string | null; draft: boolean; assetIds: string[]; isNew: boolean };

/**
 * The Library. Three things people do here, each in one place:
 * - Upload: a window to add files, watch them upload, drop the wrong ones, then assign the photos to a property.
 * - Select: tick any photos or files in the grid, then assign them to a property, use them in a design, or delete them.
 * - Browse: by property (drafts included), or every file, with "Not on a listing" for photos still to be placed.
 */
export default function LibraryApp({ initial, properties, designs, areas = [], canDesign, canListing = false }: { initial: LibraryAsset[]; properties: PropertyFolder[]; designs: DesignOption[]; areas?: AreaOption[]; canDesign: boolean; canListing?: boolean }) {
  const [assets, setAssets] = useState(initial);
  const [folderList, setFolderList] = useState(properties);
  const [view, setView] = useState<"properties" | "files">("properties");
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  const [fileFilter, setFileFilter] = useState<(typeof FILE_FILTERS)[number]["key"]>("all");
  const [typeFilter, setTypeFilter] = useState<(typeof TYPE_FILTERS)[number]["key"]>("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [showDesign, setShowDesign] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [assigning, setAssigning] = useState<string[] | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const byId = useMemo(() => new Map(assets.map((asset) => [asset.id, asset])), [assets]);
  const onListing = useMemo(() => new Set(folderList.flatMap((folder) => folder.assetIds)), [folderList]);
  const term = search.trim().toLowerCase();
  const folders = useMemo(
    () =>
      folderList
        .map((folder) => ({ ...folder, photos: folder.assetIds.map((id) => byId.get(id)).filter((asset): asset is LibraryAsset => Boolean(asset)) }))
        .filter((folder) => folder.photos.length > 0)
        .filter((folder) => typeFilter === "all" || (typeFilter === "draft" ? folder.draft : folder.listingType === typeFilter))
        .filter((folder) => !term || `${folderTitle(folder)} ${folderDetail(folder)}`.toLowerCase().includes(term)),
    [folderList, byId, typeFilter, term]
  );
  const activeFolder = openFolder ? folders.find((folder) => folder.id === openFolder) ?? null : null;
  const files = useMemo(
    () =>
      assets.filter((asset) => {
        if (term && !(asset.name ?? "").toLowerCase().includes(term)) return false;
        if (fileFilter === "image") return isPhoto(asset);
        if (fileFilter === "loose") return isPhoto(asset) && !onListing.has(asset.id);
        if (fileFilter === "pdf") return asset.mimeType === "application/pdf";
        if (fileFilter === "unused") return asset.uses === 0;
        return true;
      }),
    [assets, fileFilter, term, onListing]
  );
  const shown = view === "files" ? files : activeFolder?.photos ?? [];
  const allSelected = shown.length > 0 && shown.every((asset) => selected.includes(asset.id));
  const selectedAssets = selected.map((id) => byId.get(id)).filter((asset): asset is LibraryAsset => Boolean(asset));
  const selectedPhotos = selectedAssets.filter(isPhoto);

  function flash(text: string) {
    setStatus(text);
    window.setTimeout(() => setStatus((current) => (current === text ? "" : current)), 4000);
  }

  function toggle(id: string) {
    setError("");
    setSelected((items) => {
      if (items.includes(id)) return items.filter((item) => item !== id);
      if (items.length >= MAX_SELECTED) {
        setError(`Select up to ${MAX_SELECTED} files at a time.`);
        return items;
      }
      return [...items, id];
    });
  }

  function toggleAll() {
    const ids = shown.map((asset) => asset.id);
    if (allSelected) return setSelected((items) => items.filter((id) => !ids.includes(id)));
    const next = [...new Set([...selected, ...ids])];
    if (next.length > MAX_SELECTED) setError(`Only the first ${MAX_SELECTED} files were selected.`);
    setSelected(next.slice(0, MAX_SELECTED));
  }

  // Files uploaded while the upload window is open; the team hears about them once, when it closes.
  const sessionUploads = useRef<string[]>([]);
  const addUploaded = useCallback((asset: LibraryAsset) => {
    sessionUploads.current.push(asset.id);
    setAssets((items) => [asset, ...items.filter((item) => item.id !== asset.id)]);
  }, []);
  useEffect(() => {
    if (showUpload) return;
    const ids = sessionUploads.current;
    sessionUploads.current = [];
    if (ids.length) void announceUploads(ids);
  }, [showUpload]);
  // Leaving the page with the window still open announces what was uploaded too.
  useEffect(() => () => void announceUploads(sessionUploads.current), []);
  const dropDeleted = useCallback((ids: string[]) => {
    const gone = new Set(ids);
    sessionUploads.current = sessionUploads.current.filter((id) => !gone.has(id));
    setAssets((items) => items.filter((item) => !gone.has(item.id)));
    setSelected((items) => items.filter((id) => !gone.has(id)));
  }, []);

  /** After photos are assigned: the property shows them, their use counts go up, and the selection clears. */
  const assigned = useCallback((result: Assigned) => {
    setFolderList((list) => {
      const existing = list.find((folder) => folder.id === result.listingId);
      if (existing) return list.map((folder) => (folder.id === result.listingId ? { ...folder, draft: result.draft && folder.draft, assetIds: [...new Set([...folder.assetIds, ...result.assetIds])] } : folder));
      return [{ id: result.listingId, title: result.title, listingType: result.kind, bedrooms: null, location: null, district: null, assetIds: result.assetIds, draft: result.draft }, ...list];
    });
    const ids = new Set(result.assetIds);
    setAssets((items) => items.map((item) => (ids.has(item.id) ? { ...item, uses: item.uses + 1 } : item)));
    setSelected([]);
  }, []);

  async function removeSelected() {
    const ids = selected;
    if (!ids.length) return;
    const used = selectedAssets.filter((asset) => asset.uses > 0).length;
    if (!(await confirmDialog({ title: `Delete ${plural(ids.length, "file")}?`, body: `${used ? `${plural(used, "file")} ${used === 1 ? "is" : "are"} used on the website and will be kept. ` : ""}The others are deleted for good.`, confirmLabel: "Delete", danger: true }))) return;
    setError("");
    try {
      const { deleted, skipped } = await deleteFiles(ids);
      dropDeleted(deleted);
      flash(`${plural(deleted.length, "file")} deleted.${skipped.length ? ` ${plural(skipped.length, "file")} kept: ${skipped[0].reason}.` : ""}`);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  async function removeOne(asset: LibraryAsset) {
    if (!(await confirmDialog({ title: "Delete this file?", body: `${asset.name ?? "This file"} will be deleted for good.`, confirmLabel: "Delete", danger: true }))) return;
    setError("");
    try {
      const { deleted, skipped } = await deleteFiles([asset.id]);
      dropDeleted(deleted);
      if (skipped.length) setError(`Not deleted: ${skipped[0].reason}.`);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  const selectedImages: DesignImage[] = selectedPhotos.filter((asset) => asset.width && asset.height).map((asset) => ({ url: asset.url, width: asset.width!, height: asset.height!, name: asset.name }));

  return (
    <div className={selected.length ? "pb-28" : ""}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl">Library</h1>
          <p className="mt-1 text-sm text-white/55">Photos by property, plus every file used across the site. Tick photos to put them on a listing.</p>
        </div>
        <button type="button" onClick={() => setShowUpload(true)} className={PRIMARY}>
          <PiUploadSimple size={15} aria-hidden="true" />
          Upload
        </button>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="flex border border-white/15" role="group" aria-label="Library view">
          {(["properties", "files"] as const).map((item) => (
            <button key={item} type="button" aria-pressed={view === item} onClick={() => { setView(item); setOpenFolder(null); }} className={`min-h-11 px-4 text-[10px] font-bold uppercase tracking-[0.14em] ${view === item ? "bg-[#2e7d6f]/30 text-white" : "text-white/55"}`}>
              {item === "properties" ? "By property" : "All files"}
            </button>
          ))}
        </div>
        <div className="flex min-w-48 flex-1 items-center gap-2 border border-white/15 px-3 focus-within:border-[#4f9d8f]">
          <PiMagnifyingGlass size={15} className="text-white/40" aria-hidden="true" />
          <input aria-label="Search library" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={view === "properties" ? "Search properties" : "Search files"} className="focus-inside min-h-11 w-full min-w-0 bg-transparent text-sm outline-none" />
        </div>
        <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto" role="group" aria-label="Filter">
          {view === "properties"
            ? TYPE_FILTERS.map((item) => <button key={item.key} type="button" aria-pressed={typeFilter === item.key} onClick={() => setTypeFilter(item.key)} className={`${CHIP} ${typeFilter === item.key ? "border-[#4f9d8f] bg-[#2e7d6f]/25" : "border-white/15 text-white/55"}`}>{item.label}</button>)
            : FILE_FILTERS.map((item) => <button key={item.key} type="button" aria-pressed={fileFilter === item.key} onClick={() => setFileFilter(item.key)} className={`${CHIP} ${fileFilter === item.key ? "border-[#4f9d8f] bg-[#2e7d6f]/25" : "border-white/15 text-white/55"}`}>{item.label}</button>)}
        </div>
      </div>

      {status && <p role="status" className="mt-3 text-sm text-[#7fd0c1]">{status}</p>}
      {error && <p role="alert" className="mt-3 border border-[#f0a08a]/40 bg-[#f0a08a]/10 p-3 text-sm text-[#f0a08a]">{error}</p>}

      {view === "properties" && !activeFolder ? (
        folders.length === 0 ? (
          <div className="mt-4 border border-white/10 bg-[#171232] px-6 py-12 text-center text-sm text-white/55">
            <p>No properties with photos here.</p>
            <button type="button" onClick={() => setShowUpload(true)} className="mt-3 text-[#7fd0c1] underline underline-offset-4">Upload photos</button>
          </div>
        ) : (
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {folders.map((folder) => {
              const picked = folder.photos.filter((asset) => selected.includes(asset.id)).length;
              return (
                <li key={folder.id} className="min-w-0">
                  <button type="button" onClick={() => setOpenFolder(folder.id)} className="press block w-full border border-white/10 bg-[#171232] text-left hover:border-[#4f9d8f]">
                    <span className="relative block aspect-[4/3] overflow-hidden bg-white/5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={thumb(folder.photos[0], 420, 315)} alt="" loading="lazy" className="h-full w-full object-cover" />
                      <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 bg-[#100b28]/85 px-1.5 py-0.5 text-[11px] tabular-nums">
                        <PiFolderSimple size={12} aria-hidden="true" />
                        {folder.photos.length}
                      </span>
                      {folder.draft && <span className="absolute right-1.5 top-1.5 bg-[#d8c07a] px-1.5 py-0.5 text-[11px] text-[#100b28]">Draft</span>}
                      {picked > 0 && <span className="absolute left-1.5 top-1.5 bg-[#2e7d6f] px-1.5 py-0.5 text-[11px] tabular-nums text-[#f4faf8]">{picked} selected</span>}
                    </span>
                    <span className="block p-2">
                      <span className="block truncate text-sm">{folderTitle(folder)}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-white/55">{folderDetail(folder) || "Property"}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            {activeFolder ? (
              <div className="flex min-w-0 items-center gap-2">
                <button type="button" aria-label="Back to properties" onClick={() => setOpenFolder(null)} className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/15"><PiArrowLeft size={15} /></button>
                <div className="min-w-0">
                  <h2 className="truncate font-serif text-xl">{folderTitle(activeFolder)}</h2>
                  <p className="truncate text-xs text-white/55">{folderDetail(activeFolder)}</p>
                </div>
                {canListing && <Link href={`/admin/content/property/${encodeURIComponent(activeFolder.id)}`} className={`${SECONDARY} ml-1 shrink-0`}><PiArrowSquareOut size={14} aria-hidden="true" /> Open listing</Link>}
              </div>
            ) : (
              <p className="text-xs text-white/55">{plural(shown.length, "file")} · tick files to act on them</p>
            )}
            {shown.length > 0 && <button type="button" onClick={toggleAll} className="min-h-11 border border-white/20 px-3 text-xs">{allSelected ? "Clear these" : "Select all"}</button>}
          </div>
          {shown.length === 0 ? (
            <p className="mt-3 border border-white/10 bg-[#171232] px-6 py-12 text-center text-sm text-white/55">No files here.</p>
          ) : (
            <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
              {shown.map((asset) => {
                const on = selected.includes(asset.id);
                const preview = isPhoto(asset) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumb(asset)} alt={asset.name ?? ""} loading="lazy" className="h-full w-full object-cover" />
                ) : asset.mimeType === "application/pdf" ? <PiFilePdf size={34} className="text-[#f0a08a]" aria-hidden="true" /> : <PiFileText size={34} className="text-white/40" aria-hidden="true" />;
                return (
                  <li key={asset.id} className={`relative min-w-0 border bg-[#171232] ${on ? "border-[#4f9d8f] ring-2 ring-[#4f9d8f]/40" : "border-white/10"}`}>
                    <button type="button" role="checkbox" aria-checked={on} aria-label={`Select ${asset.name ?? "file"}`} onClick={() => toggle(asset.id)} className="absolute left-0 top-0 z-10 flex h-11 w-11 items-center justify-center">
                      <span className={`flex h-6 w-6 items-center justify-center border ${on ? "border-[#7fd0c1] bg-[#2e7d6f] text-[#f4faf8]" : "border-white/70 bg-[#100b28]/70"}`}>{on && <PiCheck size={14} />}</span>
                    </button>
                    <button type="button" aria-label={`${on ? "Unselect" : "Select"} ${asset.name ?? "file"}`} onClick={() => toggle(asset.id)} className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-white/5">{preview}</button>
                    {isPhoto(asset) && !onListing.has(asset.id) && <span className="pointer-events-none absolute right-1.5 top-1.5 bg-[#100b28]/85 px-1.5 py-0.5 text-[10px] text-white/80">Not on a listing</span>}
                    <div className="p-2">
                      <p className="truncate text-xs" title={asset.name ?? ""}>{asset.name ?? "Untitled"}</p>
                      <p className="mt-0.5 text-[11px] text-white/55">{sizeLabel(asset.size)}{asset.uses ? ` · used ${asset.uses}×` : " · unused"}</p>
                      <div className="mt-1 flex">
                        <a aria-label={`Open ${asset.name ?? "file"}`} href={asset.url} target="_blank" rel="noopener noreferrer" className="flex h-9 w-9 items-center justify-center text-white/60 hover:text-white"><PiArrowSquareOut size={15} /></a>
                        <button type="button" aria-label={`Copy link to ${asset.name ?? "file"}`} onClick={() => { void navigator.clipboard.writeText(asset.url); flash("Link copied."); }} className="flex h-9 w-9 items-center justify-center text-white/60 hover:text-white"><PiCopy size={15} /></button>
                        <a aria-label={`Download ${asset.name ?? "file"}`} href={`${asset.url}?dl=`} className="flex h-9 w-9 items-center justify-center text-white/60 hover:text-white"><PiDownloadSimple size={15} /></a>
                        {asset.uses === 0 && <button type="button" aria-label={`Delete ${asset.name ?? "file"}`} onClick={() => void removeOne(asset)} className="ml-auto flex h-9 w-9 items-center justify-center text-[#f0a08a]"><PiTrash size={15} /></button>}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {selected.length > 0 && (
        <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] left-0 right-0 z-40 border-t border-[#4f9d8f]/50 bg-[#171232] px-4 py-3 lg:bottom-0 lg:left-60">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <button type="button" aria-label="Clear selection" onClick={() => setSelected([])} className="flex h-11 w-11 shrink-0 items-center justify-center border border-white/15"><PiX size={15} /></button>
              <span className="truncate text-sm">{plural(selected.length, "file")} selected{selectedPhotos.length !== selected.length ? ` (${plural(selectedPhotos.length, "photo")})` : ""}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void removeSelected()} className={`${SECONDARY} text-[#f0a08a]`}>
                <PiTrash size={15} aria-hidden="true" /> Delete
              </button>
              {canDesign && selectedImages.length > 0 && (
                <button type="button" onClick={() => setShowDesign(true)} className={SECONDARY}>
                  <PiPaintBrush size={15} aria-hidden="true" /> Use in design
                </button>
              )}
              {canListing && selectedPhotos.length > 0 && (
                <button type="button" onClick={() => setAssigning(selectedPhotos.map((asset) => asset.id))} className={PRIMARY}>
                  <PiHouseLine size={15} aria-hidden="true" /> Assign to a property
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showUpload && (
        <UploadDialog
          canListing={canListing}
          listings={folderList}
          areas={areas}
          onUploaded={addUploaded}
          onDeleted={dropDeleted}
          onAssigned={(result) => { assigned(result); setView("properties"); setOpenFolder(result.listingId); }}
          onClose={(count) => { setShowUpload(false); if (count) { setView("files"); setFileFilter("all"); setOpenFolder(null); flash(`${plural(count, "file")} added to the Library.`); } }}
        />
      )}
      {assigning && (
        <Modal label="Assign photos to a property" onClose={() => setAssigning(null)}>
          <AssignForm
            photos={assigning.map((id) => byId.get(id)).filter((asset): asset is LibraryAsset => Boolean(asset))}
            listings={folderList}
            areas={areas}
            onRemove={(id) => { setAssigning((ids) => (ids ?? []).filter((item) => item !== id)); setSelected((ids) => ids.filter((item) => item !== id)); }}
            onAssigned={assigned}
            onDone={(listingId) => { setAssigning(null); if (listingId) { setView("properties"); setOpenFolder(listingId); } }}
          />
        </Modal>
      )}
      {canDesign && showDesign && <UseInDesign images={selectedImages} designs={designs} onClose={() => setShowDesign(false)} />}
    </div>
  );
}

/** A dialog shell: full height on phones, centred on wide screens, closes on Escape. */
function Modal({ label, onClose, wide = false, children }: { label: string; onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={label}>
      <div className={`flex max-h-dvh w-full flex-col overflow-hidden border border-white/10 bg-[#171232] sm:max-h-[92dvh] ${wide ? "max-w-3xl" : "max-w-xl"}`}>{children}</div>
    </div>
  );
}

type Item = { key: string; file: File; preview: string | null; state: "queued" | "uploading" | "done" | "failed" | "removed"; progress: number; asset?: LibraryAsset; error?: string; picked: boolean };

/**
 * Upload, review, assign. Files start uploading as soon as they are added, and each shows its progress. A wrong file
 * is removed with its × (deleted from the Library if it had already uploaded). Ticked photos then go to a property in
 * the same window; closing instead keeps everything uploaded in the Library.
 */
function UploadDialog({ canListing, listings, areas, onUploaded, onDeleted, onAssigned, onClose }: {
  canListing: boolean;
  listings: PropertyFolder[];
  areas: AreaOption[];
  onUploaded: (asset: LibraryAsset) => void;
  onDeleted: (ids: string[]) => void;
  onAssigned: (result: Assigned) => void;
  onClose: (uploadedCount: number) => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [step, setStep] = useState<"files" | "assign">("files");
  const [dragging, setDragging] = useState(false);
  const itemsRef = useRef(items);
  const input = useRef<HTMLInputElement>(null);
  const running = useRef(0);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const patch = useCallback((key: string, change: Partial<Item>) => setItems((list) => list.map((item) => (item.key === key ? { ...item, ...change } : item))), []);

  // Two uploads at a time, in the order the files were added.
  useEffect(() => {
    const next = items.filter((item) => item.state === "queued").slice(0, Math.max(0, 2 - running.current));
    if (!next.length) return;
    const timer = setTimeout(() => {
      for (const item of next) {
        running.current += 1;
        patch(item.key, { state: "uploading", progress: 0 });
        const kind = item.file.type.startsWith("image/") ? "image" : "file";
        void (async () => {
          try {
            const uploaded = await uploadAsset(item.file, kind, (progress) => patch(item.key, { progress }));
            const size = kind === "image" ? await imageSize(item.file) : null;
            const asset: LibraryAsset = { id: uploaded.assetId, kind: kind === "image" ? "sanity.imageAsset" : "sanity.fileAsset", url: uploaded.url, name: uploaded.name ?? item.file.name, mimeType: item.file.type, size: item.file.size, width: size?.width, height: size?.height, createdAt: new Date().toISOString(), uses: 0 };
            // Removed while it was uploading: take it straight back out.
            if (itemsRef.current.find((current) => current.key === item.key)?.state === "removed") {
              await deleteFiles([asset.id]).catch(() => undefined);
            } else {
              onUploaded(asset);
              patch(item.key, { state: "done", progress: 100, asset });
            }
          } catch (failure) {
            patch(item.key, { state: "failed", error: failure instanceof Error ? failure.message : "Upload failed" });
          } finally {
            running.current -= 1;
            setItems((list) => [...list]);
          }
        })();
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [items, onUploaded, patch]);

  useEffect(() => () => itemsRef.current.forEach((item) => item.preview && URL.revokeObjectURL(item.preview)), []);

  function add(files: FileList | File[] | null) {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    setItems((current) => {
      const room = MAX_UPLOAD - current.filter((item) => item.state !== "removed").length;
      return [
        ...current,
        ...list.slice(0, Math.max(0, room)).map((file) => ({ key: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 8)}`, file, preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : null, state: "queued" as const, progress: 0, picked: file.type.startsWith("image/") })),
      ];
    });
  }

  async function remove(item: Item) {
    if (item.state === "done" && item.asset) {
      try {
        const { deleted, skipped } = await deleteFiles([item.asset.id]);
        if (skipped.length) return patch(item.key, { error: `Kept: ${skipped[0].reason}` });
        onDeleted(deleted);
      } catch (failure) {
        return patch(item.key, { error: (failure as Error).message });
      }
    }
    patch(item.key, { state: "removed", picked: false });
  }

  const live = items.filter((item) => item.state !== "removed");
  const busy = live.some((item) => item.state === "queued" || item.state === "uploading");
  const done = live.filter((item) => item.state === "done");
  const donePhotos = done.filter((item) => item.asset && isPhoto(item.asset));
  const picked = donePhotos.filter((item) => item.picked).map((item) => item.asset!);

  async function close() {
    if (busy && !(await confirmDialog({ title: "Stop uploading?", body: "Files still uploading are cancelled. Files already uploaded stay in the Library.", confirmLabel: "Stop", cancelLabel: "Keep uploading" }))) return;
    items.forEach((item) => (item.state === "queued" || item.state === "uploading") && patch(item.key, { state: "removed" }));
    onClose(done.length);
  }

  if (step === "assign") {
    return (
      <Modal label="Assign photos to a property" onClose={() => setStep("files")}>
        <AssignForm
          photos={picked}
          listings={listings}
          areas={areas}
          onBack={() => setStep("files")}
          onRemove={(id) => setItems((list) => list.map((item) => (item.asset?.id === id ? { ...item, picked: false } : item)))}
          onAssigned={onAssigned}
          onDone={() => onClose(0)}
        />
      </Modal>
    );
  }

  return (
    <Modal label="Upload to the Library" onClose={() => void close()} wide>
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
        <div>
          <h2 className="font-serif text-2xl">Upload</h2>
          <p className="text-xs text-white/55">Photos, PDFs and Word files, up to {MAX_UPLOAD} at a time.</p>
        </div>
        <button type="button" aria-label="Close" onClick={() => void close()} className="flex h-11 w-11 items-center justify-center text-white/70"><PiX size={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <div
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => { event.preventDefault(); setDragging(false); add(event.dataTransfer.files); }}
          className={`flex flex-col items-center justify-center gap-2 border-2 border-dashed px-4 text-center ${live.length ? "py-5" : "py-14"} ${dragging ? "border-[#4f9d8f] bg-[#2e7d6f]/15" : "border-white/20"}`}
        >
          <PiUploadSimple size={26} className="text-[#7fd0c1]" aria-hidden="true" />
          <p className="text-sm">Drag files here, or</p>
          <button type="button" onClick={() => input.current?.click()} className={SECONDARY}>{live.length ? "Add more files" : "Choose files"}</button>
          <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} onChange={(event) => { add(event.target.files); event.target.value = ""; }} />
        </div>

        {live.length > 0 && (
          <>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-white/55">
              <span>{done.length} of {live.length} uploaded{busy ? "…" : ""}{canListing && donePhotos.length ? ` · ${plural(picked.length, "photo")} ticked to assign` : ""}</span>
              {canListing && donePhotos.length > 0 && (
                <button type="button" className="underline underline-offset-4" onClick={() => { const all = picked.length === donePhotos.length; setItems((list) => list.map((item) => (item.state === "done" && item.asset && isPhoto(item.asset) ? { ...item, picked: !all } : item))); }}>
                  {picked.length === donePhotos.length ? "Untick all" : "Tick all"}
                </button>
              )}
            </div>
            <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {live.map((item) => {
                const photo = item.asset ? isPhoto(item.asset) : item.file.type.startsWith("image/");
                const canPick = canListing && item.state === "done" && photo;
                return (
                  <li key={item.key} className={`relative border bg-[#100b28] ${item.picked && canPick ? "border-[#4f9d8f] ring-2 ring-[#4f9d8f]/40" : "border-white/10"}`}>
                    <button type="button" disabled={!canPick} onClick={() => patch(item.key, { picked: !item.picked })} aria-pressed={canPick ? item.picked : undefined} aria-label={canPick ? `${item.picked ? "Untick" : "Tick"} ${item.file.name}` : item.file.name} className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-white/5">
                      {item.preview ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.preview} alt="" className={`h-full w-full object-cover ${item.state === "done" ? "" : "opacity-60"}`} />
                      ) : item.file.type === "application/pdf" ? <PiFilePdf size={30} className="text-[#f0a08a]" aria-hidden="true" /> : <PiFileText size={30} className="text-white/40" aria-hidden="true" />}
                      {canPick && <span className={`absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center border ${item.picked ? "border-[#7fd0c1] bg-[#2e7d6f] text-[#f4faf8]" : "border-white/70 bg-[#100b28]/70"}`}>{item.picked && <PiCheck size={14} />}</span>}
                      {(item.state === "uploading" || item.state === "queued") && (
                        <span className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden bg-white/20"><span className="block h-full bg-[#7fd0c1] transition-[width]" style={{ width: `${item.state === "queued" ? 0 : item.progress}%` }} /></span>
                      )}
                    </button>
                    <button type="button" aria-label={`Remove ${item.file.name}`} onClick={() => void remove(item)} className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-[#100b28]/85 text-[#f4faf8] hover:bg-[#f0a08a] hover:text-[#100b28]"><PiX size={14} /></button>
                    <div className="p-1.5">
                      <p className="truncate text-[11px]" title={item.file.name}>{item.file.name}</p>
                      <p className={`truncate text-[11px] ${item.state === "failed" || item.error ? "text-[#f0a08a]" : "text-white/55"}`}>
                        {item.error ?? (item.state === "queued" ? "Waiting…" : item.state === "uploading" ? `${item.progress}%` : item.state === "done" ? "Uploaded" : "Failed")}
                      </p>
                      {item.state === "failed" && (
                        <button type="button" onClick={() => patch(item.key, { state: "queued", error: undefined, progress: 0 })} className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#7fd0c1] underline underline-offset-2"><PiArrowsClockwise size={11} aria-hidden="true" /> Try again</button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <p className="text-xs text-white/55">{done.length ? "Uploaded files are already in the Library." : "Nothing uploaded yet."}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void close()} className={SECONDARY}>{done.length ? "Keep in Library" : "Cancel"}</button>
          {canListing && (
            <button type="button" disabled={busy || !picked.length} onClick={() => setStep("assign")} className={PRIMARY}>
              <PiHouseLine size={15} aria-hidden="true" /> {busy ? "Uploading…" : `Assign ${picked.length ? plural(picked.length, "photo") : "photos"} to a property`}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

function imageSize(file: File) {
  return new Promise<{ width: number; height: number } | null>((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { resolve({ width: image.naturalWidth, height: image.naturalHeight }); URL.revokeObjectURL(url); };
    image.onerror = () => { resolve(null); URL.revokeObjectURL(url); };
    image.src = url;
  });
}

function UseInDesign({ images, designs, onClose }: { images: DesignImage[]; designs: DesignOption[]; onClose: () => void }) {
  const [target, setTarget] = useState<"new" | "existing">("new");
  const [size, setSize] = useState(0);
  const [designId, setDesignId] = useState(designs[0]?.id ?? "");
  const [layout, setLayout] = useState<DesignLayout>("pages");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setBusy(true);
    setError("");
    try {
      if (target === "new") {
        const choice = SIZES[size];
        const response = await fetch("/api/admin/studio/designs", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: `${choice.label} from library`, width: choice.width, height: choice.height, source: "library", pages: pagesFromImages(images, choice.width, choice.height, layout) }),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        window.location.assign(`/design-studio/${body.id}`);
        return;
      }
      const current = await fetch(`/api/admin/studio/designs/${designId}`, { cache: "no-store" });
      const design = await current.json();
      if (!current.ok) throw new Error(design.error);
      const saved = await fetch(`/api/admin/studio/designs/${designId}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: design.name, baseUpdatedAt: design.updatedAt, pages: [...design.pages, ...pagesFromImages(images, design.width, design.height, layout)] }),
      });
      const body = await saved.json().catch(() => ({}));
      if (!saved.ok) throw new Error(body.error);
      window.location.assign(`/design-studio/${designId}`);
    } catch (failure) {
      setBusy(false);
      setError(failure instanceof Error && failure.message ? failure.message : "The design could not be created.");
    }
  }

  const choiceClass = (on: boolean) => `min-h-11 border px-3 text-sm ${on ? "border-[#4f9d8f] bg-[#2e7d6f]/25" : "border-white/15 text-white/60"}`;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" role="dialog" aria-modal="true" aria-label="Use photos in a design">
      <div className="max-h-dvh w-full max-w-md overflow-y-auto border border-white/10 bg-[#171232] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-2xl">Use in design</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="flex h-11 w-11 items-center justify-center text-white/70"><PiX size={18} /></button>
        </div>
        <p className="mt-1 text-sm text-white/55">{images.length} photo{images.length === 1 ? "" : "s"} selected</p>

        <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Destination">
          <button type="button" aria-pressed={target === "new"} onClick={() => setTarget("new")} className={choiceClass(target === "new")}>New design</button>
          <button type="button" aria-pressed={target === "existing"} disabled={!designs.length} onClick={() => setTarget("existing")} className={`${choiceClass(target === "existing")} disabled:opacity-40`}>Existing design</button>
        </div>

        <label className="mt-4 block text-xs text-white/55">
          {target === "new" ? "Size" : "Design"}
          {target === "new" ? (
            <div className="mt-1.5"><Select value={String(size)} onChange={(next) => setSize(Number(next))} label="Size" options={SIZES.map((item, index) => ({ value: String(index), label: item.label, hint: `${item.width} × ${item.height}` }))} /></div>
          ) : (
            <div className="mt-1.5"><Select value={designId} onChange={setDesignId} label="Design" options={designs.map((item) => ({ value: item.id, label: item.name }))} /></div>
          )}
        </label>

        {images.length > 1 && (
          <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Layout">
            <button type="button" aria-pressed={layout === "pages"} onClick={() => setLayout("pages")} className={choiceClass(layout === "pages")}>One per page</button>
            <button type="button" aria-pressed={layout === "grid"} onClick={() => setLayout("grid")} className={choiceClass(layout === "grid")}>All on one page</button>
          </div>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-[#f0a08a]">{error}</p>}
        <button type="button" disabled={busy || !images.length} onClick={submit} className="press mt-5 min-h-12 w-full border border-[#4f9d8f] bg-[#2e7d6f] text-[10px] font-bold uppercase tracking-[0.16em] text-[#f4faf8] disabled:opacity-50">
          {busy ? "Opening" : "Open in design studio"}
        </button>
      </div>
    </div>
  );
}

/** Kaara's property types, as the studio stores them. */
const PROPERTY_TYPES = [
  { value: "apartment", label: "Apartment" },
  { value: "penthouse", label: "Penthouse" },
  { value: "villa", label: "Villa" },
  { value: "townhouse", label: "Townhouse" },
  { value: "commercial", label: "Commercial" },
  { value: "warehouse", label: "Warehouse" },
  { value: "land", label: "Land" },
  { value: "ranch", label: "Ranch" },
  { value: "farm", label: "Farm" },
];
const NO_BEDROOMS = new Set(["commercial", "warehouse", "land", "ranch", "farm"]);
const LISTING_KINDS = [
  { value: "buy", label: "Buy", hint: "Active listing" },
  { value: "sell", label: "Sell", hint: "Owner resale" },
  { value: "stay", label: "Stay", hint: "Short stay" },
] as const;

/**
 * Puts photos on a property: an existing listing (added after its current gallery) or a new one with its section and
 * details. Any photo can be taken out of the set first. The listing is saved as a draft (Listings → Drafts) unless the
 * person publishes it. Ends on a short summary with links, not a page jump.
 */
function AssignForm({ photos, listings, areas, onRemove, onBack, onAssigned, onDone }: {
  photos: LibraryAsset[];
  listings: PropertyFolder[];
  areas: AreaOption[];
  onRemove: (id: string) => void;
  onBack?: () => void;
  onAssigned: (result: Assigned) => void;
  onDone: (listingId: string | null) => void;
}) {
  const [target, setTarget] = useState<"new" | "existing">(listings.length ? "existing" : "new");
  const [listingId, setListingId] = useState(listings[0]?.id ?? "");
  const [kind, setKind] = useState<(typeof LISTING_KINDS)[number]["value"]>("buy");
  const [propertyType, setPropertyType] = useState("apartment");
  const [beds, setBeds] = useState("2");
  const [baths, setBaths] = useState("2");
  const [district, setDistrict] = useState("");
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [price, setPrice] = useState("");
  const [sqm, setSqm] = useState("");
  const [location, setLocation] = useState("");
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState<"draft" | "publish" | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ id: string; title: string; published: boolean; notPublished: string | null; slug: string | null; count: number; isNew: boolean } | null>(null);

  const districtName = areas.find((item) => item.id === district)?.name;
  const typeLabel = PROPERTY_TYPES.find((item) => item.value === propertyType)?.label ?? "Property";
  const bedrooms = !NO_BEDROOMS.has(propertyType);
  const suggested = `${bedrooms && Number(beds) > 0 ? `${beds}-bedroom ` : ""}${bedrooms && Number(beds) > 0 ? typeLabel.toLowerCase() : typeLabel}${districtName ? ` in ${districtName}` : ""}`;
  const finalTitle = titleTouched ? title : suggested;
  const altFor = (index: number) => `${finalTitle}${photos.length > 1 ? `, photo ${index + 1}` : ""}`;
  const existing = listings.find((item) => item.id === listingId);
  const already = existing ? photos.filter((photo) => existing.assetIds.includes(photo.id)).length : 0;

  async function save(publish: boolean) {
    if (!photos.length) return setError("Keep at least one photo.");
    if (target === "new" && !finalTitle.trim()) return setError("Give the listing a title.");
    const fresh = target === "existing" ? photos.filter((photo) => !existing?.assetIds.includes(photo.id)) : photos;
    if (!fresh.length) return setError("These photos are already on that listing.");
    setBusy(publish ? "publish" : "draft");
    setError("");
    try {
      const response = await fetch("/api/admin/library/listing", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          target === "existing"
            ? { listingId, publish, photos: fresh.map((photo) => ({ assetId: photo.id, alt: existing?.title ?? undefined })) }
            : { publish, kind, propertyType, title: finalTitle, district, price, beds: bedrooms ? beds : "", baths, sqm, location, summary, photos: photos.map((photo, index) => ({ assetId: photo.id, alt: altFor(index) })) }
        ),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; id?: string; published?: boolean; notPublished?: string | null; slug?: string | null; error?: string };
      if (!response.ok || !body.ok || !body.id) throw new Error(body.error || "The photos could not be assigned.");
      const name = target === "existing" ? folderTitle(existing!) : finalTitle;
      onAssigned({ listingId: body.id, title: name, kind: target === "existing" ? existing?.listingType ?? null : kind, draft: !body.published, assetIds: fresh.map((photo) => photo.id), isNew: target === "new" });
      setResult({ id: body.id, title: name, published: Boolean(body.published), notPublished: body.notPublished ?? null, slug: body.slug ?? null, count: fresh.length, isNew: target === "new" });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The photos could not be assigned.");
    } finally {
      setBusy(null);
    }
  }

  const choice = (on: boolean) => `min-h-11 border px-3 text-sm ${on ? "border-[#4f9d8f] bg-[#2e7d6f]/25 text-white" : "border-white/15 text-white/70"}`;
  const label = "block text-xs font-medium text-white/65";

  if (result) {
    return (
      <div className="p-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#2e7d6f]/25 text-[#7fd0c1]"><PiCheck size={20} /></div>
        <h2 className="mt-3 font-serif text-2xl">{result.published ? "Published" : "Saved as a draft"}</h2>
        <p className="mt-1 text-sm text-white/70">
          {plural(result.count, "photo")} {result.isNew ? "in the new listing" : "added to"} “{result.title}”.
          {result.published && result.slug ? ` It is live at /properties/${result.slug}.` : ""}
          {!result.published && " It is under Listings → Drafts until it is published."}
        </p>
        {result.notPublished && <p className="mt-2 border border-[#d8c07a]/50 bg-[#d8c07a]/10 p-3 text-sm text-[#d8c07a]">Not published yet: {result.notPublished} Finish it in the listing editor.</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href={`/admin/content/property/${encodeURIComponent(result.id)}`} className={PRIMARY}><PiArrowSquareOut size={15} aria-hidden="true" /> Open the listing</Link>
          {result.published && result.slug && <a href={`/properties/${result.slug}`} target="_blank" rel="noopener" className={SECONDARY}>View on the website</a>}
          {!result.published && <Link href="/admin/content/property?status=draft" className={SECONDARY}>See drafts</Link>}
          <button type="button" onClick={() => onDone(result.id)} className={SECONDARY}>Back to the Library</button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {onBack && <button type="button" aria-label="Back to the uploads" onClick={onBack} className="flex h-10 w-10 shrink-0 items-center justify-center border border-white/15"><PiArrowLeft size={15} /></button>}
          <div className="min-w-0">
            <h2 className="truncate font-serif text-2xl">Assign to a property</h2>
            <p className="text-xs text-white/55">{plural(photos.length, "photo")}. Take out any that do not belong with ×.</p>
          </div>
        </div>
        <button type="button" aria-label="Close" onClick={() => onDone(null)} className="flex h-11 w-11 shrink-0 items-center justify-center text-white/70"><PiX size={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {photos.map((photo) => (
            <li key={photo.id} className="relative shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumb(photo, 200, 150)} alt="" className="h-20 w-[6.5rem] object-cover" />
              <button type="button" aria-label={`Take out ${photo.name ?? "photo"}`} onClick={() => onRemove(photo.id)} className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-[#100b28]/85 text-[#f4faf8] hover:bg-[#f0a08a] hover:text-[#100b28]"><PiX size={12} /></button>
            </li>
          ))}
          {!photos.length && <li className="text-sm text-[#f0a08a]">No photos left. Go back and tick some.</li>}
        </ul>

        <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Which property">
          <button type="button" aria-pressed={target === "existing"} disabled={!listings.length} onClick={() => setTarget("existing")} className={`${choice(target === "existing")} disabled:opacity-40`}>An existing listing</button>
          <button type="button" aria-pressed={target === "new"} onClick={() => setTarget("new")} className={choice(target === "new")}><PiPlus size={13} className="mr-1 inline" aria-hidden="true" />A new listing</button>
        </div>

        {target === "existing" ? (
          <div className="mt-4">
            <span className={label}>Listing</span>
            <div className="mt-1.5"><Select value={listingId} onChange={setListingId} label="Listing" options={listings.map((item) => ({ value: item.id, label: folderTitle(item), hint: folderDetail(item) }))} /></div>
            <p className="mt-2 text-xs text-white/55">
              The photos go after its current gallery{existing?.draft ? ". This listing is a draft" : ""}.{already ? ` ${plural(already, "photo")} ${already === 1 ? "is" : "are"} already on it and will be skipped.` : ""}
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-4">
            <div>
              <span className={label}>Website section</span>
              <div className="mt-1.5 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Website section">
                {LISTING_KINDS.map((item) => (
                  <button key={item.value} type="button" role="radio" aria-checked={kind === item.value} onClick={() => setKind(item.value)} className={`${choice(kind === item.value)} flex flex-col items-center justify-center py-1.5 leading-tight`}>
                    {item.label}
                    <span className="text-[11px] text-white/55">{item.hint}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className={label}>Type of property</span>
                <div className="mt-1.5"><Select value={propertyType} onChange={setPropertyType} label="Type of property" options={PROPERTY_TYPES} /></div>
              </div>
              <div>
                <span className={label}>District</span>
                <div className="mt-1.5"><Select value={district} onChange={setDistrict} label="District" options={[{ value: "", label: "Choose…" }, ...areas.map((item) => ({ value: item.id, label: item.name, hint: item.county ?? undefined }))]} /></div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {bedrooms && <label className={label}>Bedrooms<input inputMode="numeric" value={beds} onChange={(event) => setBeds(event.target.value.replace(/[^0-9]/g, ""))} className={FIELD} /></label>}
              <label className={label}>Bathrooms<input inputMode="numeric" value={baths} onChange={(event) => setBaths(event.target.value.replace(/[^0-9]/g, ""))} className={FIELD} /></label>
              <label className={label}>Size (m²)<input inputMode="numeric" value={sqm} onChange={(event) => setSqm(event.target.value.replace(/[^0-9.]/g, ""))} className={FIELD} /></label>
            </div>
            <label className={label}>
              {kind === "stay" ? "Nightly rate (KES)" : "Asking price (KSh)"}
              <input inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value.replace(/[^0-9]/g, ""))} placeholder={kind === "stay" ? "For example 18000" : "For example 25000000"} className={FIELD} />
            </label>
            <label className={label}>
              Title
              <input value={finalTitle} maxLength={120} onChange={(event) => { setTitle(event.target.value); setTitleTouched(true); }} className={FIELD} />
            </label>
            <label className={label}>
              Location as it reads on the card (optional, for example “Westlands, Nairobi”)
              <input value={location} maxLength={120} onChange={(event) => setLocation(event.target.value)} className={FIELD} />
            </label>
            <label className={label}>
              Short description (optional)
              <textarea value={summary} maxLength={300} rows={2} onChange={(event) => setSummary(event.target.value)} className={`${FIELD} py-2`} />
            </label>
            <p className="text-xs text-white/55">The web address and the card line (beds and baths) are made for you. The photos are described as “{altFor(0)}” for search engines and screen readers; the first one is the main photo.</p>
          </div>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-[#f0a08a]">{error}</p>}
      </div>
      <div className="border-t border-white/10 px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <p className="mb-2 text-sm text-white/80">{target === "existing" ? "Save the listing with these photos as a draft, or publish it now?" : "Publish the new listing now, or keep it as a draft?"}</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy !== null || !photos.length} onClick={() => void save(false)} className={`${SECONDARY} min-h-12`}>{busy === "draft" ? "Saving…" : "Save as draft"}</button>
          <button type="button" disabled={busy !== null || !photos.length} onClick={() => void save(true)} className={`${PRIMARY} min-h-12`}>{busy === "publish" ? "Publishing…" : "Publish"}</button>
        </div>
      </div>
    </>
  );
}
