-- ═══════════════════════════════════════════════════════════════════════════
-- TaskFlow — Supabase PostgreSQL Schema
--
-- HOW TO APPLY:
--   1. Go to https://supabase.com → your project → SQL Editor
--   2. Paste this entire file and click "Run"
--   3. All tables, indexes, and RLS policies will be created.
--
-- Alternatively, run via CLI:
--   supabase db push  (if using local Supabase dev)
-- ═══════════════════════════════════════════════════════════════════════════

-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";


-- ─────────────────────────────────────────────────────────────────────────────
-- TABLE: users
-- Stores credentials and gamification state.
-- We manage auth ourselves (bcrypt + JWT) — Supabase Auth is NOT used.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name                TEXT        NOT NULL CHECK (char_length(name) <= 60),
  email               TEXT        NOT NULL UNIQUE CHECK (email ~* '^[^@]+@[^@]+\.[^@]+$'),
  password_hash       TEXT        NOT NULL,
  avatar              TEXT        DEFAULT '',
  theme               TEXT        NOT NULL DEFAULT 'dark' CHECK (theme IN ('light','dark')),

  -- Gamification
  streak_current      INTEGER     NOT NULL DEFAULT 0,
  streak_longest      INTEGER     NOT NULL DEFAULT 0,
  streak_last_active  TIMESTAMPTZ,
  productivity_score  INTEGER     NOT NULL DEFAULT 0,

  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ─────────────────────────────────────────────────────────────────────────────
-- TABLE: categories
-- Task categories owned by a user.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS categories (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 50),
  color       TEXT        NOT NULL DEFAULT '#0969da' CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon        TEXT        NOT NULL DEFAULT '📁',
  description TEXT        DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (user_id, name)   -- each user's categories must have unique names
);

CREATE TRIGGER categories_updated_at
  BEFORE UPDATE ON categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX IF NOT EXISTS idx_categories_user_id ON categories(user_id);


-- ─────────────────────────────────────────────────────────────────────────────
-- TABLE: tasks
-- Core task rows. Subtasks live in a separate child table.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tasks (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id   UUID        REFERENCES categories(id) ON DELETE SET NULL,

  title         TEXT        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 300),
  description   TEXT        DEFAULT '' CHECK (char_length(description) <= 2000),

  priority      TEXT        NOT NULL DEFAULT 'medium'
                            CHECK (priority IN ('low','medium','high','urgent')),
  status        TEXT        NOT NULL DEFAULT 'todo'
                            CHECK (status IN ('todo','in_progress','completed','archived')),

  due_date      TIMESTAMPTZ,
  completed_at  TIMESTAMPTZ,

  is_pinned     BOOLEAN     NOT NULL DEFAULT FALSE,
  is_template   BOOLEAN     NOT NULL DEFAULT FALSE,
  template_name TEXT,

  -- Recurrence stored as JSONB: { frequency: 'daily'|'weekly'|'monthly', interval: 1, end_date: '...' }
  recurrence    JSONB,

  -- Tags stored as a native Postgres array
  tags          TEXT[]      DEFAULT ARRAY[]::TEXT[],

  -- Kanban column ordering
  "order"       INTEGER     NOT NULL DEFAULT 0,

  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER tasks_updated_at
  BEFORE UPDATE ON tasks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Auto-set completed_at when status changes to 'completed'
CREATE OR REPLACE FUNCTION handle_task_completion()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'completed' AND OLD.status <> 'completed' THEN
    NEW.completed_at = NOW();
  ELSIF NEW.status <> 'completed' THEN
    NEW.completed_at = NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER task_completion_trigger
  BEFORE UPDATE ON tasks
  FOR EACH ROW EXECUTE FUNCTION handle_task_completion();

-- Indexes for common query patterns
CREATE INDEX IF NOT EXISTS idx_tasks_user_id         ON tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status          ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_priority        ON tasks(priority);
CREATE INDEX IF NOT EXISTS idx_tasks_category_id     ON tasks(category_id);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date        ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_is_pinned       ON tasks(is_pinned);
CREATE INDEX IF NOT EXISTS idx_tasks_user_status     ON tasks(user_id, status);
CREATE INDEX IF NOT EXISTS idx_tasks_user_due        ON tasks(user_id, due_date);
-- Full-text search index
CREATE INDEX IF NOT EXISTS idx_tasks_fts ON tasks
  USING gin(to_tsvector('english', coalesce(title,'') || ' ' || coalesce(description,'')));


-- ─────────────────────────────────────────────────────────────────────────────
-- TABLE: subtasks
-- Child tasks belonging to a parent task row.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS subtasks (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id     UUID        NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title       TEXT        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  completed   BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subtasks_task_id ON subtasks(task_id);


-- ─────────────────────────────────────────────────────────────────────────────
-- TABLE: notifications  (optional — for server-side notification log)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message    TEXT        NOT NULL,
  type       TEXT        NOT NULL DEFAULT 'info' CHECK (type IN ('info','warning','danger','success')),
  read       BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id, read);


-- ═══════════════════════════════════════════════════════════════════════════
-- ROW LEVEL SECURITY (RLS)
-- Prevents users from accessing each other's data even if the anon key
-- is somehow exposed.  The backend uses the SERVICE ROLE key which
-- bypasses RLS, so these policies are a defence-in-depth layer.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE users         ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories    ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks         ENABLE ROW LEVEL SECURITY;
ALTER TABLE subtasks      ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- Because our backend always uses the service_role key, it bypasses RLS.
-- The policies below apply when/if you ever use the anon key directly:

-- Users: can only read/write their own row
CREATE POLICY users_own_row ON users
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- Categories: scoped to owner
CREATE POLICY categories_owner ON categories
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Tasks: scoped to owner
CREATE POLICY tasks_owner ON tasks
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Subtasks: accessible if the parent task belongs to the user
CREATE POLICY subtasks_via_task ON subtasks
  USING (
    EXISTS (
      SELECT 1 FROM tasks
      WHERE tasks.id = subtasks.task_id
        AND tasks.user_id = auth.uid()
    )
  );

-- Notifications: scoped to owner
CREATE POLICY notifications_owner ON notifications
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());


-- ═══════════════════════════════════════════════════════════════════════════
-- SEED DATA (optional — run manually to test without the app)
-- ═══════════════════════════════════════════════════════════════════════════
/*
-- 1. Insert a test user (password: "testpass123")
INSERT INTO users (name, email, password_hash, theme)
VALUES (
  'Test User',
  'test@example.com',
  '$2a$12$oDlGcMHKkxCjSaUOe4X4puabvuR.bGvqmCOSZUr7MDLvU6wH0nJGi',
  'dark'
);

-- 2. Get the user id, then insert sample categories:
-- INSERT INTO categories (user_id, name, color, icon) VALUES
--   ('<user-id>', 'Work',     '#0969da', '💼'),
--   ('<user-id>', 'Personal', '#1a7f37', '🏠');
*/
