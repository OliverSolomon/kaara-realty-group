"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  PiArrowRight,
  PiBuildings,
  PiCalendarBlank,
  PiCalendarCheck,
  PiCalendarDots,
  PiCaretDown,
  PiCaretLeft,
  PiCaretRight,
  PiCheck,
  PiCheckCircle,
  PiColumns,
  PiFlag,
  PiFlagFill,
  PiGearSix,
  PiKanban,
  PiListChecks,
  PiMagnifyingGlass,
  PiPlus,
  PiSun,
  PiTray,
  PiTreeStructure,
  PiUser,
  PiX,
} from "react-icons/pi";
import { AvatarStack } from "@/components/admin/Avatars";
import { CategoriesSheet, CategorySetup } from "./CategoryEditor";
import { TodoDetail, TodoEditor, draftFrom, type Draft } from "./TodoSheets";
import { api, bucketOf, checklistProgress, dueLabel, SECONDARY, type TasksData, type Todo } from "./shared";
import { parseQuickAdd, shiftTo } from "./quickAdd";
import type { TodoCategory } from "@/lib/todos";

type SmartView = "today" | "upcoming" | "anytime" | "all" | "done";
type Layout = "list" | "board" | "calendar";
type Section = { id: string; label: string; tone?: "alert"; items: Todo[]; action?: { label: string; run: () => void } };

const VIEWS: { id: SmartView; label: string; icon: typeof PiSun; hint: string }[] = [
  { id: "today", label: "Today", icon: PiSun, hint: "Overdue and due today" },
  { id: "upcoming", label: "Upcoming", icon: PiCalendarDots, hint: "Due from tomorrow" },
  { id: "anytime", label: "No date", icon: PiTray, hint: "Open, with no due date" },
  { id: "all", label: "All open", icon: PiListChecks, hint: "Everything still to do" },
  { id: "done", label: "Done", icon: PiCheckCircle, hint: "Finished in the last 30 days" },
];
const PREFS_KEY = "kaara-todos-prefs";
const DAY_MS = 86_400_000;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const rank = (todo: Todo) => (todo.priority === "high" ? 0 : todo.priority === "normal" ? 1 : 2);
/** Flagged first, then the soonest due, then the oldest. */
const byUrgency = (a: Todo, b: Todo) => rank(a) - rank(b) || (a.dueAt ? Date.parse(a.dueAt) : Infinity) - (b.dueAt ? Date.parse(b.dueAt) : Infinity) || Date.parse(a.createdAt) - Date.parse(b.createdAt);

function readPrefs(): { layout?: Layout; view?: SmartView; scope?: "mine" | "all"; collapsed?: string[] } {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
  } catch {
    return {};
  }
}

/**
 * To-dos, arranged the way task apps people already know work:
 * - Smart views down the side (Today, Upcoming, No date, All open, Done) with live counts.
 * - One-line quick add that reads dates, people, tags, priority and category as you type.
 * - Rows finish with one click (with Undo), and reschedule or flag from the row without opening anything.
 * - The same to-dos as a list, a board by category, or a month calendar.
 */
export default function TasksApp({ suggestions }: { suggestions: Omit<TodoCategory, "id" | "sort">[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [data, setData] = useState<TasksData | null>(null);
  const [layout, setLayout] = useState<Layout>("list");
  const [view, setView] = useState<SmartView>("today");
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Draft | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [month, setMonth] = useState(() => { const date = new Date(); return new Date(date.getFullYear(), date.getMonth(), 1); });
  const [day, setDay] = useState<Date | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [finishing, setFinishing] = useState<string[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/todos", { cache: "no-store" });
    if (response.ok) setData(await response.json());
  }, []);

  useEffect(() => {
    const prefs = readPrefs();
    const timer = setTimeout(() => {
      if (prefs.layout) setLayout(prefs.layout);
      if (prefs.view) setView(prefs.view);
      if (prefs.scope) setScope(prefs.scope);
      if (prefs.collapsed) setCollapsed(prefs.collapsed);
      setNow(new Date());
      void load();
    }, 0);
    const tick = setInterval(() => setNow(new Date()), 60_000);
    return () => { clearTimeout(timer); clearInterval(tick); };
  }, [load]);

  const savePrefs = useCallback((patch: Partial<ReturnType<typeof readPrefs>>) => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch }));
    } catch {}
  }, []);

  // Deep links from notifications: /admin/tasks?todo=<id>, and ?new=1 from the bottom bar.
  useEffect(() => {
    const id = params.get("todo");
    if (id) { const timer = setTimeout(() => setOpenId(id), 0); return () => clearTimeout(timer); }
    if (params.get("new") === "1" && data) { const timer = setTimeout(() => { if (addRef.current) addRef.current.focus(); else setEditing(draftFrom()); router.replace("/admin/tasks"); }, 0); return () => clearTimeout(timer); }
  }, [params, data, router]);

  // N or Q: add a to-do. /: search. Only when not typing somewhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.metaKey || event.ctrlKey || event.altKey || target?.closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      if (event.key === "n" || event.key === "q") { event.preventDefault(); addRef.current?.focus(); }
      else if (event.key === "/") { event.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const mine = useCallback((todo: Todo) => !data || todo.createdBy === data.me || todo.assignees.includes(data.me) || todo.partial, [data]);
  const term = search.trim().toLowerCase();
  const base = useMemo(
    () =>
      (data?.todos ?? []).filter(
        (todo) =>
          !todo.parentId &&
          (scope === "all" || mine(todo)) &&
          (!categoryFilter || todo.categoryId === categoryFilter) &&
          (!term || `${todo.title} ${todo.notes} ${todo.tags.join(" ")} ${todo.propertyTitle ?? ""} ${todo.kind ?? ""}`.toLowerCase().includes(term))
      ),
    [data, scope, mine, categoryFilter, term]
  );
  const myOpenSubs = useMemo(() => (data?.todos ?? []).filter((todo) => todo.parentId && todo.status === "open" && todo.assignees.includes(data?.me ?? "")), [data]);

  if (!data || !now) {
    return (
      <div className="grid gap-3 lg:grid-cols-[13rem_1fr]" aria-hidden="true">
        <div className="hidden h-64 animate-pulse bg-white/[0.04] lg:block" />
        <div className="grid gap-2">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-16 animate-pulse bg-white/[0.04]" />)}</div>
      </div>
    );
  }

  if (data.categories.length < 2 && data.canManage) {
    return <CategorySetup suggestions={suggestions.slice(data.categories.length).map((item) => ({ ...item, checklist: item.checklist.map((entry) => ({ ...entry })) }))} onDone={() => void load()} />;
  }

  const isManager = data.canManage;
  const today0 = startOfDay(now).getTime();
  const isOpen = (todo: Todo) => todo.status === "open" || finishing.includes(todo.id);
  const openTodos = base.filter(isOpen);
  const inView: Record<SmartView, (todo: Todo) => boolean> = {
    today: (todo) => isOpen(todo) && Boolean(todo.dueAt) && Date.parse(todo.dueAt!) < today0 + DAY_MS,
    upcoming: (todo) => isOpen(todo) && Boolean(todo.dueAt) && Date.parse(todo.dueAt!) >= today0 + DAY_MS,
    anytime: (todo) => isOpen(todo) && !todo.dueAt,
    all: isOpen,
    done: (todo) => todo.status === "done" && !finishing.includes(todo.id) && (!todo.completedAt || Date.parse(todo.completedAt) > today0 - 30 * DAY_MS),
  };
  const counts = Object.fromEntries(VIEWS.map((item) => [item.id, base.filter(inView[item.id]).length])) as Record<SmartView, number>;
  const overdueCount = openTodos.filter((todo) => bucketOf(todo, now) === "overdue").length;
  const doneToday = base.filter((todo) => todo.status === "done" && todo.completedAt && Date.parse(todo.completedAt) >= today0).length;
  const todayTotal = counts.today + doneToday;

  const open = data.todos.find((todo) => todo.id === openId) ?? null;
  const categoryOf = (todo: Todo) => data.categories.find((item) => item.id === todo.categoryId);
  const people = (emails: string[]) => emails.map((email) => data.people.find((person) => person.email === email) ?? { email, name: email.split("@")[0] });

  function patchLocal(id: string, change: Partial<Todo>) {
    setData((current) => (current ? { ...current, todos: current.todos.map((todo) => (todo.id === id ? { ...todo, ...change } : todo)) } : current));
  }

  /** Saves a change to one to-do. The API replaces the whole to-do, so every other field is sent as it is. */
  async function update(todo: Todo, change: Partial<Pick<Todo, "dueAt" | "priority">>, message?: string) {
    const before = { dueAt: todo.dueAt, priority: todo.priority };
    patchLocal(todo.id, change);
    try {
      const next = { ...todo, ...change };
      await api({ op: "save", id: todo.id, title: next.title, notes: next.notes, categoryId: next.categoryId, kind: next.kind, priority: next.priority, dueAt: next.dueAt, tags: next.tags, propertyId: next.propertyId, propertyTitle: next.propertyTitle, dealRef: next.dealRef, assignees: next.assignees });
      if (message) toast.success(message, { action: { label: "Undo", onClick: () => void update(next, before) } });
    } catch (error) {
      patchLocal(todo.id, before);
      toast.error(error instanceof Error ? error.message : "That did not work.");
    }
  }

  async function toggleDone(todo: Todo) {
    if (todo.status === "done") {
      patchLocal(todo.id, { status: "open", completedAt: null });
      try { await api({ op: "status", id: todo.id, status: "open" }); } catch (error) { toast.error(error instanceof Error ? error.message : "That did not work."); }
      return void load();
    }
    // The tick shows for a moment before the row leaves the list.
    setFinishing((ids) => [...ids, todo.id]);
    patchLocal(todo.id, { status: "done", completedAt: new Date().toISOString() });
    try {
      await api({ op: "status", id: todo.id, status: "done" });
      toast.success(`Done: ${todo.title}`, { action: { label: "Undo", onClick: () => { patchLocal(todo.id, { status: "open", completedAt: null }); void api({ op: "status", id: todo.id, status: "open" }).then(load); } } });
    } catch (error) {
      patchLocal(todo.id, { status: "open", completedAt: null });
      toast.error(error instanceof Error ? error.message : "That did not work.");
    } finally {
      setTimeout(() => setFinishing((ids) => ids.filter((id) => id !== todo.id)), 650);
    }
  }

  async function moveOverdueToToday(items: Todo[]) {
    const movable = items.filter((todo) => !todo.partial);
    await Promise.all(movable.map((todo) => update(todo, { dueAt: shiftTo("today", todo.dueAt, now!) })));
    toast.success(`${movable.length} moved to today`);
  }

  function toggleSection(id: string) {
    setCollapsed((list) => {
      const next = list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
      savePrefs({ collapsed: next });
      return next;
    });
  }

  // Sections for the chosen view.
  const items = base.filter(inView[view]);
  const sections: Section[] = [];
  if (view === "today") {
    const overdue = items.filter((todo) => bucketOf(todo, now) === "overdue").sort(byUrgency);
    const due = items.filter((todo) => bucketOf(todo, now) !== "overdue").sort(byUrgency);
    sections.push({ id: "overdue", label: "Overdue", tone: "alert", items: overdue, action: overdue.length > 1 ? { label: "Move all to today", run: () => void moveOverdueToToday(overdue) } : undefined });
    sections.push({ id: "today", label: "Today", items: due });
  } else if (view === "upcoming") {
    const byDay = new Map<string, Todo[]>();
    for (const todo of items.sort(byUrgency).sort((a, b) => Date.parse(a.dueAt!) - Date.parse(b.dueAt!))) {
      const due = new Date(todo.dueAt!);
      const days = Math.round((startOfDay(due).getTime() - today0) / DAY_MS);
      const key = days < 14 ? startOfDay(due).toISOString() : `${due.getFullYear()}-${due.getMonth()}`;
      byDay.set(key, [...(byDay.get(key) ?? []), todo]);
    }
    for (const [key, list] of byDay) {
      const first = new Date(list[0].dueAt!);
      const days = Math.round((startOfDay(first).getTime() - today0) / DAY_MS);
      const label = key.includes("T") ? (days === 1 ? `Tomorrow · ${first.toLocaleDateString("en-GB", { weekday: "long" })}` : first.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" })) : first.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
      sections.push({ id: `up-${key}`, label, items: list.sort(byUrgency) });
    }
  } else if (view === "anytime") {
    sections.push({ id: "anytime", label: "No date", items: items.sort(byUrgency) });
  } else if (view === "all") {
    const labels: [ReturnType<typeof bucketOf>, string][] = [["overdue", "Overdue"], ["today", "Today"], ["week", "Next 7 days"], ["later", "Later"], ["none", "No date"]];
    for (const [id, label] of labels) sections.push({ id: `all-${id}`, label, tone: id === "overdue" ? "alert" : undefined, items: items.filter((todo) => (finishing.includes(todo.id) ? bucketOf({ ...todo, status: "open" }, now) : bucketOf(todo, now)) === id).sort(byUrgency) });
  } else {
    const sorted = items.sort((a, b) => Date.parse(b.completedAt ?? b.createdAt) - Date.parse(a.completedAt ?? a.createdAt));
    const when = (todo: Todo) => {
      const at = Date.parse(todo.completedAt ?? todo.createdAt);
      return at >= today0 ? "Today" : at >= today0 - DAY_MS ? "Yesterday" : at >= today0 - 7 * DAY_MS ? "Earlier this week" : "Earlier";
    };
    for (const label of ["Today", "Yesterday", "Earlier this week", "Earlier"]) sections.push({ id: `done-${label}`, label, items: sorted.filter((todo) => when(todo) === label) });
  }
  const visibleSections = sections.filter((section) => section.items.length);

  const Row = ({ todo, compact = false }: { todo: Todo; compact?: boolean }) => {
    const category = categoryOf(todo);
    const progress = checklistProgress(todo, category);
    const subs = data.todos.filter((item) => item.parentId === todo.id);
    const done = todo.status === "done";
    const overdue = !done && todo.dueAt && new Date(todo.dueAt) < now;
    const leaving = finishing.includes(todo.id);
    const editable = !todo.partial;
    const ring = todo.priority === "high" ? "border-[#f0a08a] bg-[#f0a08a]/[0.08]" : todo.priority === "low" ? "border-white/20" : "border-white/35";
    return (
      <li className={`group relative flex items-start gap-3 px-3 py-3 transition-all duration-500 sm:px-4 ${leaving ? "bg-[#2e7d6f]/15 opacity-60" : "hover:bg-white/[0.025]"}`}>
        <button type="button" role="checkbox" aria-checked={done} aria-label={`${done ? "Not done" : "Done"}: ${todo.title}`} disabled={todo.partial} onClick={() => void toggleDone(todo)} className={`press mt-0.5 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 transition-colors ${done ? "border-[#4f9d8f] bg-[#2e7d6f] text-[#f4faf8]" : `${ring} hover:border-[#7fd0c1] hover:text-[#7fd0c1]`} disabled:opacity-40`}>
          <PiCheck size={12} className={done ? "" : "opacity-0 group-hover:opacity-70"} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => setOpenId(todo.id)} className="min-w-0 flex-1 text-left">
          <span className={`block text-[15px] leading-snug transition-colors ${done ? "text-white/45 line-through decoration-white/30" : "text-white"}`}>{todo.title}</span>
          {!compact && todo.notes && !done && <span className="mt-0.5 block truncate text-xs text-white/55">{todo.notes}</span>}
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/55">
            {todo.dueAt && (
              <span className={`inline-flex items-center gap-1 ${overdue ? "font-medium text-[#f0a08a]" : bucketOf(todo, now) === "today" ? "text-[#7fd0c1]" : ""}`}>
                <PiCalendarBlank size={12} aria-hidden="true" />{dueLabel(todo.dueAt, now)}
              </span>
            )}
            {category && <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: category.color }} />{category.name}{todo.kind ? ` · ${todo.kind}` : ""}</span>}
            {todo.propertyTitle && <span className="inline-flex max-w-[14rem] items-center gap-1 truncate"><PiBuildings size={12} aria-hidden="true" />{todo.propertyTitle}</span>}
            {progress.required > 0 && (
              <span className={`inline-flex items-center gap-1.5 ${progress.ready ? "text-[#7fd0c1]" : ""}`} title="Required checklist items">
                <span className="relative h-1.5 w-10 overflow-hidden rounded-full bg-white/10"><span className="absolute inset-y-0 left-0 rounded-full bg-current" style={{ width: `${(progress.done / progress.required) * 100}%` }} /></span>
                {progress.done}/{progress.required}
              </span>
            )}
            {subs.length > 0 && <span className="inline-flex items-center gap-1"><PiTreeStructure size={12} aria-hidden="true" />{subs.filter((item) => item.status === "done").length}/{subs.length}</span>}
            {todo.tags.slice(0, 3).map((tag) => <span key={tag} className="text-[#7fd0c1]/85">#{tag}</span>)}
          </span>
        </button>
        {editable && !done && (
          <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
            <DateMenu todo={todo} now={now} onPick={(dueAt, label) => void update(todo, { dueAt }, label)} />
            <button type="button" aria-label={todo.priority === "high" ? "Remove flag" : "Flag as high priority"} aria-pressed={todo.priority === "high"} title={todo.priority === "high" ? "Remove flag" : "Flag"} onClick={() => void update(todo, { priority: todo.priority === "high" ? "normal" : "high" })} className={`flex h-9 w-9 items-center justify-center hover:bg-white/[0.06] ${todo.priority === "high" ? "text-[#f0a08a]" : "text-white/55"}`}>
              {todo.priority === "high" ? <PiFlagFill size={16} /> : <PiFlag size={16} />}
            </button>
          </div>
        )}
        {todo.priority === "high" && (!editable || done) && <PiFlagFill size={14} className="mt-1 shrink-0 text-[#f0a08a]" aria-label="High priority" />}
        {todo.assignees.length > 0 && <AvatarStack label={`Assigned to ${people(todo.assignees).map((person) => person.name).join(", ")}`} people={people(todo.assignees)} max={3} size={24} />}
      </li>
    );
  };

  // Calendar grid: weeks starting Monday.
  const offset = (new Date(month).getDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, index) => new Date(month.getFullYear(), month.getMonth(), index - offset + 1));
  const dueOn = (date: Date) => base.filter((todo) => todo.dueAt && sameDay(new Date(todo.dueAt), date));
  const dayItems = day ? dueOn(day).sort(byUrgency) : [];
  const activeView = VIEWS.find((item) => item.id === view)!;

  return (
    <div className="max-w-6xl pb-24 sm:pb-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <ProgressRing done={doneToday} total={todayTotal} />
          <div>
            <h1 className="font-serif text-3xl">To-dos</h1>
            <p className="mt-0.5 text-sm text-white/65">
              {todayTotal === 0 ? "Nothing due today." : doneToday === todayTotal ? "Today is done. Nice work." : `${doneToday} of ${todayTotal} done today`}
              {overdueCount > 0 && <span className="text-[#f0a08a]"> · {overdueCount} overdue</span>}
              {myOpenSubs.length > 0 && ` · ${myOpenSubs.length} task${myOpenSubs.length === 1 ? "" : "s"} for you`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-h-10 min-w-44 items-center gap-2 border border-white/15 px-3 focus-within:border-[#4f9d8f]">
            <PiMagnifyingGlass size={15} className="text-white/55" aria-hidden="true" />
            <input ref={searchRef} value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") { setSearch(""); event.currentTarget.blur(); } }} placeholder="Search" aria-label="Search to-dos" className="focus-inside w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-white/40" />
            {search ? <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="text-white/55"><PiX size={13} /></button> : <kbd className="hidden border border-white/15 px-1 text-[10px] text-white/55 sm:inline">/</kbd>}
          </label>
          <div className="flex border border-white/15" role="group" aria-label="Layout">
            {([["list", "List", PiListChecks], ["board", "Board", PiKanban], ["calendar", "Calendar", PiCalendarBlank]] as const).map(([id, label, Icon]) => (
              <button key={id} type="button" aria-pressed={layout === id} title={label} onClick={() => { setLayout(id); savePrefs({ layout: id }); }} className={`inline-flex min-h-10 items-center gap-1.5 px-3 text-xs ${layout === id ? "bg-[#2e7d6f] text-[#f4faf8]" : "text-white/65 hover:bg-white/[0.04]"}`}>
                <Icon size={15} aria-hidden="true" /><span className="hidden md:inline">{label}</span>
              </button>
            ))}
          </div>
          {isManager && <button type="button" onClick={() => setManaging(true)} aria-label="Categories and checklists" title="Categories and checklists" className="press flex h-10 w-10 items-center justify-center border border-white/15 text-white/70"><PiGearSix size={18} /></button>}
        </div>
      </header>

      <div className="mt-5 grid gap-5 lg:grid-cols-[13.5rem_minmax(0,1fr)]">
        {/* Smart views: a column on wide screens, a scrolling row on phones. */}
        <aside className="min-w-0">
          <nav aria-label="To-do views" className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 lg:mx-0 lg:grid lg:gap-0.5 lg:overflow-visible lg:px-0">
            {VIEWS.map(({ id, label, icon: Icon, hint }) => {
              const active = view === id && layout !== "calendar";
              const count = counts[id];
              return (
                <button key={id} type="button" aria-current={active ? "page" : undefined} title={hint} onClick={() => { setView(id); savePrefs({ view: id }); if (layout === "calendar") setLayout("list"); }} className={`flex min-h-10 shrink-0 items-center gap-2.5 border px-3 text-sm lg:border-transparent ${active ? "border-[#4f9d8f] bg-[#2e7d6f]/30 text-white" : "border-white/12 text-white/80 hover:bg-white/[0.04]"}`}>
                  <Icon size={17} aria-hidden="true" className={active ? "text-[#7fd0c1]" : id === "today" && overdueCount ? "text-[#f0a08a]" : "text-[#7fd0c1]/70"} />
                  {label}
                  {count > 0 && id !== "done" && <span className={`ml-auto min-w-5 rounded-full px-1.5 text-center text-[11px] tabular-nums leading-5 ${id === "today" && overdueCount ? "bg-[#f0a08a] text-[#100b28]" : "bg-white/10"}`}>{count}</span>}
                </button>
              );
            })}
          </nav>

          <div className="mt-4 hidden lg:block">
            <p className="mb-1 px-3 text-xs font-semibold text-white/55">Whose</p>
            <div className="mb-4 grid grid-cols-2 border border-white/12 p-0.5" role="group" aria-label="Whose to-dos">
              {(["mine", "all"] as const).map((id) => (
                <button key={id} type="button" aria-pressed={scope === id} onClick={() => { setScope(id); savePrefs({ scope: id }); }} className={`inline-flex min-h-8 items-center justify-center gap-1 text-xs ${scope === id ? "bg-white/10 font-medium text-white" : "text-white/55"}`}>
                  {id === "mine" ? <><PiUser size={12} aria-hidden="true" /> Mine</> : "All I can see"}
                </button>
              ))}
            </div>
            {data.categories.length > 0 && (
              <>
                <p className="mb-1 px-3 text-xs font-semibold text-white/55">Categories</p>
                <div className="grid gap-0.5">
                  {data.categories.map((category) => {
                    const on = categoryFilter === category.id;
                    const count = openTodos.filter((todo) => todo.categoryId === category.id).length;
                    return (
                      <button key={category.id} type="button" aria-pressed={on} onClick={() => setCategoryFilter(on ? null : category.id)} className={`flex min-h-9 items-center gap-2.5 px-3 text-sm ${on ? "bg-white/[0.08] font-medium text-white" : "text-white/70 hover:bg-white/[0.04]"}`}>
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: category.color }} />
                        <span className="truncate">{category.name}</span>
                        <span className="ml-auto text-xs tabular-nums text-white/55">{count || ""}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            <p className="mt-6 px-3 text-[11px] leading-relaxed text-white/55">
              <kbd className="border border-white/15 px-1">N</kbd> new to-do · <kbd className="border border-white/15 px-1">/</kbd> search
            </p>
          </div>

          {/* Phones: whose and category as a compact row. */}
          <div className="no-scrollbar -mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4 lg:hidden">
            {(["mine", "all"] as const).map((id) => (
              <button key={id} type="button" aria-pressed={scope === id} onClick={() => { setScope(id); savePrefs({ scope: id }); }} className={`min-h-9 shrink-0 border px-3 text-xs ${scope === id ? "border-white/60 bg-white/[0.06] text-white" : "border-white/12 text-white/65"}`}>{id === "mine" ? "Mine" : "All I can see"}</button>
            ))}
            {data.categories.map((category) => (
              <button key={category.id} type="button" aria-pressed={categoryFilter === category.id} onClick={() => setCategoryFilter(categoryFilter === category.id ? null : category.id)} className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 border px-3 text-xs ${categoryFilter === category.id ? "border-white/60 bg-white/[0.06] text-white" : "border-white/12 text-white/65"}`}>
                <span className="h-2 w-2 rounded-full" style={{ background: category.color }} />{category.name}
              </button>
            ))}
          </div>
        </aside>

        <div className="min-w-0">
          {layout !== "calendar" && (
            <QuickAdd
              inputRef={addRef}
              data={data}
              now={now}
              defaults={{ categoryId: categoryFilter, dueToday: view === "today" }}
              onAdded={() => void load()}
              onMore={(draft) => setEditing(draft)}
            />
          )}

          {layout === "list" && (
            <div className="mt-4 grid gap-4">
              {myOpenSubs.length > 0 && scope === "mine" && view !== "done" && !term && (
                <section>
                  <SectionHead label="Tasks given to you" count={myOpenSubs.length} collapsed={collapsed.includes("subs")} onToggle={() => toggleSection("subs")} />
                  {!collapsed.includes("subs") && (
                    <ul className="divide-y divide-white/[0.06] border border-[#d8c07a]/25 bg-[#171232]">
                      {myOpenSubs.map((todo) => {
                        const parent = data.todos.find((item) => item.id === todo.parentId);
                        return (
                          <li key={todo.id} className="group flex items-center gap-3 px-3 py-3 sm:px-4">
                            <button type="button" role="checkbox" aria-checked={false} aria-label={`Done: ${todo.title}`} onClick={() => void toggleDone(todo)} className="press flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-2 border-white/35 hover:border-[#7fd0c1] hover:text-[#7fd0c1]"><PiCheck size={12} className="opacity-0 group-hover:opacity-70" /></button>
                            <button type="button" onClick={() => setOpenId(todo.parentId)} className="min-w-0 flex-1 text-left">
                              <span className="block truncate text-[15px]">{todo.title}</span>
                              <span className="block truncate text-xs text-white/55">On “{parent?.title}”{todo.dueAt ? ` · ${dueLabel(todo.dueAt, now)}` : ""}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              )}
              {visibleSections.map((section) => (
                <section key={section.id}>
                  <SectionHead label={section.label} count={section.items.length} tone={section.tone} collapsed={collapsed.includes(section.id)} onToggle={() => toggleSection(section.id)} action={section.action} />
                  {!collapsed.includes(section.id) && <ul className="divide-y divide-white/[0.06] border border-white/10 bg-[#171232]">{section.items.map((todo) => <Row key={todo.id} todo={todo} />)}</ul>}
                </section>
              ))}
              {!visibleSections.length && <EmptyState view={view} searching={Boolean(term)} onAdd={() => addRef.current?.focus()} onShow={(next) => { setView(next); savePrefs({ view: next }); }} counts={counts} />}
            </div>
          )}

          {layout === "board" && (
            <div className="no-scrollbar -mx-4 mt-4 flex gap-3 overflow-x-auto px-4 pb-2 lg:mx-0 lg:px-0">
              {[...data.categories, null].map((category) => {
                const list = items.filter((todo) => (category ? todo.categoryId === category.id : !todo.categoryId || !data.categories.some((item) => item.id === todo.categoryId))).sort(byUrgency);
                if (!category && !list.length) return null;
                return (
                  <section key={category?.id ?? "none"} className="flex w-72 shrink-0 flex-col border border-white/10 bg-[#120e2a]">
                    <header className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: category?.color ?? "#8a86a0" }} />
                      <span role="heading" aria-level={2} className="truncate text-xs font-semibold">{category?.name ?? "No category"}</span>
                      <span className="ml-auto text-xs tabular-nums text-white/55">{list.length}</span>
                    </header>
                    <ul className="grid max-h-[65vh] content-start gap-2 overflow-y-auto p-2">
                      {list.map((todo) => <BoardCard key={todo.id} todo={todo} now={now} category={category ?? undefined} people={people(todo.assignees)} subs={data.todos.filter((item) => item.parentId === todo.id)} finishing={finishing.includes(todo.id)} onOpen={() => setOpenId(todo.id)} onToggle={() => void toggleDone(todo)} />)}
                      {!list.length && <li className="px-2 py-6 text-center text-xs text-white/55">Nothing here</li>}
                    </ul>
                    {category && view !== "done" && (
                      <button type="button" onClick={() => setEditing(draftFrom(undefined, { categoryId: category.id }))} className="flex min-h-10 items-center gap-1.5 border-t border-white/10 px-3 text-xs text-white/70 hover:bg-white/[0.04]"><PiPlus size={13} aria-hidden="true" /> Add to {category.name}</button>
                    )}
                  </section>
                );
              })}
            </div>
          )}

          {layout === "calendar" && (
            <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_20rem]">
              <section className="border border-white/10 bg-[#171232] p-3 sm:p-4">
                <div className="flex items-center justify-between">
                  <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="press flex h-10 w-10 items-center justify-center text-white/60"><PiCaretLeft size={16} /></button>
                  <div className="flex items-center gap-2">
                    <h2 className="font-serif text-xl">{month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h2>
                    <button type="button" onClick={() => { const date = new Date(); setMonth(new Date(date.getFullYear(), date.getMonth(), 1)); setDay(startOfDay(date)); }} className="border border-white/15 px-2 py-0.5 text-xs">Today</button>
                  </div>
                  <button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="press flex h-10 w-10 items-center justify-center text-white/60"><PiCaretRight size={16} /></button>
                </div>
                <div className="mt-2 grid grid-cols-7 text-center text-xs font-semibold text-white/55">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => <span key={name} className="py-1.5">{name}</span>)}</div>
                <div className="grid grid-cols-7 gap-px bg-white/[0.06]">
                  {cells.map((date) => {
                    const list = dueOn(date);
                    const inMonth = date.getMonth() === month.getMonth();
                    const isToday = sameDay(date, now);
                    const selected = day && sameDay(date, day);
                    const late = list.some((todo) => todo.status === "open" && new Date(todo.dueAt!) < now);
                    return (
                      <button key={date.toISOString()} type="button" onClick={() => setDay(date)} aria-label={`${date.toDateString()}, ${list.length} due${late ? ", some overdue" : ""}`} aria-pressed={Boolean(selected)} className={`flex min-h-12 flex-col items-center gap-1 p-1 text-left text-xs sm:h-24 sm:items-stretch sm:p-1.5 ${selected ? "bg-[#2e7d6f]/30" : "bg-[#171232] hover:bg-white/[0.04]"} ${inMonth ? "" : "text-white/30"}`}>
                        <span className={`flex h-6 w-6 items-center justify-center self-center rounded-full tabular-nums sm:self-start ${isToday ? "bg-[#7fd0c1] font-bold text-[#100b28]" : ""}`}>{date.getDate()}</span>
                        <span className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                          {list.slice(0, 2).map((todo) => (
                            <span key={todo.id} className={`truncate px-1 py-px text-[11px] leading-4 ${todo.status === "done" ? "text-white/40 line-through" : todo.status === "open" && new Date(todo.dueAt!) < now ? "text-[#f0a08a]" : "text-white"}`} style={{ background: todo.status === "done" ? "transparent" : `${categoryOf(todo)?.color ?? "#4f9d8f"}33` }}>{todo.title}</span>
                          ))}
                          {list.length > 2 && <span className="px-1 text-[10px] text-white/55">+{list.length - 2} more</span>}
                        </span>
                        {list.length > 0 && <span className="flex gap-0.5 sm:hidden">{list.slice(0, 3).map((todo) => <span key={todo.id} className="h-1.5 w-1.5 rounded-full" style={{ background: todo.status === "done" ? "rgba(255,255,255,.25)" : categoryOf(todo)?.color ?? "#7fd0c1" }} />)}</span>}
                      </button>
                    );
                  })}
                </div>
              </section>
              <section aria-live="polite">
                <div className="flex items-center justify-between">
                  <h2 className="font-serif text-xl">{day ? day.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }) : "Pick a day"}</h2>
                  {day && <button type="button" onClick={() => { const at = new Date(day); at.setHours(17, 0, 0, 0); setEditing(draftFrom(undefined, { dueAt: new Date(at.getTime() - at.getTimezoneOffset() * 60000).toISOString().slice(0, 16) })); }} className="inline-flex min-h-10 items-center gap-1.5 px-2 text-sm text-[#7fd0c1]"><PiPlus size={14} /> Add</button>}
                </div>
                {day && (dayItems.length ? <ul className="mt-2 divide-y divide-white/[0.06] border border-white/10 bg-[#171232]">{dayItems.map((todo) => <Row key={todo.id} todo={todo} compact />)}</ul> : <p className="mt-2 text-sm text-white/55">Nothing due.</p>)}
              </section>
            </div>
          )}
          {layout !== "calendar" && visibleSections.length > 0 && <p className="mt-3 text-xs text-white/55">{activeView.hint}{term ? ` · matching “${search.trim()}”` : ""}</p>}
        </div>
      </div>

      <button type="button" onClick={() => setEditing(draftFrom(undefined, { categoryId: categoryFilter }))} aria-label="New to-do" className="press fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#2e7d6f] text-[#f4faf8] shadow-[0_12px_30px_-6px_rgba(46,125,111,0.7)] sm:hidden">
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
      {isManager && <CategoriesSheet open={managing} onOpenChange={setManaging} categories={data.categories} templates={data.templates ?? []} onChanged={() => void load()} />}
    </div>
  );
}

function SectionHead({ label, count, tone, collapsed, onToggle, action }: { label: string; count: number; tone?: "alert"; collapsed: boolean; onToggle: () => void; action?: { label: string; run: () => void } }) {
  return (
    <div className="mb-1.5 flex items-center justify-between gap-2">
      <button type="button" aria-expanded={!collapsed} onClick={onToggle} className={`inline-flex min-h-8 items-center gap-1.5 text-sm font-semibold ${tone === "alert" ? "text-[#f0a08a]" : "text-white"}`}>
        <PiCaretDown size={13} aria-hidden="true" className={`transition-transform ${collapsed ? "-rotate-90" : ""}`} />
        {label}
        <span className="font-normal text-white/55">{count}</span>
      </button>
      {action && !collapsed && <button type="button" onClick={action.run} className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-[#7fd0c1] hover:underline"><PiCalendarCheck size={14} aria-hidden="true" /> {action.label}</button>}
    </div>
  );
}

/** Today's progress: finished today out of everything that was due today (including what is already done). */
function ProgressRing({ done, total }: { done: number; total: number }) {
  const ratio = total ? done / total : 0;
  const r = 20;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-14 w-14 shrink-0" role="img" aria-label={total ? `${done} of ${total} done today` : "Nothing due today"}>
      <svg viewBox="0 0 48 48" className="h-14 w-14 -rotate-90">
        <circle cx="24" cy="24" r={r} fill="none" stroke="#ffffff" strokeOpacity="0.1" strokeWidth="4" />
        <circle cx="24" cy="24" r={r} fill="none" stroke={ratio === 1 ? "#7fd0c1" : "#4f9d8f"} strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - ratio)} className="transition-[stroke-dashoffset] duration-700" />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold tabular-nums">{total ? `${Math.round(ratio * 100)}%` : <PiSun size={18} className="text-[#7fd0c1]" />}</span>
    </div>
  );
}

/** Reschedule from the row: today, tomorrow, the weekend, next week, a date of choice, or no date. */
function DateMenu({ todo, now, onPick }: { todo: Todo; now: Date; onPick: (dueAt: string | null, label: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const esc = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  const pick = (target: Parameters<typeof shiftTo>[0], label: string) => { setOpen(false); onPick(shiftTo(target, todo.dueAt, now), label); };
  return (
    <div ref={box} className="relative">
      <button type="button" aria-label="Change due date" aria-expanded={open} title="Reschedule" onClick={() => setOpen(!open)} className="flex h-9 w-9 items-center justify-center text-white/55 hover:bg-white/[0.06]"><PiCalendarBlank size={16} /></button>
      {open && (
        <div role="menu" className="absolute right-0 top-10 z-20 w-52 border border-white/12 bg-[#1d1740] py-1 text-sm shadow-[0_16px_40px_-12px_rgba(0,0,0,0.6)]">
          {([["today", "Today", PiSun], ["tomorrow", "Tomorrow", PiArrowRight], ["weekend", "This weekend", PiCalendarDots], ["nextweek", "Next week", PiColumns]] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" role="menuitem" onClick={() => pick(id, `Moved to ${label.toLowerCase()}`)} className="flex min-h-9 w-full items-center gap-2.5 px-3 text-left hover:bg-white/[0.06]">
              <Icon size={15} className="text-[#7fd0c1]" aria-hidden="true" />{label}
              <span className="ml-auto text-xs text-white/55">{new Date(shiftTo(id, todo.dueAt, now)).toLocaleDateString("en-GB", { weekday: "short" })}</span>
            </button>
          ))}
          <label className="flex min-h-9 w-full cursor-pointer items-center gap-2.5 px-3 hover:bg-white/[0.06]">
            <PiCalendarBlank size={15} className="text-[#7fd0c1]" aria-hidden="true" />Pick a date…
            <input
              type="date"
              className="sr-only"
              onClick={(event) => (event.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
              onChange={(event) => {
                if (!event.target.value) return;
                const [y, m, d] = event.target.value.split("-").map(Number);
                const from = todo.dueAt ? new Date(todo.dueAt) : null;
                setOpen(false);
                onPick(new Date(y, m - 1, d, from?.getHours() ?? 17, from?.getMinutes() ?? 0).toISOString(), "Rescheduled");
              }}
            />
          </label>
          {todo.dueAt && <button type="button" role="menuitem" onClick={() => { setOpen(false); onPick(null, "Date removed"); }} className="flex min-h-9 w-full items-center gap-2.5 border-t border-white/10 px-3 text-left text-[#f0a08a] hover:bg-white/[0.06]"><PiX size={15} aria-hidden="true" />No date</button>}
        </div>
      )}
    </div>
  );
}

function BoardCard({ todo, now, category, people, subs, finishing, onOpen, onToggle }: { todo: Todo; now: Date; category?: TodoCategory; people: { email: string; name: string }[]; subs: Todo[]; finishing: boolean; onOpen: () => void; onToggle: () => void }) {
  const progress = checklistProgress(todo, category);
  const done = todo.status === "done";
  const overdue = !done && todo.dueAt && new Date(todo.dueAt) < now;
  return (
    <li className={`group border bg-[#171232] p-3 transition-all duration-500 ${finishing ? "opacity-60" : ""} ${todo.priority === "high" && !done ? "border-l-2 border-white/10 border-l-[#f0a08a]" : "border-white/10"}`}>
      <div className="flex items-start gap-2">
        {!todo.partial && (
          <button type="button" role="checkbox" aria-checked={done} aria-label={`Done: ${todo.title}`} onClick={onToggle} className={`press mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${done ? "border-[#4f9d8f] bg-[#2e7d6f] text-[#f4faf8]" : "border-white/35 hover:border-[#7fd0c1]"}`}>{done && <PiCheck size={11} />}</button>
        )}
        <button type="button" onClick={onOpen} className={`min-w-0 flex-1 text-left text-sm leading-snug ${done ? "text-white/45 line-through" : ""}`}>{todo.title}</button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-white/55">
        {todo.dueAt && <span className={overdue ? "font-medium text-[#f0a08a]" : ""}>{dueLabel(todo.dueAt, now)}</span>}
        {todo.kind && <span>{todo.kind}</span>}
        {progress.required > 0 && <span className={progress.ready ? "text-[#7fd0c1]" : ""}>{progress.done}/{progress.required} checklist</span>}
        {subs.length > 0 && <span>{subs.filter((item) => item.status === "done").length}/{subs.length} tasks</span>}
        {people.length > 0 && <span className="ml-auto"><AvatarStack label={`Assigned to ${people.map((person) => person.name).join(", ")}`} people={people} max={3} size={20} /></span>}
      </div>
      {todo.propertyTitle && <p className="mt-1.5 flex items-center gap-1 truncate text-xs text-white/70"><PiBuildings size={12} aria-hidden="true" />{todo.propertyTitle}</p>}
    </li>
  );
}

function EmptyState({ view, searching, onAdd, onShow, counts }: { view: SmartView; searching: boolean; onAdd: () => void; onShow: (view: SmartView) => void; counts: Record<SmartView, number> }) {
  const copy: Record<SmartView, [string, string]> = {
    today: ["Nothing due today", counts.upcoming ? `${counts.upcoming} coming up. Enjoy the clear day, or get ahead.` : "Add what needs doing, and when."],
    upcoming: ["Nothing scheduled", "To-dos with a date from tomorrow appear here, day by day."],
    anytime: ["Everything has a date", "To-dos without a due date collect here."],
    all: ["All clear", "Nothing open. Add the next property you find, and Kaara will walk you through what it needs."],
    done: ["Nothing finished yet", "To-dos you complete appear here for 30 days."],
  };
  const [title, body] = searching ? ["No matches", "Try another word, or clear the search."] : copy[view];
  return (
    <div className="border border-dashed border-white/15 px-6 py-14 text-center">
      <PiCheckCircle size={34} aria-hidden="true" className="mx-auto text-[#7fd0c1]" />
      <h2 className="mt-3 font-serif text-2xl">{title}</h2>
      <p className="mx-auto mt-1 max-w-sm text-sm text-white/65">{body}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {!searching && view !== "done" && <button type="button" onClick={onAdd} className={SECONDARY}><PiPlus size={14} aria-hidden="true" /> Add a to-do</button>}
        {view === "today" && counts.upcoming > 0 && <button type="button" onClick={() => onShow("upcoming")} className={SECONDARY}>See upcoming</button>}
      </div>
    </div>
  );
}

/**
 * The always-there add box. Type and press Enter; what it understood shows as chips underneath before saving.
 * "More details" opens the full form with everything already filled in.
 */
function QuickAdd({ inputRef, data, now, defaults, onAdded, onMore }: { inputRef: React.RefObject<HTMLInputElement | null>; data: TasksData; now: Date; defaults: { categoryId: string | null; dueToday: boolean }; onAdded: () => void; onMore: (draft: Draft) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const parsed = useMemo(() => parseQuickAdd(text, data.people, data.categories, now), [text, data.people, data.categories, now]);
  const categoryId = parsed.categoryId ?? defaults.categoryId;
  const category = data.categories.find((item) => item.id === categoryId);
  // In Today, a to-do typed without a date is for today.
  const dueAt = parsed.dueAt ?? (defaults.dueToday ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.max(17, now.getHours() + 1), 0) : null);
  const needsForm = Boolean(category?.kinds.length);

  const draft = (): Draft =>
    draftFrom({ title: parsed.title, priority: parsed.priority, tags: parsed.tags, categoryId, dueAt: dueAt?.toISOString() ?? null, assignees: parsed.assignees.map((item) => item.email) }, {});

  async function submit() {
    if (!parsed.title) return;
    // A category with kinds ("Stay, Sale, Rent") asks which one, so it opens the full form.
    if (needsForm) {
      onMore(draft());
      setText("");
      return;
    }
    setBusy(true);
    try {
      await api({ op: "save", title: parsed.title, notes: "", categoryId, kind: null, priority: parsed.priority, dueAt: dueAt?.toISOString() ?? null, tags: parsed.tags, assignees: parsed.assignees.map((item) => item.email) });
      toast.success(`Added: ${parsed.title}`);
      setText("");
      onAdded();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That could not be added.");
    } finally {
      setBusy(false);
    }
  }

  const chip = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs";
  const hint = "font-medium text-white/85";
  return (
    <div className={`border bg-[#171232] transition-shadow ${focused ? "border-[#4f9d8f] shadow-[0_8px_24px_-14px_rgba(79,157,143,0.8)]" : "border-white/15"}`}>
      <div className="flex items-center gap-2 px-3">
        <PiPlus size={18} className="shrink-0 text-[#7fd0c1]" aria-hidden="true" />
        <input
          ref={inputRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); void submit(); }
            if (event.key === "Escape") { setText(""); event.currentTarget.blur(); }
          }}
          placeholder="Add a to-do, e.g. “Call the owner tomorrow 3pm @name !high”"
          aria-label="Add a to-do"
          disabled={busy}
          className="focus-inside min-h-12 w-full min-w-0 bg-transparent text-[15px] outline-none placeholder:text-white/45"
        />
        {text.trim() && (
          <>
            <button type="button" onClick={() => { onMore(draft()); setText(""); }} className="hidden shrink-0 text-xs text-white/70 underline-offset-4 hover:underline sm:block">More details</button>
            <button type="button" disabled={busy || !parsed.title} onClick={() => void submit()} className="press inline-flex min-h-9 shrink-0 items-center gap-1 bg-[#2e7d6f] px-3 text-xs font-semibold text-[#f4faf8] disabled:opacity-50">{needsForm ? "Next" : busy ? "Adding…" : "Add"}</button>
          </>
        )}
      </div>
      {(text.trim() || focused) && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.08] px-3 py-2">
          {text.trim() ? (
            <>
              {dueAt && <span className={`${chip} border-[#4f9d8f]/50 bg-[#2e7d6f]/20 text-[#bff0e6]`}><PiCalendarBlank size={12} aria-hidden="true" />{parsed.dueText ?? `Today, ${dueAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`}</span>}
              {parsed.priority === "high" && <span className={`${chip} border-[#f0a08a]/40 bg-[#f0a08a]/10 text-[#f0a08a]`}><PiFlagFill size={12} aria-hidden="true" />High priority</span>}
              {parsed.priority === "low" && <span className={`${chip} border-white/15 text-white/70`}>Low priority</span>}
              {parsed.assignees.map((person) => <span key={person.email} className={`${chip} border-[#7b61ff]/40 bg-[#7b61ff]/15 text-[#d4ccff]`}><PiUser size={12} aria-hidden="true" />{person.name}</span>)}
              {parsed.tags.map((tag) => <span key={tag} className={`${chip} border-[#7fd0c1]/30 text-[#7fd0c1]`}>#{tag}</span>)}
              {category && <span className={`${chip} border-white/15 text-white`}><span className="h-2 w-2 rounded-full" style={{ background: category.color }} />{category.name}{needsForm ? " · asks for the kind next" : ""}</span>}
              {!dueAt && !parsed.assignees.length && !parsed.tags.length && parsed.priority === "normal" && !category && <span className="text-xs text-white/55">Press Enter to add</span>}
            </>
          ) : (
            <span className="text-xs text-white/55">Dates like <b className={hint}>tomorrow 3pm</b> or <b className={hint}>friday</b>, <b className={hint}>@name</b> to assign, <b className={hint}>#tag</b>, <b className={hint}>!high</b>, <b className={hint}>/category</b></span>
          )}
        </div>
      )}
    </div>
  );
}
