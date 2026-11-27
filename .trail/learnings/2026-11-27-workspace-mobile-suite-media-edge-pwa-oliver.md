---
title: "Workspace mobile suite: media edge, PWA scope, access lookups and link previews"
author: Oliver
date: 2026-11-27
branch: main
cost: { minutes: 1, tokens: 1336 }
id: l-6823e5da
scope: repo
status: active
src: agent
touches:
  - lib/auth/admin.ts
  - scripts/build-cms-schema.mjs
  - lib/seo.ts
---

## Decided
- Images and videos go through the Cloudflare Worker "kaara-media" (workers.dev subdomain kaara-realty). It caches cdn.sanity.io for a year and answers byte ranges, so iPhone video seeking works. Files shared into the admin live in the R2 bucket "kaara-media" and are uploaded straight from the browser with a short-lived HMAC signature, bypassing Vercel's 4.5 MB request limit.
- The installable app is scoped to /admin/ (public/admin-sw.js, public/admin.webmanifest). The manifest is linked only from signed-in pages, so visitors are never offered an install. The public site's service-worker clean-up skips /admin scopes and kaara-admin-* caches.
- A custom staff group replaces the role's modules. Groups can never grant Team management, because creating logins needs the Neon Auth admin role that only super admins have.
- Email notifications go through Mailtrap and are skipped when MAILTRAP_API_KEY is blank, which is how local tests stay silent.

## Tried and ruled out
- Loading the pdf.js worker with `new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url)` as workerSrc: Turbopack injected the worker as a page script and froze every page importing it. It must be `new Worker(new URL(...), { type: "module" })` inside a module that is only loaded dynamically.

## Watch out
- A failed staff role lookup used to redirect to /admin/login?denied=1, which signs the person out. It now throws AccessUnavailableError so the page shows Try again; access still fails closed.
- The CMS schema generator only probed listing types for `hidden` functions, so fields hidden by a sibling (video type: file or url) were emitted as never visible. It now emits showWhen. Run npm run cms:schema after schema changes.
- WhatsApp shows no preview when the message has no link. Section pages (stay, buy, sell) now send their link; og:url uses the www origin because the bare domain answers with a 307.
- Hidden preview tabs never run animation frames: Radix sheets never unmount, streamed Suspense content never reveals, and automation clicks time out. Those are test artefacts, not app bugs.
- Locally, Neon connections from far away cost seconds; set DB_IDLE_TIMEOUT_MS so the pool keeps them. Production keeps the 5 s default.

In the code: cloudflare/media/worker.js, lib/media.ts, lib/mediaServer.ts, lib/clientPreview.ts, public/admin-sw.js, lib/auth/admin.ts, lib/notify.ts, scripts/build-cms-schema.mjs, lib/seo.ts, db/migrations/0009_mobile_suite.sql, db/migrations/0010_forms.sql.
