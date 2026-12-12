ALTER TABLE chat_log ADD COLUMN channel TEXT NOT NULL DEFAULT 'global';
--> statement-breakpoint
ALTER TABLE chat_log ADD COLUMN world TEXT;
--> statement-breakpoint
ALTER TABLE chat_log ADD COLUMN recipient_account_id INTEGER;
--> statement-breakpoint
ALTER TABLE chat_log ADD COLUMN guild_id INTEGER;
--> statement-breakpoint
ALTER TABLE chat_log ADD COLUMN party_id INTEGER;
--> statement-breakpoint
CREATE TABLE presence (
  account_id INTEGER PRIMARY KEY,
  client_id TEXT NOT NULL,
  world TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  anim TEXT NOT NULL DEFAULT 'idle',
  connected_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE friendships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  requester_id INTEGER NOT NULL,
  addressee_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX friendships_pair ON friendships (requester_id, addressee_id);
--> statement-breakpoint
CREATE TABLE blocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  blocker_id INTEGER NOT NULL,
  blocked_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'block',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX blocks_pair ON blocks (blocker_id, blocked_id);
--> statement-breakpoint
CREATE TABLE chat_mutes (
  account_id INTEGER PRIMARY KEY,
  muted_until INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  muted_by INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE parties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  leader_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE party_members (
  party_id INTEGER NOT NULL,
  account_id INTEGER NOT NULL,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (party_id, account_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX party_members_account ON party_members (account_id);
--> statement-breakpoint
CREATE TABLE party_invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_id INTEGER NOT NULL,
  from_id INTEGER NOT NULL,
  to_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE guilds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  name_lower TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  leader_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX guilds_name_lower ON guilds (name_lower);
--> statement-breakpoint
CREATE TABLE guild_members (
  guild_id INTEGER NOT NULL,
  account_id INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, account_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX guild_members_account ON guild_members (account_id);
--> statement-breakpoint
CREATE TABLE guild_invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id INTEGER NOT NULL,
  from_id INTEGER NOT NULL,
  to_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE boss_encounters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  boss_id TEXT NOT NULL DEFAULT 'ice_dragon_coop',
  status TEXT NOT NULL DEFAULT 'active',
  hp INTEGER NOT NULL,
  max_hp INTEGER NOT NULL,
  started_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  defeated_at INTEGER
);
--> statement-breakpoint
CREATE TABLE boss_damage (
  encounter_id INTEGER NOT NULL,
  account_id INTEGER NOT NULL,
  hero_name TEXT NOT NULL,
  damage INTEGER NOT NULL DEFAULT 0,
  hits INTEGER NOT NULL DEFAULT 0,
  last_hit_at INTEGER NOT NULL DEFAULT 0,
  rewarded INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (encounter_id, account_id)
);
