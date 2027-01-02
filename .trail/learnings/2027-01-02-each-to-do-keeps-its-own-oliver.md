---
title: "Each to-do keeps its own copy of its category's checklist"
author: Oliver
date: 2027-01-02
branch: parity-jan2
id: l-55e685ac
scope: repo
status: active
src: agent
touches:
  - db/migrations/0015_todo_checklist_snapshot.sql
  - lib/todoTemplates.ts
  - app/api/admin/todos/route.ts
  - app/admin/(panel)/tasks/shared.ts
---

## Decided
- Editing a To-dos category must not change to-dos already made, so a to-do copies the category's checklist and publish hint into todos.checklist_def and todos.publish_hint when it is created, or when it is moved to another category. Migration 0015 backfilled existing rows, so they froze on the day it ran. NULL still means read the category.
- Starter templates live in code (lib/todoTemplates.ts, written for Kaara's sales, resales, vetting, viewings and short stays). Picking one creates an ordinary category any non-guest can edit, like Forms templates; a template is never linked live to a category.
- Use latest re-copies the category's current checklist and keeps answers already given, because answers are keyed by item id.
## Watch out
- Anything that reads a to-do's checklist must use the to-do's copy first: templateOf in app/admin/(panel)/tasks/shared.ts, and COALESCE(t.checklist_def, c.checklist) in SQL. Reading the category directly brings back the old behaviour.
