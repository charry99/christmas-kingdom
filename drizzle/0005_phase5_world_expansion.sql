CREATE TABLE workshop_projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cycle INTEGER NOT NULL,
  name TEXT NOT NULL,
  goal INTEGER NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  started_at INTEGER NOT NULL,
  completed_at INTEGER
);
--> statement-breakpoint
CREATE TABLE workshop_contributions (
  project_id INTEGER NOT NULL,
  account_id INTEGER NOT NULL,
  hero_name TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  rewarded INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX workshop_contrib_unique ON workshop_contributions (project_id, account_id);
--> statement-breakpoint
CREATE TABLE arena_queue (
  account_id INTEGER PRIMARY KEY,
  hero_name TEXT NOT NULL,
  rating INTEGER NOT NULL,
  queued_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE arena_matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  a_id INTEGER NOT NULL,
  b_id INTEGER NOT NULL,
  a_name TEXT NOT NULL,
  b_name TEXT NOT NULL,
  a_choice TEXT,
  b_choice TEXT,
  a_score INTEGER NOT NULL DEFAULT 0,
  b_score INTEGER NOT NULL DEFAULT 0,
  round INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active',
  winner_id INTEGER,
  rewarded INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
