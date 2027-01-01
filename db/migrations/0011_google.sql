-- The Google connection (Search Console, Analytics, Ads), set up and changed from Workspace → Google, never from Vercel.
-- One row. Secrets are encrypted with ADMIN_ENCRYPTION_KEY (lib/crypto.ts) and never sent to the browser.
CREATE TABLE google_connection (
  id                     smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  -- How the workspace signs in to Google: 'oauth' (a Google account someone signs in with, switchable any time)
  -- or 'service_account' (a key file from Google Cloud).
  auth_mode              text NOT NULL DEFAULT 'oauth' CHECK (auth_mode IN ('oauth', 'service_account')),
  -- The Google Cloud OAuth client used for "Sign in with Google" here and for connecting Gmail in Mail.
  -- Empty means the GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET environment variables are used.
  oauth_client_id        text,
  oauth_client_secret    text,          -- encrypted
  oauth_refresh_token    text,          -- encrypted
  oauth_account_email    text,
  oauth_scopes           text,
  oauth_connected_by     text,
  oauth_connected_at     timestamptz,
  service_account_key    text,          -- encrypted JSON key
  service_account_email  text,
  -- What to read and manage
  search_console_site    text,          -- 'sc-domain:kaararealtygroup.com' or 'https://kaararealtygroup.com/'
  ga4_property_id        text,          -- digits only
  ads_developer_token    text,          -- encrypted
  ads_customer_id        text,          -- digits only, the account the ads run in
  ads_login_customer_id  text,          -- digits only, the manager (MCC) account, when access is through one
  ads_api_version        text NOT NULL DEFAULT 'v26',
  updated_by             text,
  updated_at             timestamptz NOT NULL DEFAULT now()
);

-- The daily search health check (lib/seoHealth.ts), kept so a crawl problem can be traced to the day it began.
CREATE TABLE seo_health_runs (
  id          bigserial PRIMARY KEY,
  checked_at  timestamptz NOT NULL DEFAULT now(),
  ok          boolean NOT NULL,
  trigger     text NOT NULL DEFAULT 'cron',   -- 'cron' or the email of whoever ran it by hand
  report      jsonb NOT NULL
);
CREATE INDEX seo_health_runs_recent_idx ON seo_health_runs (checked_at DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kaara_app') THEN
    REVOKE ALL ON google_connection, seo_health_runs FROM kaara_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON google_connection, seo_health_runs TO kaara_app;
    GRANT USAGE, SELECT ON SEQUENCE seo_health_runs_id_seq TO kaara_app;
  END IF;
END $$;
