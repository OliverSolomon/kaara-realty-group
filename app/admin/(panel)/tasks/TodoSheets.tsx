"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PiArrowClockwise, PiArrowSquareOut, PiCheck, PiGlobe, PiPencilSimple, PiPlus, PiTrash, PiX } from "react-icons/pi";
import { AvatarStack } from "@/components/admin/Avatars";
import { confirmDialog } from "@/components/admin/Dialogs";
import { PeoplePicker, PropertyPicker } from "@/components/admin/Pickers";
import Select from "@/components/admin/Select";
import Sheet from "@/components/admin/Sheet";
import PromoteActions from "@/components/admin/PromoteActions";
import { FIELD, LABEL, PRIMARY, SECONDARY, api, checklistFor, checklistProgress, dueLabel, itemDone, listingFor, templateChanged, templateOf, type ChecklistItem, type TasksData, type Todo } from "./shared";

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export interface Draft {
  id?: string;
  parentId?: string | null;
  title: string;
  notes: string;
  categoryId: string | null;
  kind: string | null;
  priority: "low" | "normal" | "high";
  dueAt: string;
  tags: string[];
  property: { id: string; title: string } | null;
  dealRef: string;
  assignees: string[];
}

export const draftFrom = (todo?: Partial<Todo>, defaults: Partial<Draft> = {}): Draft => ({
  id: todo?.id,
  parentId: todo?.parentId ?? defaults.parentId ?? null,
  title: todo?.title ?? "",
  notes: todo?.notes ?? "",
  categoryId: todo?.categoryId ?? defaults.categoryId ?? null,
  kind: todo?.kind ?? null,
  priority: todo?.priority ?? "normal",
  dueAt: toLocalInput(todo?.dueAt ?? null) || defaults.dueAt || "",
  tags: todo?.tags ?? [],
  property: todo?.propertyId ? { id: todo.propertyId, title: todo.propertyTitle ?? "" } : defaults.property ?? null,
  dealRef: todo?.dealRef ?? "",
  assignees: todo?.assignees ?? defaults.assignees ?? [],
});

export function TodoEditor({ data, initial, onClose, onSaved }: { data: TasksData; initial: Draft; onClose: () => void; onSaved: (id: string) => void }) {
  const [draft, setDraft] = useState<Draft>(initial);
  const [tag, setTag] = useState("");
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const set = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const category = data.categories.find((item) => item.id === draft.categoryId);
  // An existing to-do that stays in its category keeps its own checklist; a new or moved one takes the category's current one.
  const saved = draft.id ? data.todos.find((item) => item.id === draft.id) : undefined;
  const required = checklistFor(templateOf(saved && saved.categoryId === draft.categoryId ? saved : undefined, category), draft.kind).filter((item) => item.required);
  const isSub = Boolean(draft.parentId);
  const chosen = data.people.filter((person) => draft.assignees.includes(person.email));

  async function save() {
    if (category?.kinds.length && !draft.kind && !isSub) { toast.error(`Choose what kind of ${category.name.toLowerCase()} this is.`); return; }
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>({
        op: "save",
        id: draft.id,
        parentId: draft.parentId,
        title: draft.title,
        notes: draft.notes,
        categoryId: draft.categoryId,
        kind: draft.kind,
        priority: draft.priority,
        dueAt: draft.dueAt ? new Date(draft.dueAt).toISOString() : null,
        tags: draft.tags,
        propertyId: draft.property?.id,
        propertyTitle: draft.property?.title,
        dealRef: draft.dealRef,
        assignees: draft.assignees,
      });
      toast.success(draft.id ? "Saved" : isSub ? "Task added" : "To-do added");
      onSaved(id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  const addTag = () => {
    const text = tag.trim().toLowerCase();
    if (text && !draft.tags.includes(text)) set({ tags: [...draft.tags, text] });
    setTag("");
  };

  return (
    <Sheet
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={draft.id ? "Edit to-do" : isSub ? "Add a task" : "New to-do"}
      footer={<button type="button" disabled={busy || !draft.title.trim()} onClick={save} className={`${PRIMARY} w-full`}>{busy ? "Saving" : draft.id ? "Save" : "Add"}</button>}
    >
      <div className="grid gap-4">
        {!isSub && data.categories.length > 0 && (
          <div>
            <span className={LABEL}>Category</span>
            <div className="flex flex-wrap gap-1.5">
              {data.categories.map((item) => (
                <button key={item.id} type="button" aria-pressed={draft.categoryId === item.id} onClick={() => set({ categoryId: draft.categoryId === item.id ? null : item.id, kind: null })} className={`press inline-flex min-h-10 items-center gap-2 border px-3 text-xs ${draft.categoryId === item.id ? "border-white/60 bg-white/[0.06] text-white" : "border-white/12 text-white/60"}`}>
                  <span className="h-2 w-2 rounded-full" style={{ background: item.color }} />{item.name}
                </button>
              ))}
            </div>
          </div>
        )}
        {!isSub && category && category.kinds.length > 0 && (
          <div>
            <span className={LABEL}>What kind?</span>
            <div className="grid grid-cols-3 gap-1.5">
              {category.kinds.map((kind) => (
                <button key={kind} type="button" aria-pressed={draft.kind === kind} onClick={() => set({ kind })} className={`press min-h-11 border text-sm ${draft.kind === kind ? "border-[#4f9d8f] bg-[#2e7d6f]/20 text-white" : "border-white/12 text-white/60"}`}>{kind}</button>
              ))}
            </div>
            {draft.kind && required.length > 0 && <p className="mt-2 text-xs text-white/45">This to-do will ask for {required.length} required item{required.length === 1 ? "" : "s"}: {required.map((item) => item.label.toLowerCase()).join(", ")}.</p>}
          </div>
        )}
        <div>
          <label className={LABEL} htmlFor="todo-title">Title</label>
          <input id="todo-title" autoFocus value={draft.title} onChange={(event) => set({ title: event.target.value })} placeholder={isSub ? "e.g. Take photos of the kitchen" : "e.g. 3-bed in Kilimani from James"} className={FIELD} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LABEL} htmlFor="todo-due">Due</label>
            <input id="todo-due" type="datetime-local" value={draft.dueAt} onChange={(event) => set({ dueAt: event.target.value })} className={`${FIELD} [color-scheme:dark]`} />
          </div>
          <div>
            <span className={LABEL}>Priority</span>
            <Select value={draft.priority} onChange={(priority) => set({ priority: priority as Draft["priority"] })} label="Priority" options={[{ value: "high", label: "High" }, { value: "normal", label: "Normal" }, { value: "low", label: "Low" }]} />
          </div>
        </div>
        <div>
          <span className={LABEL}>Assign to</span>
          {picking ? (
            <div className="border border-white/10 p-2">
              <PeoplePicker people={data.people} value={draft.assignees} onChange={(assignees) => set({ assignees })} />
              <button type="button" onClick={() => setPicking(false)} className={`${SECONDARY} mt-2 w-full !min-h-10`}>Done</button>
            </div>
          ) : (
            <button type="button" onClick={() => setPicking(true)} className="press flex min-h-11 w-full items-center gap-3 border border-white/15 px-3 text-left text-sm">
              {chosen.length ? <><AvatarStack label="Assigned people" people={chosen} max={5} size={24} /><span className="min-w-0 truncate">{chosen.map((person) => person.name).join(", ")}</span></> : <span className="text-white/40">Nobody yet. Tap to choose people.</span>}
            </button>
          )}
        </div>
        {!isSub && (
          <>
            <div><span className={LABEL}>Property</span><PropertyPicker value={draft.property} onChange={(property) => set({ property })} /></div>
            <div>
              <label className={LABEL} htmlFor="todo-deal">Deal or client</label>
              <input id="todo-deal" value={draft.dealRef} onChange={(event) => set({ dealRef: event.target.value })} placeholder="Optional" className={FIELD} />
            </div>
          </>
        )}
        <div>
          <span className={LABEL}>Tags</span>
          <div className="flex flex-wrap gap-1.5">
            {draft.tags.map((item) => (
              <span key={item} className="inline-flex min-h-8 items-center gap-1.5 border border-white/15 px-2.5 text-xs">#{item}<button type="button" aria-label={`Remove ${item}`} onClick={() => set({ tags: draft.tags.filter((other) => other !== item) })}><PiX size={11} /></button></span>
            ))}
            <input value={tag} onChange={(event) => setTag(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === ",") { event.preventDefault(); addTag(); } }} onBlur={addTag} placeholder="Add tag" aria-label="Add tag" className="min-h-8 w-28 border border-dashed border-white/20 bg-transparent px-2.5 text-base outline-none focus:border-[#4f9d8f] sm:text-xs" />
          </div>
        </div>
        <div>
          <label className={LABEL} htmlFor="todo-notes">Notes</label>
          <textarea id="todo-notes" rows={3} value={draft.notes} onChange={(event) => set({ notes: event.target.value })} className={`${FIELD} resize-y py-2.5`} />
        </div>
      </div>
    </Sheet>
  );
}

function ChecklistRow({ item, value, onChange, disabled }: { item: ChecklistItem; value: unknown; onChange: (value: unknown) => void; disabled: boolean }) {
  const done = itemDone(item, value);
  const [text, setText] = useState(typeof value === "string" || typeof value === "number" ? String(value) : "");
  const commit = () => { if (text !== (value ?? "")) onChange(item.type === "number" || item.type === "photos" ? (text === "" ? null : Number(text)) : text); };
  return (
    <li className="flex items-start gap-3 py-2.5">
      {item.type === "check" ? (
        <button type="button" disabled={disabled} role="checkbox" aria-checked={done} aria-label={item.label} onClick={() => onChange(!done)} className={`press mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center border transition-colors ${done ? "border-[#7fd0c1] bg-[#2e7d6f] text-white" : "border-white/30"}`}>{done && <PiCheck size={14} />}</button>
      ) : (
        <span aria-hidden="true" className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${done ? "border-[#7fd0c1] bg-[#2e7d6f] text-white" : "border-white/25"}`}>{done && <PiCheck size={13} />}</span>
      )}
      <div className="min-w-0 flex-1">
        <p className={`text-sm ${done && item.type === "check" ? "text-white/45 line-through" : ""}`}>{item.label}{item.required && <span className="text-[#f0a08a]"> *</span>}</p>
        {item.type !== "check" && (
          <input
            disabled={disabled}
            type={item.type === "number" || item.type === "photos" ? "number" : item.type === "date" ? "date" : item.type === "link" ? "url" : "text"}
            inputMode={item.type === "number" || item.type === "photos" ? "numeric" : undefined}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => { if (event.key === "Enter") (event.target as HTMLInputElement).blur(); }}
            placeholder={item.type === "photos" ? `How many photos? (${item.min ?? 1} needed)` : item.type === "link" ? "https://maps.google.com/…" : ""}
            aria-label={item.label}
            className={`${FIELD} mt-1.5 !min-h-10 [color-scheme:dark]`}
          />
        )}
      </div>
    </li>
  );
}

export function TodoDetail({ data, todo, onClose, onEdit, onAddSub, reload }: { data: TasksData; todo: Todo; onClose: () => void; onEdit: (todo: Todo) => void; onAddSub: (parent: Todo) => void; reload: () => Promise<void> }) {
  const category = data.categories.find((item) => item.id === todo.categoryId);
  const [values, setValues] = useState(todo.checklist);
  const progress = checklistProgress({ ...todo, checklist: values }, category);
  const template = templateOf(todo, category);
  const outdated = templateChanged(todo, category);
  const subs = useMemo(() => data.todos.filter((item) => item.parentId === todo.id), [data.todos, todo.id]);
  const people = (emails: string[]) => emails.map((email) => data.people.find((person) => person.email === email) ?? { email, name: email.split("@")[0] });
  const canEdit = !todo.partial;
  const now = new Date();

  async function setItem(key: string, value: unknown) {
    setValues((current) => ({ ...current, [key]: value }));
    try {
      const { ready } = await api<{ ready: boolean }>({ op: "checklist", id: todo.id, key, value });
      if (ready && template.publishHint && !progress.ready) toast.success("Everything required is in. Ready for the website.", { duration: 6000 });
      void reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That could not be saved.");
    }
  }

  async function toggle(item: Todo) {
    try {
      await api({ op: "status", id: item.id, status: item.status === "done" ? "open" : "done" });
      if (item.status !== "done") toast.success("Marked done");
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That did not work.");
    }
  }

  async function remove() {
    if (!(await confirmDialog({ title: "Delete this to-do?", body: subs.length ? `Its ${subs.length} task${subs.length === 1 ? "" : "s"} are deleted too.` : "This cannot be undone.", confirmLabel: "Delete", danger: true }))) return;
    try {
      await api({ op: "delete", id: todo.id });
      toast.success("Deleted");
      onClose();
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That did not work.");
    }
  }

  async function switchToLatest() {
    if (!(await confirmDialog({ title: "Use the latest checklist?", body: `This to-do switches to the current “${category?.name}” checklist. Answers already given are kept.`, confirmLabel: "Use latest" }))) return;
    try {
      await api({ op: "template.latest", id: todo.id });
      toast.success("Checklist updated");
      await reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That did not work.");
    }
  }

  const publishHref = todo.propertyId ? `/admin/content/property/${encodeURIComponent(todo.propertyId)}` : `/admin/content/property/new?listing=${listingFor(todo.kind)}`;

  return (
    <Sheet
      open
      wide
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={todo.title}
      description={[category ? `${category.name}${todo.kind ? ` · ${todo.kind}` : ""}` : null, dueLabel(todo.dueAt, now) ? `Due ${dueLabel(todo.dueAt, now)}` : null, todo.propertyTitle].filter(Boolean).join(" · ") || undefined}
      footer={
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void toggle(todo)} className={`${PRIMARY} flex-1`}>{todo.status === "done" ? "Reopen" : <><PiCheck size={15} /> Mark done</>}</button>
          {canEdit && <button type="button" onClick={() => onEdit(todo)} className={SECONDARY}><PiPencilSimple size={15} /> Edit</button>}
          {canEdit && todo.createdBy === data.me && <button type="button" onClick={() => void remove()} aria-label="Delete" className="press inline-flex min-h-11 items-center border border-[#f0a08a]/40 px-3 text-[#f0a08a]"><PiTrash size={15} /></button>}
        </div>
      }
    >
      {todo.partial && <p className="mb-4 border border-white/10 bg-white/[0.03] p-3 text-xs text-white/60">You can see this to-do because one of its tasks is yours. Only your tasks are shown.</p>}

      {(todo.assignees.length > 0 || todo.tags.length > 0 || todo.dealRef) && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {todo.assignees.length > 0 && <AvatarStack label={`Assigned to ${people(todo.assignees).map((person) => person.name).join(", ")}`} people={people(todo.assignees)} max={5} size={26} />}
          {todo.dealRef && <span className="border border-white/15 px-2 py-1 text-xs text-white/70">{todo.dealRef}</span>}
          {todo.tags.map((item) => <span key={item} className="text-xs text-[#7fd0c1]">#{item}</span>)}
        </div>
      )}
      {todo.notes && <p className="mb-4 whitespace-pre-wrap text-sm leading-relaxed text-white/70">{todo.notes}</p>}

      {/* Indexing to-dos (and any to-do linked to a listing) carry the "Get it seen" quick actions. */}
      {(() => {
        const ref = todo.propertyId ?? "";
        const [kind, docId] = ref.includes(":") ? [ref.slice(0, ref.indexOf(":")), ref.slice(ref.indexOf(":") + 1)] : ["property", ref];
        if (!docId || (kind !== "property" && kind !== "post") || (todo.kind !== "Indexing" && kind !== "property")) return null;
        const url = todo.notes.match(/https?:\/\/\S+/)?.[0] ?? null;
        return (
          <div className="mb-5">
            <PromoteActions type={kind} id={docId} url={url} onSent={() => { if (todo.kind === "Indexing") void reload(); }} />
          </div>
        );
      })()}

      {outdated && (
        <div className="mb-4 flex flex-wrap items-center gap-3 border border-white/10 bg-white/[0.03] p-3">
          <p className="min-w-0 flex-1 text-xs text-white/65">The “{category?.name}” checklist has changed since this to-do was made. It keeps the checklist it started with.</p>
          {canEdit && <button type="button" onClick={() => void switchToLatest()} className={`${SECONDARY} !min-h-9`}><PiArrowClockwise size={13} aria-hidden="true" /> Use latest</button>}
        </div>
      )}

      {progress.items.length > 0 && (
        <section className="mb-5">
          <div className="flex items-center justify-between">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Checklist</h3>
            <span className="text-xs tabular-nums text-white/50">{progress.done} of {progress.required} required</span>
          </div>
          <div className="mt-2 h-1 overflow-hidden bg-white/10"><div className="h-full bg-[#7fd0c1] transition-[width] duration-300" style={{ width: `${progress.required ? (progress.done / progress.required) * 100 : 0}%` }} /></div>
          <ul className="mt-1 divide-y divide-white/[0.06]">
            {progress.items.map((item) => <ChecklistRow key={item.id} item={item} value={values[item.id]} onChange={(value) => void setItem(item.id, value)} disabled={!canEdit} />)}
          </ul>
          {template.publishHint && (
            <div className={`mt-3 flex flex-wrap items-center gap-3 border p-3 ${progress.ready ? "border-[#4f9d8f] bg-[#2e7d6f]/15" : "border-white/10 bg-white/[0.02]"}`}>
              <PiGlobe size={20} aria-hidden="true" className={progress.ready ? "text-[#7fd0c1]" : "text-white/35"} />
              <p className="min-w-0 flex-1 text-sm">{progress.ready ? "Everything required is in. Put this listing on the website?" : `Finish the required items to put this on the website (${progress.required - progress.done} left).`}</p>
              {progress.ready && <Link href={publishHref} className={PRIMARY}><PiArrowSquareOut size={14} /> {todo.propertyId ? "Open listing" : "Create listing"}</Link>}
            </div>
          )}
        </section>
      )}

      <section>
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/50">Tasks {subs.length > 0 && `· ${subs.filter((item) => item.status === "done").length}/${subs.length}`}</h3>
          {canEdit && <button type="button" onClick={() => onAddSub(todo)} className="inline-flex min-h-9 items-center gap-1.5 px-2 text-xs text-[#7fd0c1]"><PiPlus size={13} /> Add task</button>}
        </div>
        {subs.length === 0 ? (
          <p className="mt-2 text-sm text-white/40">Split the work into tasks and give each one to a person. They only see their own.</p>
        ) : (
          <ul className="mt-1 divide-y divide-white/[0.06]">
            {subs.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-2.5">
                <button type="button" role="checkbox" aria-checked={item.status === "done"} aria-label={`Done: ${item.title}`} onClick={() => void toggle(item)} className={`press flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${item.status === "done" ? "border-[#7fd0c1] bg-[#2e7d6f] text-white" : "border-white/30"}`}>{item.status === "done" && <PiCheck size={13} />}</button>
                <button type="button" onClick={() => onEdit(item)} className="min-w-0 flex-1 text-left">
                  <span className={`block truncate text-sm ${item.status === "done" ? "text-white/40 line-through" : ""}`}>{item.title}</span>
                  {item.dueAt && <span className="block text-xs text-white/40">{dueLabel(item.dueAt, now)}</span>}
                </button>
                {item.assignees.length > 0 && <AvatarStack label={`Assigned to ${people(item.assignees).map((person) => person.name).join(", ")}`} people={people(item.assignees)} max={3} size={22} />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </Sheet>
  );
}
