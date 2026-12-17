"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PiBuildings, PiCalendarBlank, PiCaretLeft, PiCaretRight, PiCheck, PiFlag, PiGearSix, PiListChecks, PiPlus, PiTreeStructure } from "react-icons/pi";
import { AvatarStack } from "@/components/admin/Avatars";
import { CategoriesSheet, CategorySetup } from "./CategoryEditor";
import { TodoDetail, TodoEditor, draftFrom, type Draft } from "./TodoSheets";
import { api, bucketOf, checklistProgress, dueLabel, PRIMARY, type TasksData, type Todo } from "./shared";
import type { TodoCategory } from "@/lib/todos";

const BUCKETS: { id: ReturnType<typeof bucketOf>; label: string }[] = [
  { id: "overdue", label: "Overdue" },
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "later", label: "Later" },
  { id: "none", label: "No date" },
  { id: "done", label: "Done" },
];

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export default function TasksApp({ suggestions }: { suggestions: Omit<TodoCategory, "id" | "sort">[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [data, setData] = useState<TasksData | null>(null);
  const [view, setView] = useState<"list" | "calendar">("list");
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [month, setMonth] = useState(() => { const date = new Date(); return new Date(date.getFullYear(), date.getMonth(), 1); });
  const [day, setDay] = useState<Date | null>(null);
  const [now, setNow] = useState<Date | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/todos", { cache: "no-store" });
    if (response.ok) setData(await response.json());
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { setNow(new Date()); void load(); }, 0);
    const tick = setInterval(() => setNow(new Date()), 60_000);
    return () => { clearTimeout(timer); clearInterval(tick); };
  }, [load]);

  // Deep links from notifications: /admin/tasks?todo=<id>, and ?new=1 from the bottom bar.
  useEffect(() => {
    const id = params.get("todo");
    if (id) { const timer = setTimeout(() => setOpenId(id), 0); return () => clearTimeout(timer); }
    if (params.get("new") === "1" && data) { const timer = setTimeout(() => { setEditing(draftFrom()); router.replace("/admin/tasks"); }, 0); return () => clearTimeout(timer); }
  }, [params, data, router]);

  const mine = useCallback((todo: Todo) => !data || todo.createdBy === data.me || todo.assignees.includes(data.me) || todo.partial, [data]);
  const top = useMemo(() => (data?.todos ?? []).filter((todo) => !todo.parentId && (scope === "all" || mine(todo)) && (!categoryFilter || todo.categoryId === categoryFilter)), [data, scope, mine, categoryFilter]);
  const subsOf = useCallback((id: string) => (data?.todos ?? []).filter((todo) => todo.parentId === id), [data]);
  const myOpenSubs = useMemo(() => (data?.todos ?? []).filter((todo) => todo.parentId && todo.status === "open" && todo.assignees.includes(data?.me ?? "")), [data]);

  if (!data || !now) {
    return <div className="grid gap-2" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-16 animate-pulse bg-white/[0.04]" />)}</div>;
  }

  if (data.categories.length < 2 && data.canManage) {
    return <CategorySetup suggestions={suggestions.slice(data.categories.length).map((item) => ({ ...item, checklist: item.checklist.map((entry) => ({ ...entry })) }))} onDone={() => void load()} />;
  }

  const open = data.todos.find((todo) => todo.id === openId) ?? null;
  const categoryOf = (todo: Todo) => data.categories.find((item) => item.id === todo.categoryId);
  const people = (emails: string[]) => emails.map((email) => data.people.find((person) => person.email === email) ?? { email, name: email.split("@")[0] });

  async function quickToggle(todo: Todo) {
    try {
      await api({ op: "status", id: todo.id, status: todo.status === "done" ? "open" : "done" });
      if (todo.status !== "done") toast.success("Done", { action: { label: "Undo", onClick: () => void api({ op: "status", id: todo.id, status: "open" }).then(load) } });
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That did not work.");
    }
  }

  const Row = ({ todo }: { todo: Todo }) => {
    const category = categoryOf(todo);
    const progress = checklistProgress(todo, category);
    const subs = subsOf(todo.id);
    const overdue = todo.status === "open" && todo.dueAt && new Date(todo.dueAt) < now;
    return (
      <li className="flex items-start gap-3 px-3 py-3 sm:px-4">
        <button type="button" role="checkbox" aria-checked={todo.status === "done"} aria-label={`Done: ${todo.title}`} disabled={todo.partial} onClick={() => void quickToggle(todo)} className={`press mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${todo.status === "done" ? "border-[#7fd0c1] bg-[#2e7d6f] text-white" : todo.priority === "high" ? "border-[#f0a08a]" : "border-white/30 hover:border-white/60"} disabled:opacity-40`}>
          {todo.status === "done" && <PiCheck size={13} />}
        </button>
        <button type="button" onClick={() => setOpenId(todo.id)} className="min-w-0 flex-1 text-left">
          <span className={`block text-sm leading-snug ${todo.status === "done" ? "text-white/40 line-through" : ""}`}>{todo.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-white/45">
            {category && <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full" style={{ background: category.color }} />{category.name}{todo.kind ? ` · ${todo.kind}` : ""}</span>}
            {todo.dueAt && <span className={overdue ? "text-[#f0a08a]" : ""}>{dueLabel(todo.dueAt, now)}</span>}
            {todo.propertyTitle && <span className="inline-flex max-w-[12rem] items-center gap-1 truncate"><PiBuildings size={11} aria-hidden="true" />{todo.propertyTitle}</span>}
            {subs.length > 0 && <span className="inline-flex items-center gap-1"><PiTreeStructure size={11} aria-hidden="true" />{subs.filter((item) => item.status === "done").length}/{subs.length}</span>}
            {progress.required > 0 && <span className={`inline-flex items-center gap-1 ${progress.ready ? "text-[#7fd0c1]" : ""}`}><PiListChecks size={11} aria-hidden="true" />{progress.done}/{progress.required}</span>}
            {todo.priority === "high" && <span className="inline-flex items-center gap-1 text-[#f0a08a]"><PiFlag size={11} aria-hidden="true" />High</span>}
            {todo.tags.slice(0, 3).map((tag) => <span key={tag} className="text-[#7fd0c1]/80">#{tag}</span>)}
          </span>
        </button>
        {todo.assignees.length > 0 && <AvatarStack label={`Assigned to ${people(todo.assignees).map((person) => person.name).join(", ")}`} people={people(todo.assignees)} max={3} size={24} />}
      </li>
    );
  };

  // Calendar grid: weeks starting Monday.
  const first = new Date(month);
  const offset = (first.getDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, index) => new Date(month.getFullYear(), month.getMonth(), index - offset + 1));
  const dueOn = (date: Date) => data.todos.filter((todo) => todo.dueAt && sameDay(new Date(todo.dueAt), date) && (scope === "all" || mine(todo)));
  const dayItems = day ? dueOn(day) : [];

  return (
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl">To-dos</h1>
          <p className="mt-1 text-sm text-white/55">
            {top.filter((todo) => bucketOf(todo, now) === "overdue").length} overdue · {top.filter((todo) => bucketOf(todo, now) === "today").length} due today
            {myOpenSubs.length > 0 && ` · ${myOpenSubs.length} task${myOpenSubs.length === 1 ? "" : "s"} for you`}
          </p>
        </div>
        <div className="flex gap-2">
          {data.canManage && <button type="button" onClick={() => setManaging(true)} aria-label="Categories" className="press flex h-11 w-11 items-center justify-center border border-white/15 text-white/70"><PiGearSix size={18} /></button>}
          <button type="button" onClick={() => setEditing(draftFrom(undefined, { categoryId: categoryFilter }))} className={`${PRIMARY} hidden sm:inline-flex`}><PiPlus size={15} /> New to-do</button>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <div className="flex border border-white/15" role="group" aria-label="View">
          {([["list", "List", PiListChecks], ["calendar", "Calendar", PiCalendarBlank]] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`inline-flex min-h-10 items-center gap-1.5 px-3 text-xs ${view === id ? "bg-[#2e7d6f] text-white" : "text-white/60"}`}><Icon size={14} aria-hidden="true" />{label}</button>
          ))}
        </div>
        <div className="flex border border-white/15" role="group" aria-label="Whose">
          {(["mine", "all"] as const).map((id) => (
            <button key={id} type="button" aria-pressed={scope === id} onClick={() => setScope(id)} className={`min-h-10 px-3 text-xs ${scope === id ? "bg-white/10 text-white" : "text-white/60"}`}>{id === "mine" ? "Mine" : "Everything I can see"}</button>
          ))}
        </div>
        <nav aria-label="Categories" className="no-scrollbar flex min-w-0 gap-1.5 overflow-x-auto">
          {data.categories.map((category) => (
            <button key={category.id} type="button" aria-pressed={categoryFilter === category.id} onClick={() => setCategoryFilter(categoryFilter === category.id ? null : category.id)} className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 border px-3 text-xs ${categoryFilter === category.id ? "border-white/60 text-white" : "border-white/12 text-white/55"}`}>
              <span className="h-2 w-2 rounded-full" style={{ background: category.color }} />{category.name}
            </button>
          ))}
        </nav>
      </div>

      {view === "list" ? (
        <div className="mt-5 grid gap-5">
          {myOpenSubs.length > 0 && scope === "mine" && (
            <section>
              <h2 className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#d8c07a]">Your tasks</h2>
              <ul className="divide-y divide-white/[0.06] border border-[#d8c07a]/25 bg-[#171232]">
                {myOpenSubs.map((todo) => {
                  const parent = data.todos.find((item) => item.id === todo.parentId);
                  return (
                    <li key={todo.id} className="flex items-center gap-3 px-3 py-3 sm:px-4">
                      <button type="button" role="checkbox" aria-checked={false} aria-label={`Done: ${todo.title}`} onClick={() => void quickToggle(todo)} className="press flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/30" />
                      <button type="button" onClick={() => setOpenId(todo.parentId)} className="min-w-0 flex-1 text-left">
                        <span className="block truncate text-sm">{todo.title}</span>
                        <span className="block truncate text-[11px] text-white/45">{parent?.title}{todo.dueAt ? ` · ${dueLabel(todo.dueAt, now)}` : ""}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {BUCKETS.filter((bucket) => bucket.id !== "done" || showDone).map((bucket) => {
            const items = top.filter((todo) => bucketOf(todo, now) === bucket.id);
            if (!items.length) return null;
            return (
              <section key={bucket.id}>
                <h2 className={`mb-2 text-[10px] font-bold uppercase tracking-[0.16em] ${bucket.id === "overdue" ? "text-[#f0a08a]" : "text-white/45"}`}>{bucket.label} · {items.length}</h2>
                <ul className="divide-y divide-white/[0.06] border border-white/10 bg-[#171232]">{items.map((todo) => <Row key={todo.id} todo={todo} />)}</ul>
              </section>
            );
          })}
          {top.filter((todo) => todo.status === "open").length === 0 && (
            <div className="border border-dashed border-white/15 px-6 py-12 text-center">
              <PiListChecks size={30} aria-hidden="true" className="mx-auto text-[#7fd0c1]" />
              <h2 className="mt-3 font-serif text-2xl">Nothing to do</h2>
              <p className="mt-1 text-sm text-white/55">Add a to-do for the next property you find, and Kaara will walk you through what it needs.</p>
            </div>
          )}
          {top.some((todo) => todo.status === "done") && (
            <button type="button" onClick={() => setShowDone(!showDone)} className="justify-self-start text-xs text-white/50 underline-offset-4 hover:underline">{showDone ? "Hide done" : `Show done (${top.filter((todo) => todo.status === "done").length})`}</button>
          )}
        </div>
      ) : (
        <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_20rem]">
          <section className="border border-white/10 bg-[#171232] p-3 sm:p-4">
            <div className="flex items-center justify-between">
              <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="press flex h-10 w-10 items-center justify-center text-white/60"><PiCaretLeft size={16} /></button>
              <h2 className="font-serif text-xl">{month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h2>
              <button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="press flex h-10 w-10 items-center justify-center text-white/60"><PiCaretRight size={16} /></button>
            </div>
            <div className="mt-2 grid grid-cols-7 text-center text-[10px] font-bold uppercase tracking-[0.1em] text-white/35">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => <span key={name} className="py-1.5">{name}</span>)}</div>
            <div className="grid grid-cols-7 gap-px bg-white/[0.06]">
              {cells.map((date) => {
                const items = dueOn(date);
                const inMonth = date.getMonth() === month.getMonth();
                const isToday = sameDay(date, now);
                const selected = day && sameDay(date, day);
                const late = items.some((todo) => todo.status === "open" && new Date(todo.dueAt!) < now);
                return (
                  <button key={date.toISOString()} type="button" onClick={() => setDay(date)} aria-label={`${date.toDateString()}, ${items.length} due`} aria-pressed={Boolean(selected)} className={`flex aspect-square min-h-11 flex-col items-center justify-start gap-1 p-1 text-xs transition-colors sm:aspect-auto sm:h-20 sm:items-start sm:p-2 ${selected ? "bg-[#2e7d6f]/30" : "bg-[#171232] hover:bg-white/[0.04]"} ${inMonth ? "" : "text-white/25"}`}>
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full tabular-nums ${isToday ? "bg-[#7fd0c1] font-bold text-[#100b28]" : ""}`}>{date.getDate()}</span>
                    {items.length > 0 && (
                      <span className="flex items-center gap-0.5">
                        {items.slice(0, 3).map((todo) => <span key={todo.id} className="h-1.5 w-1.5 rounded-full" style={{ background: todo.status === "done" ? "rgba(255,255,255,.25)" : categoryOf(todo)?.color ?? "#7fd0c1" }} />)}
                        {items.length > 3 && <span className="text-[9px] text-white/50">+{items.length - 3}</span>}
                        {late && <span className="sr-only">overdue</span>}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
          <section aria-live="polite">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl">{day ? day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }) : "Pick a day"}</h2>
              {day && <button type="button" onClick={() => { const at = new Date(day); at.setHours(10, 0, 0, 0); setEditing(draftFrom(undefined, { dueAt: new Date(at.getTime() - at.getTimezoneOffset() * 60000).toISOString().slice(0, 16) })); }} className="inline-flex min-h-10 items-center gap-1.5 px-2 text-xs text-[#7fd0c1]"><PiPlus size={13} /> Add</button>}
            </div>
            {day && (dayItems.length ? <ul className="mt-2 divide-y divide-white/[0.06] border border-white/10 bg-[#171232]">{dayItems.map((todo) => <Row key={todo.id} todo={todo} />)}</ul> : <p className="mt-2 text-sm text-white/45">Nothing due.</p>)}
          </section>
        </div>
      )}

      <button type="button" onClick={() => setEditing(draftFrom(undefined, { categoryId: categoryFilter }))} aria-label="New to-do" className="press fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#2e7d6f] text-white shadow-[0_12px_30px_-6px_rgba(46,125,111,0.7)] sm:hidden">
        <PiPlus size={24} aria-hidden="true" />
      </button>

      {open && !editing && (
        <TodoDetail
          key={open.id + JSON.stringify(open.checklist)}
          data={data}
          todo={open}
          reload={load}
          onClose={() => { setOpenId(null); if (params.get("todo")) router.replace("/admin/tasks"); }}
          onEdit={(todo) => setEditing(draftFrom(todo))}
          onAddSub={(parent) => setEditing(draftFrom(undefined, { parentId: parent.id, property: parent.propertyId ? { id: parent.propertyId, title: parent.propertyTitle ?? "" } : null }))}
        />
      )}
      {editing && <TodoEditor data={data} initial={editing} onClose={() => setEditing(null)} onSaved={(id) => { const parent = editing.parentId; setEditing(null); void load(); setOpenId(parent ?? id); }} />}
      <CategoriesSheet open={managing} onOpenChange={setManaging} categories={data.categories} onChanged={() => void load()} />
    </div>
  );
}
