ALTER TABLE accounts ADD COLUMN terms_accepted_at INTEGER;
--> statement-breakpoint
CREATE TABLE beta_invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code_hash TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  max_uses INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  revoked INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX beta_invites_code_hash_unique ON beta_invites (code_hash);
--> statement-breakpoint
CREATE TABLE support_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'support',
  category TEXT NOT NULL DEFAULT 'other',
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  staff_reply TEXT NOT NULL DEFAULT '',
  replied_by INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX support_tickets_account_idx ON support_tickets (account_id);
--> statement-breakpoint
CREATE INDEX support_tickets_status_idx ON support_tickets (status);
