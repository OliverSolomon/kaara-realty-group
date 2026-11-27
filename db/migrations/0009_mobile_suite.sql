-- Mobile suite: custom staff groups, profiles, notifications and web push,
-- to-dos with categories and checklists, and the shared inbox.

-- Custom groups. A member in a group gets the group's permissions in place of the role's.
CREATE TABLE staff_groups (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL UNIQUE CHECK (char_length(name) BETWEEN 1 AND 60),
  description text NOT NULL DEFAULT '',
  permissions text[] NOT NULL DEFAULT '{}',
  created_by  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE staff_users ADD COLUMN group_id uuid REFERENCES staff_groups (id) ON DELETE SET NULL;

-- Profiles cover owners too, who are not rows in staff_users.
CREATE TABLE staff_profiles (
  email        text PRIMARY KEY CHECK (email = lower(email)),
  display_name text,
  title        text,
  phone        text,
  avatar_url   text,
  bio          text,
  notify_prefs jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recipient  text NOT NULL,
  kind       text NOT NULL,
  title      text NOT NULL,
  body       text,
  link       text,
  actor      text,
  meta       jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_recipient_idx ON notifications (recipient, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (recipient) WHERE read_at IS NULL;

CREATE TABLE push_subscriptions (
  endpoint     text PRIMARY KEY,
  email        text NOT NULL,
  p256dh       text NOT NULL,
  auth         text NOT NULL,
  user_agent   text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE INDEX push_subscriptions_email_idx ON push_subscriptions (email);

-- To-dos. A category (for example "New property") can have kinds (stay, sale, rent),
-- and a checklist of items to complete before the listing is suggested for the site.
CREATE TABLE todo_categories (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  color      text NOT NULL DEFAULT '#4f9d8f',
  icon       text NOT NULL DEFAULT 'tag',
  kinds      text[] NOT NULL DEFAULT '{}',
  checklist  jsonb NOT NULL DEFAULT '[]'::jsonb,
  publish_hint boolean NOT NULL DEFAULT false,
  sort       integer NOT NULL DEFAULT 0,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE todos (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id      uuid REFERENCES todos (id) ON DELETE CASCADE,
  title          text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  notes          text NOT NULL DEFAULT '',
  category_id    uuid REFERENCES todo_categories (id) ON DELETE SET NULL,
  kind           text,
  status         text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  priority       text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high')),
  due_at         timestamptz,
  tags           text[] NOT NULL DEFAULT '{}',
  property_id    text,
  property_title text,
  deal_ref       text,
  checklist      jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort           integer NOT NULL DEFAULT 0,
  created_by     text NOT NULL,
  completed_by   text,
  completed_at   timestamptz,
  reminded_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX todos_parent_idx ON todos (parent_id);
CREATE INDEX todos_due_idx ON todos (status, due_at);
CREATE INDEX todos_property_idx ON todos (property_id) WHERE property_id IS NOT NULL;

CREATE TABLE todo_assignees (
  todo_id     uuid NOT NULL REFERENCES todos (id) ON DELETE CASCADE,
  email       text NOT NULL CHECK (email = lower(email)),
  assigned_by text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (todo_id, email)
);
CREATE INDEX todo_assignees_email_idx ON todo_assignees (email);

-- Shared inbox: anything shared to the app from a phone, grouped by property or deal.
CREATE TABLE inbox_collections (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner          text NOT NULL,
  name           text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  kind           text NOT NULL DEFAULT 'group' CHECK (kind IN ('group', 'property', 'deal')),
  property_id    text,
  property_title text,
  deal_ref       text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inbox_collections_owner_idx ON inbox_collections (owner, updated_at DESC);

CREATE TABLE inbox_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner         text NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('link', 'image', 'video', 'audio', 'document', 'text')),
  title         text,
  text          text,
  url           text,
  preview       jsonb NOT NULL DEFAULT '{}'::jsonb,
  file_key      text,
  file_name     text,
  mime          text,
  size          bigint,
  thumb_key     text,
  collection_id uuid REFERENCES inbox_collections (id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX inbox_items_owner_idx ON inbox_items (owner, created_at DESC);
CREATE INDEX inbox_items_collection_idx ON inbox_items (collection_id);

-- Who else can see an item or a whole collection.
CREATE TABLE inbox_shares (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  item_id       uuid REFERENCES inbox_items (id) ON DELETE CASCADE,
  collection_id uuid REFERENCES inbox_collections (id) ON DELETE CASCADE,
  email         text NOT NULL CHECK (email = lower(email)),
  shared_by     text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((item_id IS NULL) <> (collection_id IS NULL))
);
CREATE UNIQUE INDEX inbox_shares_item_key ON inbox_shares (item_id, email) WHERE item_id IS NOT NULL;
CREATE UNIQUE INDEX inbox_shares_collection_key ON inbox_shares (collection_id, email) WHERE collection_id IS NOT NULL;
CREATE INDEX inbox_shares_email_idx ON inbox_shares (email);

-- Leads can be assigned to a person before or after they become a lead.
ALTER TABLE leads ADD COLUMN assigned_to text;
ALTER TABLE lead_events ADD COLUMN assigned_to text;
CREATE INDEX leads_assigned_idx ON leads (assigned_to) WHERE assigned_to IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kaara_app') THEN
    REVOKE ALL ON staff_groups, staff_profiles, notifications, push_subscriptions, todo_categories,
      todos, todo_assignees, inbox_collections, inbox_items, inbox_shares FROM kaara_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON staff_groups, staff_profiles, notifications, push_subscriptions,
      todo_categories, todos, todo_assignees, inbox_collections, inbox_items, inbox_shares TO kaara_app;
    GRANT UPDATE (assigned_to) ON leads, lead_events TO kaara_app;
  END IF;
END $$;
