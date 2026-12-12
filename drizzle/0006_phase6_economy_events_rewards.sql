CREATE TABLE reward_claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  claim_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  gold INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX reward_claims_account_key ON reward_claims (account_id, claim_key);
--> statement-breakpoint
CREATE TABLE purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  cosmetic_id TEXT NOT NULL,
  price_gold INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'SNOW_GOLD',
  status TEXT NOT NULL DEFAULT 'completed',
  reversed_at INTEGER,
  reversed_by INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE market_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id INTEGER NOT NULL,
  buyer_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  qty INTEGER NOT NULL,
  price INTEGER NOT NULL,
  fee INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed',
  reversed_at INTEGER,
  reversed_by INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE community_goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  cycle INTEGER NOT NULL,
  name TEXT NOT NULL,
  goal INTEGER NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  started_at INTEGER NOT NULL,
  completed_at INTEGER
);
--> statement-breakpoint
CREATE TABLE community_contributions (
  goal_id INTEGER NOT NULL,
  account_id INTEGER NOT NULL,
  hero_name TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  rewarded INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (goal_id, account_id)
);
--> statement-breakpoint
CREATE TABLE sponsorships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'prospect',
  value_note TEXT NOT NULL DEFAULT '',
  starts_at INTEGER,
  ends_at INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
