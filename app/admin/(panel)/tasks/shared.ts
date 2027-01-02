import type { ChecklistItem, Todo, TodoCategory } from "@/lib/todos";
import type { PersonOption } from "@/components/admin/Pickers";
import type { TodoTemplate } from "@/lib/todoTemplates";

export type { ChecklistItem, Todo, TodoCategory };

export interface TasksData {
  todos: Todo[];
  categories: TodoCategory[];
  people: PersonOption[];
  me: string;
  canManage: boolean;
  /** Starter set-ups offered when adding a category. */
  templates?: TodoTemplate[];
}

export async function api<T = Record<string, unknown>>(body: object): Promise<T> {
  const response = await fetch("/api/admin/todos", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "That did not work.");
  return data as T;
}

/**
 * The checklist set-up a to-do follows: the copy it took from its category when it was made, or the category's current
 * one for older to-dos with no copy. Editing a category never changes existing to-dos.
 */
export const templateOf = (todo: Pick<Todo, "checklistDef" | "publishHint"> | undefined, category: TodoCategory | undefined) => ({
  checklist: todo?.checklistDef ?? category?.checklist ?? [],
  publishHint: todo?.publishHint ?? category?.publishHint ?? false,
});

/** True when the category's checklist has changed since this to-do took its copy. */
export const templateChanged = (todo: Todo, category: TodoCategory | undefined) =>
  Boolean(category && todo.checklistDef && (JSON.stringify(todo.checklistDef) !== JSON.stringify(category.checklist) || (todo.publishHint ?? false) !== category.publishHint));

export const checklistFor = (source: { checklist: ChecklistItem[] } | undefined, kind: string | null) =>
  (source?.checklist ?? []).filter((item) => !item.kinds?.length || (kind && item.kinds.includes(kind)));

export function itemDone(item: ChecklistItem, value: unknown) {
  if (item.type === "check") return value === true;
  if (item.type === "photos") return Number(value) >= (item.min ?? 1);
  if (item.type === "number") return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  return typeof value === "string" && value.trim().length > 0;
}

export function checklistProgress(todo: Todo, category: TodoCategory | undefined) {
  const items = checklistFor(templateOf(todo, category), todo.kind);
  const required = items.filter((item) => item.required);
  const done = required.filter((item) => itemDone(item, todo.checklist[item.id])).length;
  return { items, required: required.length, done, ready: required.length > 0 && done === required.length };
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export function bucketOf(todo: Todo, now: Date): "overdue" | "today" | "week" | "later" | "none" | "done" {
  if (todo.status === "done") return "done";
  if (!todo.dueAt) return "none";
  const due = new Date(todo.dueAt);
  const today = startOfDay(now).getTime();
  if (due.getTime() < now.getTime() && startOfDay(due).getTime() < today) return "overdue";
  if (due.getTime() < now.getTime()) return "overdue";
  if (startOfDay(due).getTime() === today) return "today";
  if (due.getTime() < today + 7 * 86_400_000) return "week";
  return "later";
}

export function dueLabel(iso: string | null, now: Date) {
  if (!iso) return null;
  const due = new Date(iso);
  const days = Math.round((startOfDay(due).getTime() - startOfDay(now).getTime()) / 86_400_000);
  const time = due.getHours() || due.getMinutes() ? due.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
  const day = days === 0 ? "Today" : days === 1 ? "Tomorrow" : days === -1 ? "Yesterday" : days > 1 && days < 7 ? due.toLocaleDateString("en-GB", { weekday: "short" }) : due.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return time ? `${day} ${time}` : day;
}

/** Website listing types for the content editor: Sale → buy, Stay → stay. */
export const listingFor = (kind: string | null) => (kind?.toLowerCase() === "stay" ? "stay" : kind?.toLowerCase() === "rent" ? "buy" : "buy");

export const FIELD = "min-h-11 w-full min-w-0 border border-white/15 bg-transparent px-3 text-base outline-none placeholder:text-white/30 focus:border-[#4f9d8f] sm:text-sm";
export const LABEL = "mb-1.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-white/50";
export const PRIMARY = "press inline-flex min-h-11 items-center justify-center gap-2 border border-[#4f9d8f] bg-[#2e7d6f] px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#f4faf8] disabled:opacity-40";
export const SECONDARY = "press inline-flex min-h-11 items-center justify-center gap-2 border border-white/20 px-4 text-[10px] font-bold uppercase tracking-[0.14em] disabled:opacity-40";
