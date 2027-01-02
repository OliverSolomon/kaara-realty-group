---
title: "Google learns about changes from a daily sitemap resubmission, never the Indexing API"
author: Oliver
date: 2027-01-02
branch: parity-jan2
id: l-7b6685f3
scope: repo
status: active
src: agent
touches:
  - lib/seoRuns.ts
  - app/api/cron/seo-health/route.ts
  - app/(site)/sitemap.ts
  - lib/seoHealth.ts
  - lib/llmsTxt.ts
  - "app/md/properties/[slug]/route.ts"
---

## Decided
- The daily Vercel cron (/api/cron/seo-health) asks Search Console to re-read the sitemap (resubmitSitemap in lib/seoRuns.ts) and keeps Google's answer as sitemapResubmission in the seo_health_runs report. Google's Indexing API is only for job postings and livestreams; using it for listings risks a penalty.
- Every sitemap URL carries a real lastmod from Sanity _updatedAt: a fixed page its page document, and pages that list listings or articles the newest of that and what they list. A page never edited falls back to the newest edit on the site, never the request time. The 48-hour IndexNow catch-up re-sends any URL whose lastmod moved, so list pages are re-sent too.
- Crawl-check findings have a level. A warning (a missing structured-data field, an undated sitemap URL) is shown but does not mark the run as failing or alert admins. Only entities (top-level or @graph nodes) are checked for required JSON-LD fields; a nested Organization such as a Product brand or an article author is a reference and is not flagged.
- /llms-full.txt and /properties/<slug>.md are not noindex, because AI crawlers may honour it and skip them. The .md copy sends a Link rel=canonical header to the HTML page instead.
## Watch out
- The daily cron also runs publishDue and sendDueReminders as a backstop for the half-hourly GitHub workflow, which GitHub pauses in repositories with 60 days of no activity. Both claim their own rows, so running twice is safe.
- The workspace's GA4 property (572253790) is not the one the live site's Tag Manager sends to, so the Visits from AI assistants card and the Analytics tables stay near empty until they point at the same property.
