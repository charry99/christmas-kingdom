import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const accounts = sqliteTable("accounts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  username: text("username").notNull(),
  usernameLower: text("username_lower").notNull(),
  passwordHash: text("password_hash").notNull(),
  recoveryHash: text("recovery_hash").notNull(),
  role: text("role", { enum: ["player", "admin", "super_admin", "game_admin", "moderator", "economy_manager", "event_manager", "support_agent"] }).notNull().default("player"),
  disabled: integer("disabled").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  lastLoginAt: integer("last_login_at", { mode: "timestamp_ms" }),
  termsAcceptedAt: integer("terms_accepted_at", { mode: "timestamp_ms" }),
});

export const sessions = sqliteTable("sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const processedRequests = sqliteTable("processed_requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id").notNull(),
  requestId: text("request_id").notNull(),
  action: text("action").notNull(),
  ok: integer("ok").notNull(),
  message: text("message").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const characters = sqliteTable("characters", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id"),
  name: text("name").notNull(),
  state: text("state").notNull(),
  version: integer("version").notNull().default(1),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const ledger = sqliteTable("ledger", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id"),
  characterId: integer("character_id"),
  kind: text("kind").notNull(),
  amount: integer("amount").notNull(),
  balanceAfter: integer("balance_after"),
  note: text("note").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const listings = sqliteTable("listings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id"),
  sellerName: text("seller_name"),
  itemId: text("item_id").notNull(),
  qty: integer("qty").notNull(),
  price: integer("price").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const chatLog = sqliteTable("chat_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id"),
  sender: text("sender").notNull(),
  text: text("text").notNull(),
  channel: text("channel", { enum: ["global", "local", "guild", "party", "private"] }).notNull().default("global"),
  world: text("world"),
  recipientAccountId: integer("recipient_account_id"),
  guildId: integer("guild_id"),
  partyId: integer("party_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// ---- Phase 4 multiplayer ----
export const presence = sqliteTable("presence", {
  accountId: integer("account_id").primaryKey(),
  clientId: text("client_id").notNull(),
  world: text("world").notNull(),
  x: real("x").notNull(),
  y: real("y").notNull(),
  anim: text("anim").notNull().default("idle"),
  connectedAt: integer("connected_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const friendships = sqliteTable("friendships", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  requesterId: integer("requester_id").notNull(),
  addresseeId: integer("addressee_id").notNull(),
  status: text("status", { enum: ["pending", "accepted"] }).notNull().default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const blocks = sqliteTable("blocks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  blockerId: integer("blocker_id").notNull(),
  blockedId: integer("blocked_id").notNull(),
  kind: text("kind", { enum: ["mute", "block"] }).notNull().default("block"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const chatMutes = sqliteTable("chat_mutes", {
  accountId: integer("account_id").primaryKey(),
  mutedUntil: integer("muted_until", { mode: "timestamp_ms" }).notNull(),
  reason: text("reason").notNull().default(""),
  mutedBy: integer("muted_by"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const parties = sqliteTable("parties", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  leaderId: integer("leader_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const partyMembers = sqliteTable("party_members", {
  partyId: integer("party_id").notNull(),
  accountId: integer("account_id").notNull(),
  joinedAt: integer("joined_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const partyInvites = sqliteTable("party_invites", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  partyId: integer("party_id").notNull(),
  fromId: integer("from_id").notNull(),
  toId: integer("to_id").notNull(),
  status: text("status", { enum: ["pending", "accepted", "declined"] }).notNull().default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const guilds = sqliteTable("guilds", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  nameLower: text("name_lower").notNull(),
  description: text("description").notNull().default(""),
  leaderId: integer("leader_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const guildMembers = sqliteTable("guild_members", {
  guildId: integer("guild_id").notNull(),
  accountId: integer("account_id").notNull(),
  role: text("role", { enum: ["leader", "officer", "member"] }).notNull().default("member"),
  joinedAt: integer("joined_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const guildInvites = sqliteTable("guild_invites", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  guildId: integer("guild_id").notNull(),
  fromId: integer("from_id").notNull(),
  toId: integer("to_id").notNull(),
  status: text("status", { enum: ["pending", "accepted", "declined"] }).notNull().default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const bossEncounters = sqliteTable("boss_encounters", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bossId: text("boss_id").notNull().default("ice_dragon_coop"),
  status: text("status", { enum: ["active", "defeated", "expired"] }).notNull().default("active"),
  hp: integer("hp").notNull(),
  maxHp: integer("max_hp").notNull(),
  startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  endsAt: integer("ends_at", { mode: "timestamp_ms" }).notNull(),
  defeatedAt: integer("defeated_at", { mode: "timestamp_ms" }),
});
export const bossDamage = sqliteTable("boss_damage", {
  encounterId: integer("encounter_id").notNull(),
  accountId: integer("account_id").notNull(),
  heroName: text("hero_name").notNull(),
  damage: integer("damage").notNull().default(0),
  hits: integer("hits").notNull().default(0),
  lastHitAt: integer("last_hit_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date(0)),
  rewarded: integer("rewarded").notNull().default(0),
});

// ---- Phase 5 world expansion ----
export const workshopProjects = sqliteTable("workshop_projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  cycle: integer("cycle").notNull(),
  name: text("name").notNull(),
  goal: integer("goal").notNull(),
  progress: integer("progress").notNull().default(0),
  status: text("status", { enum: ["active", "complete"] }).notNull().default("active"),
  startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  completedAt: integer("completed_at", { mode: "timestamp_ms" }),
});
export const workshopContributions = sqliteTable("workshop_contributions", {
  projectId: integer("project_id").notNull(),
  accountId: integer("account_id").notNull(),
  heroName: text("hero_name").notNull(),
  amount: integer("amount").notNull().default(0),
  rewarded: integer("rewarded").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const arenaQueue = sqliteTable("arena_queue", {
  accountId: integer("account_id").primaryKey(),
  heroName: text("hero_name").notNull(),
  rating: integer("rating").notNull(),
  queuedAt: integer("queued_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const arenaMatches = sqliteTable("arena_matches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  aId: integer("a_id").notNull(),
  bId: integer("b_id").notNull(),
  aName: text("a_name").notNull(),
  bName: text("b_name").notNull(),
  aChoice: text("a_choice"),
  bChoice: text("b_choice"),
  aScore: integer("a_score").notNull().default(0),
  bScore: integer("b_score").notNull().default(0),
  round: integer("round").notNull().default(1),
  status: text("status", { enum: ["active", "complete", "forfeit"] }).notNull().default("active"),
  winnerId: integer("winner_id"),
  rewarded: integer("rewarded").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const auditLog = sqliteTable("audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id"),
  targetAccountId: integer("target_account_id"),
  action: text("action").notNull(),
  detail: text("detail").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// ---- Phase 6 economy / events / rewards ----
export const rewardClaims = sqliteTable("reward_claims", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id").notNull(),
  claimKey: text("claim_key").notNull(),
  kind: text("kind").notNull(),
  detail: text("detail").notNull().default(""),
  gold: integer("gold").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const purchases = sqliteTable("purchases", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id").notNull(),
  cosmeticId: text("cosmetic_id").notNull(),
  priceGold: integer("price_gold").notNull(),
  currency: text("currency").notNull().default("SNOW_GOLD"),
  status: text("status", { enum: ["completed", "reversed"] }).notNull().default("completed"),
  reversedAt: integer("reversed_at", { mode: "timestamp_ms" }),
  reversedBy: integer("reversed_by"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const marketTransactions = sqliteTable("market_transactions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sellerId: integer("seller_id").notNull(),
  buyerId: integer("buyer_id").notNull(),
  itemId: text("item_id").notNull(),
  qty: integer("qty").notNull(),
  price: integer("price").notNull(),
  fee: integer("fee").notNull().default(0),
  status: text("status", { enum: ["completed", "reversed"] }).notNull().default("completed"),
  reversedAt: integer("reversed_at", { mode: "timestamp_ms" }),
  reversedBy: integer("reversed_by"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const communityGoals = sqliteTable("community_goals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind").notNull(),
  cycle: integer("cycle").notNull(),
  name: text("name").notNull(),
  goal: integer("goal").notNull(),
  progress: integer("progress").notNull().default(0),
  status: text("status", { enum: ["active", "complete"] }).notNull().default("active"),
  startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  completedAt: integer("completed_at", { mode: "timestamp_ms" }),
});
export const communityContributions = sqliteTable("community_contributions", {
  goalId: integer("goal_id").notNull(),
  accountId: integer("account_id").notNull(),
  heroName: text("hero_name").notNull(),
  amount: integer("amount").notNull().default(0),
  rewarded: integer("rewarded").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const sponsorships = sqliteTable("sponsorships", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  brand: text("brand").notNull(),
  contact: text("contact").notNull().default(""),
  status: text("status", { enum: ["prospect", "active", "ended"] }).notNull().default("prospect"),
  valueNote: text("value_note").notNull().default(""),
  startsAt: integer("starts_at", { mode: "timestamp_ms" }),
  endsAt: integer("ends_at", { mode: "timestamp_ms" }),
  notes: text("notes").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// ---- Phase 7 admin command center ----
export const playerReports = sqliteTable("player_reports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  reporterId: integer("reporter_id").notNull(),
  reportedId: integer("reported_id").notNull(),
  reason: text("reason").notNull(),
  detail: text("detail").notNull().default(""),
  status: text("status", { enum: ["open", "resolved", "dismissed"] }).notNull().default("open"),
  resolution: text("resolution").notNull().default(""),
  resolvedBy: integer("resolved_by"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
});
export const securityEvents = sqliteTable("security_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id"),
  kind: text("kind").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const customQuests = sqliteTable("custom_quests", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").notNull().default("Admin"),
  description: text("description").notNull().default(""),
  counter: text("counter").notNull(),
  target: integer("target").notNull().default(1),
  skill: text("skill").notNull().default("exploration"),
  xp: integer("xp").notNull().default(50),
  gold: integer("gold").notNull().default(50),
  region: text("region").notNull().default("village"),
  active: integer("active").notNull().default(1),
  createdBy: integer("created_by"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const customEvents = sqliteTable("custom_events", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  icon: text("icon").notNull().default("🎄"),
  description: text("description").notNull().default(""),
  rules: text("rules").notNull().default(""),
  counter: text("counter").notNull(),
  target: integer("target").notNull().default(1),
  gold: integer("gold").notNull().default(50),
  itemId: text("item_id"),
  startsAt: integer("starts_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  endsAt: integer("ends_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  active: integer("active").notNull().default(1),
  createdBy: integer("created_by"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const customCosmetics = sqliteTable("custom_cosmetics", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  icon: text("icon").notNull().default("🎀"),
  category: text("category").notNull().default("character"),
  description: text("description").notNull().default(""),
  priceGold: integer("price_gold").notNull().default(500),
  available: integer("available").notNull().default(1),
  createdBy: integer("created_by"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const sponsorPayments = sqliteTable("sponsor_payments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sponsorId: integer("sponsor_id").notNull(),
  amountMinor: integer("amount_minor").notNull(),
  currency: text("currency").notNull().default("USD"),
  reference: text("reference").notNull().default(""),
  verifiedBy: integer("verified_by"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const sponsorImpressions = sqliteTable("sponsor_impressions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sponsorId: integer("sponsor_id").notNull(),
  accountId: integer("account_id").notNull(),
  day: text("day").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const backupRecords = sqliteTable("backup_records", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind").notNull().default("manual"),
  checksum: text("checksum").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  tableCounts: text("table_counts").notNull().default("{}"),
  payload: text("payload").notNull(),
  verified: integer("verified").notNull().default(0),
  restoreTestedAt: integer("restore_tested_at", { mode: "timestamp_ms" }),
  restoreResult: text("restore_result").notNull().default(""),
  createdBy: integer("created_by"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// ---- Phase 8 public beta ----
export const betaInvites = sqliteTable("beta_invites", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  codeHash: text("code_hash").notNull(),
  label: text("label").notNull().default(""),
  maxUses: integer("max_uses").notNull().default(1),
  uses: integer("uses").notNull().default(0),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  revoked: integer("revoked").notNull().default(0),
  createdBy: integer("created_by"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
export const supportTickets = sqliteTable("support_tickets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id").notNull(),
  kind: text("kind", { enum: ["bug", "support"] }).notNull().default("support"),
  category: text("category").notNull().default("other"),
  title: text("title").notNull(),
  detail: text("detail").notNull().default(""),
  status: text("status", { enum: ["open", "in_progress", "resolved", "closed"] }).notNull().default("open"),
  staffReply: text("staff_reply").notNull().default(""),
  repliedBy: integer("replied_by"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
