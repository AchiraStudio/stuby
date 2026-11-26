-- Local SQLite tables for opportunities, tracked opportunities, and peer profiles.
--
-- Mirrors PostgreSQL migration `0002_opportunities_and_profiles.sql` so profile,
-- dashboard opportunity tiles, and saved-deadline tracking work locally offline
-- and remain schema-aligned for future Supabase synchronization.

CREATE TABLE opportunities (
  id             integer PRIMARY KEY AUTOINCREMENT,
  creator_id     text REFERENCES app_users(id) ON DELETE SET NULL,
  title          text NOT NULL,
  description    text NOT NULL,
  category       text NOT NULL CHECK (category IN ('competition', 'scholarship')),
  organizer      text NOT NULL,
  deadline       real NOT NULL,
  reward         text,
  target_majors  text NOT NULL DEFAULT '[]',
  eligibility    text,
  website_url    text,
  guideline_url  text,
  guideline_text text,
  is_published   integer NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),
  created_at     real NOT NULL DEFAULT (CAST(strftime('%s','now') AS REAL)),
  updated_at     real NOT NULL DEFAULT (CAST(strftime('%s','now') AS REAL))
);
CREATE INDEX idx_opportunities_category ON opportunities(category);
CREATE INDEX idx_opportunities_deadline ON opportunities(deadline);
CREATE INDEX idx_opportunities_published ON opportunities(is_published);

CREATE TABLE tracked_opportunities (
  id             integer PRIMARY KEY AUTOINCREMENT,
  user_id        text NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  opportunity_id integer NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  status         text NOT NULL DEFAULT 'Saved' CHECK (status IN ('Saved', 'Applied', 'Done')),
  notes          text,
  created_at     real NOT NULL DEFAULT (CAST(strftime('%s','now') AS REAL)),
  updated_at     real NOT NULL DEFAULT (CAST(strftime('%s','now') AS REAL)),
  applied_at     real,
  completed_at   real,
  UNIQUE (user_id, opportunity_id)
);
CREATE INDEX idx_tracked_user ON tracked_opportunities(user_id);
CREATE INDEX idx_tracked_opportunity ON tracked_opportunities(opportunity_id);
CREATE INDEX idx_tracked_status ON tracked_opportunities(user_id, status);

CREATE TABLE peer_profiles (
  id                  integer PRIMARY KEY AUTOINCREMENT,
  user_id             text NOT NULL UNIQUE REFERENCES app_users(id) ON DELETE CASCADE,
  full_name           text NOT NULL,
  major               text NOT NULL,
  batch_year          integer,
  bio                 text,
  academic_interests  text NOT NULL DEFAULT '[]',
  skills              text NOT NULL DEFAULT '[]',
  contact_info        text NOT NULL DEFAULT '{}',
  is_looking_for_team integer NOT NULL DEFAULT 1 CHECK (is_looking_for_team IN (0, 1)),
  created_at          real NOT NULL DEFAULT (CAST(strftime('%s','now') AS REAL)),
  updated_at          real NOT NULL DEFAULT (CAST(strftime('%s','now') AS REAL))
);
CREATE INDEX idx_profiles_user ON peer_profiles(user_id);
CREATE INDEX idx_profiles_major ON peer_profiles(major);
CREATE INDEX idx_profiles_looking ON peer_profiles(is_looking_for_team);
