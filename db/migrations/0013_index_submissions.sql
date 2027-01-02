-- Which public pages have been sent to search engines (IndexNow), when, and whether it worked. lib/promote.ts uses it
-- to find listings and Market Insights articles that are published but were never sent, which become a to-do
-- (kind "Indexing") and a notification. Additive only.
CREATE TABLE IF NOT EXISTS index_submissions (
  url          text PRIMARY KEY,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  ok           boolean NOT NULL,
  status       integer,
  via          text NOT NULL DEFAULT 'indexnow'   -- 'indexnow', or 'baseline' for the row below
);

-- Everything already on the website when this table arrived was published before sends were recorded, so it is not
-- followed up: only pages published or changed after this moment can become an Indexing to-do (no first-run flood).
INSERT INTO index_submissions (url, ok, status, via)
VALUES ('baseline:', true, NULL, 'baseline')
ON CONFLICT (url) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kaara_app') THEN
    REVOKE ALL ON index_submissions FROM kaara_app;
    GRANT SELECT, INSERT, UPDATE ON index_submissions TO kaara_app;
  END IF;
END $$;
