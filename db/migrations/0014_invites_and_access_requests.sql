-- Invite by link, password reset links, and access requests.
--
-- password_tokens: single-use links to /admin/set-password. Only the SHA-256 hash of the token is stored; the token
-- itself is emailed (and shown once in Team) and never kept. An invite is for a new person, a reset for someone who
-- already has a login. Sending a new link revokes the older ones.
CREATE TABLE password_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash  text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  email       text NOT NULL CHECK (email = lower(email)),
  purpose     text NOT NULL CHECK (purpose IN ('invite', 'reset')),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  revoked_at  timestamptz,
  created_by  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_tokens_email_idx ON password_tokens (email, created_at DESC);

-- Someone asking for a login from /admin/request-access. Approving creates the person and sends an invite link.
CREATE TABLE access_requests (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email       text NOT NULL CHECK (email = lower(email)),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  message     text NOT NULL DEFAULT '' CHECK (char_length(message) <= 1000),
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  decided_by  text,
  decided_at  timestamptz,
  todo_id     uuid REFERENCES todos (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX access_requests_pending_idx ON access_requests (created_at DESC) WHERE status = 'pending';
CREATE INDEX access_requests_email_idx ON access_requests (email, created_at DESC);

-- The website's role (kaara_app) has no access to the neon_auth schema (0002). These two functions are the only ways
-- it can touch logins, and each does one narrow thing. They run as the migration owner.

-- Gives a person on the team a password login, or (p_replace) replaces the password of the one they have and signs
-- them out. Only for emails in staff_users. Returns true when a new login was created. The login role follows
-- syncLogin in lib/auth/logins.ts: 'admin' for active super admins and admins who are not in a custom group.
CREATE FUNCTION staff_login_ensure(p_email text, p_name text, p_password_hash text, p_replace boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_email text := lower(trim(p_email));
  v_staff record;
  v_user uuid;
BEGIN
  SELECT role, active, group_id INTO v_staff FROM public.staff_users WHERE email = v_email;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not on the team' USING ERRCODE = 'P0002';
  END IF;
  IF p_password_hash !~ '^[0-9a-f]{32}:[0-9a-f]{128}$' THEN
    RAISE EXCEPTION 'bad password hash' USING ERRCODE = '22023';
  END IF;

  SELECT id INTO v_user FROM neon_auth."user" WHERE lower(email) = v_email LIMIT 1;
  IF v_user IS NULL THEN
    INSERT INTO neon_auth."user" (name, email, "emailVerified", role, "createdAt", "updatedAt")
    VALUES (coalesce(nullif(trim(p_name), ''), v_email), v_email, true,
            CASE WHEN v_staff.active AND v_staff.group_id IS NULL AND v_staff.role IN ('super_admin', 'admin') THEN 'admin' ELSE 'user' END,
            now(), now())
    RETURNING id INTO v_user;
    INSERT INTO neon_auth.account ("accountId", "providerId", "userId", password, "createdAt", "updatedAt")
    VALUES (v_user::text, 'credential', v_user, p_password_hash, now(), now());
    RETURN true;
  END IF;

  IF p_replace THEN
    UPDATE neon_auth.account SET password = p_password_hash, "updatedAt" = now()
     WHERE "userId" = v_user AND "providerId" = 'credential';
    IF NOT FOUND THEN
      INSERT INTO neon_auth.account ("accountId", "providerId", "userId", password, "createdAt", "updatedAt")
      VALUES (v_user::text, 'credential', v_user, p_password_hash, now(), now());
    END IF;
    DELETE FROM neon_auth.session WHERE "userId" = v_user;
  END IF;
  RETURN false;
END;
$$;

-- Uses a set-password link: checks the token is unused, not revoked and not expired, sets the password, marks the
-- token used, revokes the person's other links and signs them out everywhere. Returns the email, or NULL when the
-- link cannot be used (or the person has no login).
CREATE FUNCTION redeem_password_token(p_token_hash text, p_password_hash text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_token record;
  v_user uuid;
BEGIN
  IF p_password_hash !~ '^[0-9a-f]{32}:[0-9a-f]{128}$' THEN
    RAISE EXCEPTION 'bad password hash' USING ERRCODE = '22023';
  END IF;
  SELECT id, email INTO v_token FROM public.password_tokens
   WHERE token_hash = p_token_hash AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT id INTO v_user FROM neon_auth."user" WHERE lower(email) = v_token.email LIMIT 1;
  IF v_user IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE neon_auth.account SET password = p_password_hash, "updatedAt" = now()
   WHERE "userId" = v_user AND "providerId" = 'credential';
  IF NOT FOUND THEN
    INSERT INTO neon_auth.account ("accountId", "providerId", "userId", password, "createdAt", "updatedAt")
    VALUES (v_user::text, 'credential', v_user, p_password_hash, now(), now());
  END IF;
  UPDATE public.password_tokens SET used_at = now() WHERE id = v_token.id;
  UPDATE public.password_tokens SET revoked_at = now()
   WHERE email = v_token.email AND id <> v_token.id AND used_at IS NULL AND revoked_at IS NULL;
  DELETE FROM neon_auth.session WHERE "userId" = v_user;
  RETURN v_token.email;
END;
$$;

REVOKE ALL ON FUNCTION staff_login_ensure(text, text, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION redeem_password_token(text, text) FROM PUBLIC;

-- Sign in with Google is gone (Workspace → Google connects with a service account key only), so the OAuth client and
-- any account token saved for it are cleared. Nothing was ever connected with it.
ALTER TABLE google_connection ALTER COLUMN auth_mode SET DEFAULT 'service_account';
UPDATE google_connection
   SET auth_mode = 'service_account', oauth_client_id = NULL, oauth_client_secret = NULL, oauth_refresh_token = NULL,
       oauth_account_email = NULL, oauth_scopes = NULL, oauth_connected_by = NULL, oauth_connected_at = NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kaara_app') THEN
    REVOKE ALL ON password_tokens, access_requests FROM kaara_app;
    GRANT SELECT, INSERT, UPDATE ON password_tokens, access_requests TO kaara_app;
    GRANT EXECUTE ON FUNCTION staff_login_ensure(text, text, text, boolean) TO kaara_app;
    GRANT EXECUTE ON FUNCTION redeem_password_token(text, text) TO kaara_app;
  END IF;
END $$;
