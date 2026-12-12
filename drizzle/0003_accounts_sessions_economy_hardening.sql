CREATE TABLE accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  username_lower TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  recovery_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'player',
  disabled INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER
);
--> statement-breakpoint
CREATE UNIQUE INDEX accounts_username_lower_unique ON accounts (username_lower);
--> statement-breakpoint
CREATE TABLE sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  token_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX sessions_token_hash_unique ON sessions (token_hash);
--> statement-breakpoint
CREATE INDEX sessions_account_idx ON sessions (account_id);
--> statement-breakpoint
CREATE TABLE processed_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  request_id TEXT NOT NULL,
  action TEXT NOT NULL,
  ok INTEGER NOT NULL,
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX processed_requests_account_request_unique ON processed_requests (account_id, request_id);
--> statement-breakpoint
ALTER TABLE characters ADD COLUMN account_id INTEGER;
--> statement-breakpoint
CREATE UNIQUE INDEX characters_account_unique ON characters (account_id);
--> statement-breakpoint
ALTER TABLE characters ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE ledger ADD COLUMN account_id INTEGER;
--> statement-breakpoint
ALTER TABLE ledger ADD COLUMN character_id INTEGER;
--> statement-breakpoint
ALTER TABLE ledger ADD COLUMN balance_after INTEGER;
--> statement-breakpoint
ALTER TABLE listings ADD COLUMN account_id INTEGER;
--> statement-breakpoint
ALTER TABLE listings ADD COLUMN seller_name TEXT;
--> statement-breakpoint
ALTER TABLE chat_log ADD COLUMN account_id INTEGER;
--> statement-breakpoint
ALTER TABLE audit_log ADD COLUMN account_id INTEGER;
