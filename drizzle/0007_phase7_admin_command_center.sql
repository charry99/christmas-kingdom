ALTER TABLE audit_log ADD COLUMN target_account_id INTEGER;
--> statement-breakpoint
UPDATE accounts SET role = 'super_admin' WHERE role = 'admin';
--> statement-breakpoint
CREATE TABLE player_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, reporter_id INTEGER NOT NULL, reported_id INTEGER NOT NULL, reason TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'open', resolution TEXT NOT NULL DEFAULT '', resolved_by INTEGER, created_at INTEGER NOT NULL, resolved_at INTEGER);
--> statement-breakpoint
CREATE TABLE security_events (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER, kind TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE custom_quests (id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'Admin', description TEXT NOT NULL DEFAULT '', counter TEXT NOT NULL, target INTEGER NOT NULL DEFAULT 1, skill TEXT NOT NULL DEFAULT 'exploration', xp INTEGER NOT NULL DEFAULT 50, gold INTEGER NOT NULL DEFAULT 50, region TEXT NOT NULL DEFAULT 'village', active INTEGER NOT NULL DEFAULT 1, created_by INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE custom_events (id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL DEFAULT '🎄', description TEXT NOT NULL DEFAULT '', rules TEXT NOT NULL DEFAULT '', counter TEXT NOT NULL, target INTEGER NOT NULL DEFAULT 1, gold INTEGER NOT NULL DEFAULT 50, item_id TEXT, starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_by INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE custom_cosmetics (id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL DEFAULT '🎀', category TEXT NOT NULL DEFAULT 'character', description TEXT NOT NULL DEFAULT '', price_gold INTEGER NOT NULL DEFAULT 500, available INTEGER NOT NULL DEFAULT 1, created_by INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE sponsor_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, sponsor_id INTEGER NOT NULL, amount_minor INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'USD', reference TEXT NOT NULL DEFAULT '', verified_by INTEGER, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE sponsor_impressions (id INTEGER PRIMARY KEY AUTOINCREMENT, sponsor_id INTEGER NOT NULL, account_id INTEGER NOT NULL, day TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE(sponsor_id, account_id, day));
--> statement-breakpoint
CREATE TABLE backup_records (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL DEFAULT 'manual', checksum TEXT NOT NULL, size_bytes INTEGER NOT NULL, table_counts TEXT NOT NULL DEFAULT '{}', payload TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0, restore_tested_at INTEGER, restore_result TEXT NOT NULL DEFAULT '', created_by INTEGER, created_at INTEGER NOT NULL);
