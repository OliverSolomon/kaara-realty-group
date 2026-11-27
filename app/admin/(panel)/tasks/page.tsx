import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/admin";
import { SUGGESTED_CATEGORIES } from "@/lib/todos";
import TasksApp from "./TasksApp";

export const metadata = { title: "To-dos · Kaara" };

export default async function TasksPage() {
  await requireAdmin();
  return (
    <Suspense>
      <TasksApp suggestions={SUGGESTED_CATEGORIES} />
    </Suspense>
  );
}
