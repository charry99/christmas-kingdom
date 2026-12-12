// Christmas Kingdom — Live Operations & Game Management (Beta 0.11.0).
//
// Pure, testable logic for the live-operations platform: risk alerts with
// evidence, economy source/sink analytics, marketplace price monitoring,
// support statistics, two-person approval classification, config snapshots,
// API timing percentiles and daily/weekly operations reports.
//
// Storage: NO schema migration (the verified admin backup is still pending
// the owner's Super Admin action, so migrations stay gated). All new state
// lives in one settings key, `liveops_state_v1`, parsed defensively here.
// Everything is derived from real database rows; nothing is fabricated.
// Real-money revenue stays $0 while payments are disabled.

export const EVENT_KINDS = [
  "seasonal_campaign", "boss_competition", "guild_tournament",
  "daily_challenge", "weekly_challenge", "community_event",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export const EVENT_KIND_LABELS: Record<EventKind, string> = {
  seasonal_campaign: "Seasonal campaign",
  boss_competition: "Boss competition",
  guild_tournament: "Guild tournament",
  daily_challenge: "Daily challenge",
  weekly_challenge: "Weekly challenge",
  community_event: "Community event",
};

export const SUPPORT_CATEGORIES = [
  "gameplay", "account", "account_recovery", "economy", "purchase_dispute",
  "refund_request", "moderation_appeal", "multiplayer", "technical", "other",
] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];
export const SUPPORT_CATEGORY_LABELS: Record<string, string> = {
  gameplay: "Gameplay", account: "Account", account_recovery: "Account recovery",
  economy: "SNOW GOLD / marketplace", purchase_dispute: "Purchase dispute",
  refund_request: "Refund request", moderation_appeal: "Moderation appeal",
  multiplayer: "Multiplayer / chat", technical: "Technical / loading", other: "Other",
};

export const TICKET_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];
/** Default triage priority by category when staff have not set one. */
export function defaultTicketPriority(category: string, kind: string): TicketPriority {
  if (category === "account_recovery" || category === "refund_request"
    || category === "purchase_dispute") return "high";
  if (category === "moderation_appeal") return "normal";
  if (kind === "bug" && category === "technical") return "high";
  return "normal";
}
/** Hours an open ticket may wait before it counts as an SLA breach. */
export const TICKET_SLA_HOURS: Record<TicketPriority, number> = {
  urgent: 24, high: 48, normal: 120, low: 240,
};

// ---- persisted live-ops state (settings JSON, bounded + pruned) ----
export interface ApprovalRequest {
  id: string;
  action: string;
  args: Record<string, unknown>;
  argsHash: string;
  summary: string;
  requestedBy: number;
  requestedByName: string;
  at: number;
  expiresAt: number;
  status: "pending" | "approved" | "rejected" | "executed" | "expired";
  decidedBy: number | null;
  decidedByName: string | null;
  decidedAt: number | null;
  decisionNote: string;
  executedAt: number | null;
  executedBy: number | null;
}
export interface TicketMeta {
  priority: TicketPriority | null;
  assigneeId: number | null;
  internalNotes: { by: number; byName: string; at: number; text: string }[];
}
export interface EventMeta {
  kind: EventKind;
  rewardBadge: string | null;
  rewardCosmetic: string | null;
}
export interface ConfigSnapshot {
  id: string;
  label: string;
  at: number;
  by: number;
  byName: string;
  settings: Record<string, string>;
}
export interface OpsReport {
  kind: "daily" | "weekly";
  at: number;
  generatedBy: string;
  text: string;
}
export interface LiveOpsState {
  twoPersonApproval: boolean;
  approvals: ApprovalRequest[];
  alertAcks: Record<string, { by: number; byName: string; at: number; note: string }>;
  ticketMeta: Record<string, TicketMeta>;
  eventMeta: Record<string, EventMeta>;
  configSnapshots: ConfigSnapshot[];
  reports: OpsReport[];
}

export function emptyLiveOpsState(): LiveOpsState {
  return {
    // On by default; it only bites when at least two staff accounts exist,
    // so a sole Super Admin operator is never deadlocked (see actions.ts).
    twoPersonApproval: true,
    approvals: [], alertAcks: {}, ticketMeta: {}, eventMeta: {},
    configSnapshots: [], reports: [],
  };
}

const isRec = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback = 0): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;
const str = (v: unknown, fallback = ""): string => typeof v === "string" ? v : fallback;

export function parseLiveOpsState(raw: string | null): LiveOpsState {
  const state = emptyLiveOpsState();
  if (!raw) return state;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return state; }
  if (!isRec(parsed)) return state;
  if (typeof parsed.twoPersonApproval === "boolean") {
    state.twoPersonApproval = parsed.twoPersonApproval;
  }
  if (Array.isArray(parsed.approvals)) {
    state.approvals = parsed.approvals.filter(isRec).map((a) => ({
      id: str(a.id), action: str(a.action),
      args: isRec(a.args) ? a.args : {}, argsHash: str(a.argsHash),
      summary: str(a.summary), requestedBy: num(a.requestedBy),
      requestedByName: str(a.requestedByName), at: num(a.at),
      expiresAt: num(a.expiresAt),
      status: (["pending", "approved", "rejected", "executed", "expired"]
        .includes(str(a.status)) ? str(a.status) : "pending") as ApprovalRequest["status"],
      decidedBy: typeof a.decidedBy === "number" ? a.decidedBy : null,
      decidedByName: typeof a.decidedByName === "string" ? a.decidedByName : null,
      decidedAt: typeof a.decidedAt === "number" ? a.decidedAt : null,
      decisionNote: str(a.decisionNote),
      executedAt: typeof a.executedAt === "number" ? a.executedAt : null,
      executedBy: typeof a.executedBy === "number" ? a.executedBy : null,
    })).filter((a) => a.id && a.action);
  }
  if (isRec(parsed.alertAcks)) {
    for (const [k, v] of Object.entries(parsed.alertAcks)) {
      if (isRec(v)) {
        state.alertAcks[k] = {
          by: num(v.by), byName: str(v.byName), at: num(v.at), note: str(v.note),
        };
      }
    }
  }
  if (isRec(parsed.ticketMeta)) {
    for (const [k, v] of Object.entries(parsed.ticketMeta)) {
      if (!isRec(v)) continue;
      state.ticketMeta[k] = {
        priority: (TICKET_PRIORITIES as readonly string[]).includes(str(v.priority))
          ? str(v.priority) as TicketPriority : null,
        assigneeId: typeof v.assigneeId === "number" ? v.assigneeId : null,
        internalNotes: Array.isArray(v.internalNotes)
          ? v.internalNotes.filter(isRec).map((n) => ({
            by: num(n.by), byName: str(n.byName), at: num(n.at),
            text: str(n.text).slice(0, 500),
          })).slice(-20)
          : [],
      };
    }
  }
  if (isRec(parsed.eventMeta)) {
    for (const [k, v] of Object.entries(parsed.eventMeta)) {
      if (!isRec(v)) continue;
      state.eventMeta[k] = {
        kind: (EVENT_KINDS as readonly string[]).includes(str(v.kind))
          ? str(v.kind) as EventKind : "seasonal_campaign",
        rewardBadge: typeof v.rewardBadge === "string" && v.rewardBadge ? v.rewardBadge : null,
        rewardCosmetic: typeof v.rewardCosmetic === "string" && v.rewardCosmetic
          ? v.rewardCosmetic : null,
      };
    }
  }
  if (Array.isArray(parsed.configSnapshots)) {
    state.configSnapshots = parsed.configSnapshots.filter(isRec).map((s) => ({
      id: str(s.id), label: str(s.label), at: num(s.at), by: num(s.by),
      byName: str(s.byName),
      settings: isRec(s.settings)
        ? Object.fromEntries(Object.entries(s.settings)
          .filter(([, v]) => typeof v === "string") as [string, string][])
        : {},
    })).filter((s) => s.id);
  }
  if (Array.isArray(parsed.reports)) {
    state.reports = parsed.reports.filter(isRec).map((r) => ({
      kind: r.kind === "weekly" ? "weekly" as const : "daily" as const,
      at: num(r.at), generatedBy: str(r.generatedBy), text: str(r.text).slice(0, 20000),
    })).filter((r) => r.at > 0 && r.text);
  }
  return pruneLiveOpsState(state, Date.now());
}

/** Bounded growth: approvals/reports/acks/snapshots are pruned on save. */
export function pruneLiveOpsState(state: LiveOpsState, now: number): LiveOpsState {
  for (const a of state.approvals) {
    if ((a.status === "pending" || a.status === "approved") && a.expiresAt < now) {
      a.status = "expired";
    }
  }
  state.approvals = state.approvals
    .filter((a) => a.status === "pending" || a.status === "approved"
      || now - a.at < 90 * 24 * 3600_000)
    .slice(-100);
  const ackCutoff = now - 30 * 24 * 3600_000;
  for (const [k, v] of Object.entries(state.alertAcks)) {
    if (v.at < ackCutoff) delete state.alertAcks[k];
  }
  state.configSnapshots = state.configSnapshots.slice(-10);
  const daily = state.reports.filter((r) => r.kind === "daily").slice(-14);
  const weekly = state.reports.filter((r) => r.kind === "weekly").slice(-8);
  state.reports = [...daily, ...weekly].sort((a, b) => a.at - b.at);
  return state;
}

// ---- two-person approval classification ----
/** Sensitive actions that need a second staff member when the control is on. */
export function isSensitiveAdminAction(
  action: string, args: Record<string, unknown>,
): boolean {
  switch (action) {
    case "set_role": case "reset_character": case "reverse_purchase":
    case "reverse_market": case "sponsor_delete": case "sponsor_payment_add":
    case "custom_event_delete":
      return true;
    case "set_disabled": return args.disabled === true;
    case "grant_gold": return typeof args.amount === "number" && args.amount > 1000;
    case "grant_item": return typeof args.amount === "number" && args.amount > 5;
    case "maintenance_toggle": return args.enabled === true;
    case "beta_set_mode": return args.betaMode === "open";
    default: return false;
  }
}
export function approvalSummary(
  action: string, args: Record<string, unknown>, targetName: string | null,
): string {
  const target = targetName ? ` on ${targetName}` : "";
  switch (action) {
    case "grant_gold":
      return `Grant ${String(args.amount ?? "?")} SNOW GOLD${target}: ${str(args.notes)}`;
    case "grant_item":
      return `Grant ${String(args.amount ?? 1)}× ${str(args.item)}${target}: ${str(args.notes)}`;
    case "set_role": return `Set role of ${targetName ?? "account"} to ${str(args.role)}`;
    case "set_disabled": return `Suspend ${targetName ?? "account"}`;
    case "reset_character": return `Reset hero of ${targetName ?? "account"} (deletes progress)`;
    case "maintenance_toggle": return "Switch maintenance mode ON (blocks players)";
    case "beta_set_mode": return "Open public beta registration";
    case "reverse_purchase": return `Reverse cosmetic purchase #${String(args.purchaseId ?? "?")}`;
    case "reverse_market": return `Reverse marketplace sale #${String(args.transactionId ?? "?")}`;
    case "sponsor_delete": return `Delete sponsor #${String(args.sponsorId ?? "?")}`;
    case "sponsor_payment_add":
      return `Record sponsor payment ${String(args.amountMinor ?? "?")} minor units ${str(args.currency)}`;
    case "custom_event_delete": return `Delete custom event ${str(args.customEventId)}`;
    default: return action;
  }
}
/** Args that may be stored in an approval request (never credentials). */
export function storableApprovalArgs(
  args: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args)) {
    if (k === "sessionToken" || k === "requestId" || k === "approvalId") continue;
    if (v === undefined) continue;
    out[k] = v;
  }
  return out;
}
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

// ---- economy analytics (ledger-note categorisation) ----
export type LedgerCategory =
  | "quests" | "events" | "combat" | "daily_rewards" | "marketplace"
  | "npc_trade" | "cosmetics" | "admin_grants" | "referrals_creators"
  | "workshop_deliveries" | "arena" | "tutorial_season_pass" | "other";
export function categorizeLedgerNote(note: string): LedgerCategory {
  const n = note.toLowerCase();
  if (n.startsWith("admin grant")) return "admin_grants";
  if (n.startsWith("quest:") || n.includes("achievement:")) return "quests";
  if (n.startsWith("event") || n.includes("12 days") || n.includes("gift hunt")
    || n.includes("expedition") || n.includes("season tier")
    || n.includes("tree festival") || n.includes("gift factory")
    || n.includes("delivered lost present")) return "events";
  if (n.startsWith("defeated") || n.includes("dungeon")) return "combat";
  if (n.includes("daily gift") || n.includes("welcome back")
    || n.includes("launch") || n.includes("weekly challenge")
    || n.includes("guild mission")) return "daily_rewards";
  if (n.includes("marketplace") || n.includes("listing")) return "marketplace";
  if (n.startsWith("bought ") || n.startsWith("sold ")
    || n.includes("village inn")) return "npc_trade";
  if (n.startsWith("cosmetic:")) return "cosmetics";
  if (n.includes("referral") || n.includes("creator")) return "referrals_creators";
  if (n.includes("workshop") || n.includes("delivery")) return "workshop_deliveries";
  if (n.includes("arena") || n.includes("snowball duel")) return "arena";
  if (n.startsWith("tutorial:") || n.includes("season pass")) return "tutorial_season_pass";
  return "other";
}

export interface LedgerLike { accountId: number | null; amount: number; note: string; at: number }
export interface ClaimLike { accountId: number; claimKey: string; kind: string; gold: number; at: number }

export function economyBreakdown(ledger: LedgerLike[], now: number) {
  const windows = { d7: now - 7 * 24 * 3600_000, d30: now - 30 * 24 * 3600_000 };
  const byCategory = new Map<LedgerCategory, {
    source7: number; sink7: number; source30: number; sink30: number; tx30: number;
  }>();
  for (const l of ledger) {
    if (l.at < windows.d30) continue;
    const cat = categorizeLedgerNote(l.note);
    const entry = byCategory.get(cat)
      ?? { source7: 0, sink7: 0, source30: 0, sink30: 0, tx30: 0 };
    entry.tx30 += 1;
    if (l.amount > 0) entry.source30 += l.amount; else entry.sink30 += -l.amount;
    if (l.at >= windows.d7) {
      if (l.amount > 0) entry.source7 += l.amount; else entry.sink7 += -l.amount;
    }
    byCategory.set(cat, entry);
  }
  const categories = [...byCategory.entries()]
    .map(([category, v]) => ({ category, ...v, net7: v.source7 - v.sink7, net30: v.source30 - v.sink30 }))
    .sort((a, b) => (b.source30 + b.sink30) - (a.source30 + a.sink30));
  // Daily net issuance for the last 14 UTC days (inflation trend).
  const dailyNet: { day: string; earned: number; spent: number; net: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const start = Date.UTC(
      new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(),
      new Date(now).getUTCDate() - i);
    const rows = ledger.filter((l) => l.at >= start && l.at < start + 86400000);
    const earned = rows.filter((l) => l.amount > 0).reduce((s, l) => s + l.amount, 0);
    const spent = rows.filter((l) => l.amount < 0).reduce((s, l) => s - l.amount, 0);
    dailyNet.push({
      day: new Date(start).toISOString().slice(0, 10), earned, spent, net: earned - spent,
    });
  }
  return { categories, dailyNet };
}

export function rewardDistribution(claims: ClaimLike[], now: number) {
  const since = now - 30 * 24 * 3600_000;
  const byKind = new Map<string, { claims: number; gold: number; players: Set<number> }>();
  for (const c of claims) {
    if (c.at < since) continue;
    const entry = byKind.get(c.kind) ?? { claims: 0, gold: 0, players: new Set<number>() };
    entry.claims += 1; entry.gold += c.gold; entry.players.add(c.accountId);
    byKind.set(c.kind, entry);
  }
  return [...byKind.entries()]
    .map(([kind, v]) => ({ kind, claims: v.claims, gold: v.gold, players: v.players.size }))
    .sort((a, b) => b.gold - a.gold);
}

// ---- marketplace price monitoring ----
export interface ListingLike {
  id: number; accountId: number | null; itemId: string; qty: number; price: number;
}
export function marketPriceStats(
  listings: ListingLike[], baseSell: Record<string, number>,
) {
  const byItem = new Map<string, ListingLike[]>();
  for (const l of listings) {
    const arr = byItem.get(l.itemId) ?? [];
    arr.push(l); byItem.set(l.itemId, arr);
  }
  const items = [...byItem.entries()].map(([itemId, rows]) => {
    const prices = rows.map((r) => r.price).sort((a, b) => a - b);
    const median = prices[Math.floor(prices.length / 2)] ?? 0;
    return {
      itemId, listings: rows.length,
      units: rows.reduce((s, r) => s + r.qty, 0),
      min: prices[0] ?? 0, median, max: prices[prices.length - 1] ?? 0,
      npcSell: baseSell[itemId] ?? null,
    };
  }).sort((a, b) => b.listings - a.listings);
  // Outliers: priced far above both the item median and the NPC sell value —
  // the classic wash-trading / gold-transfer signature. Evidence, not proof.
  const outliers: { listingId: number; itemId: string; price: number; median: number; npcSell: number | null; accountId: number | null; reason: string }[] = [];
  for (const item of items) {
    for (const row of byItem.get(item.itemId) ?? []) {
      const aboveMedian = item.median > 0 && row.price >= item.median * 5 && row.price >= 500;
      const aboveNpc = item.npcSell !== null && item.npcSell > 0
        && row.price >= item.npcSell * 20 && row.price >= 1000;
      if (aboveMedian || aboveNpc) {
        outliers.push({
          listingId: row.id, itemId: row.itemId, price: row.price,
          median: item.median, npcSell: item.npcSell, accountId: row.accountId,
          reason: aboveMedian
            ? `${row.price} is ≥5× the median listing price (${item.median})`
            : `${row.price} is ≥20× the NPC sell value (${item.npcSell})`,
        });
      }
    }
  }
  return { items: items.slice(0, 30), outliers: outliers.slice(0, 20) };
}

// ---- risk alerts (anti-cheat / fraud / operations) ----
export type AlertSeverity = "critical" | "high" | "medium" | "low";
export interface RiskAlert {
  key: string;
  severity: AlertSeverity;
  kind: string;
  title: string;
  evidence: string;
  accountId: number | null;
  at: number;
}
export interface AlertInput {
  now: number;
  ledger: LedgerLike[];
  claims: ClaimLike[];
  market: { sellerId: number; buyerId: number; price: number; at: number; status: string }[];
  listings: ListingLike[];
  baseSell: Record<string, number>;
  security: { accountId: number | null; kind: string; detail: string; at: number }[];
  referralFlagged: number;
  negativeBalances: number;
  duplicateClaimKeys: number;
  ledgerMismatches: number;
  backup: { count: number; lastAt: number | null; lastVerified: boolean; schedule: string };
  maintenance: boolean;
  openTickets: number;
  slaBreaches: number;
  nameOf: (id: number | null) => string;
}

export function detectRiskAlerts(input: AlertInput): RiskAlert[] {
  const { now } = input;
  const alerts: RiskAlert[] = [];
  const day = 24 * 3600_000;
  const push = (a: RiskAlert) => alerts.push(a);

  if (input.negativeBalances > 0) {
    push({
      key: "integrity:negative_balances", severity: "critical", kind: "integrity",
      title: "Negative SNOW GOLD balances",
      evidence: `${input.negativeBalances} hero(es) below zero — the ledger gateway should make this impossible. Investigate before any grant or reversal.`,
      accountId: null, at: now,
    });
  }
  if (input.ledgerMismatches > 0) {
    push({
      key: "integrity:ledger_mismatch", severity: "critical", kind: "integrity",
      title: "Ledger does not reconcile with balances",
      evidence: `${input.ledgerMismatches} hero balance(s) differ from their ledger sum / last balance-after. Possible partial write. Run the integrity check in Security.`,
      accountId: null, at: now,
    });
  }
  if (input.duplicateClaimKeys > 0) {
    push({
      key: "integrity:duplicate_claims", severity: "high", kind: "duplicate_rewards",
      title: "Duplicate reward claim keys",
      evidence: `${input.duplicateClaimKeys} duplicated (account, claim key) pair(s) — once-only rewards may have paid twice.`,
      accountId: null, at: now,
    });
  }
  // Large single credits + 24h inflow + automated-farming rate.
  const inflow24 = new Map<number, number>();
  const creditsLastHour = new Map<number, number>();
  const claims24 = new Map<number, number>();
  for (const l of input.ledger) {
    if (l.accountId === null || l.amount <= 0) continue;
    if (now - l.at < day) inflow24.set(l.accountId, (inflow24.get(l.accountId) ?? 0) + l.amount);
    if (now - l.at < 3600_000) {
      creditsLastHour.set(l.accountId, (creditsLastHour.get(l.accountId) ?? 0) + 1);
    }
    if (l.amount >= 5000 && now - l.at < 7 * day) {
      push({
        key: `large_credit:${l.accountId}:${l.at}`, severity: "medium",
        kind: "abnormal_transaction", title: "Large single credit (7d)",
        evidence: `${input.nameOf(l.accountId)} received ${l.amount} SNOW GOLD — “${l.note}” at ${new Date(l.at).toISOString()}.`,
        accountId: l.accountId, at: l.at,
      });
    }
  }
  for (const [id, amt] of inflow24) {
    if (amt >= 5000) {
      push({
        key: `inflow24:${id}:${new Date(now).toISOString().slice(0, 10)}`,
        severity: "high", kind: "abnormal_transaction",
        title: "High gold inflow (24h)",
        evidence: `${input.nameOf(id)} earned ${amt} SNOW GOLD in 24h. Review their ledger in Players → Inspect before acting.`,
        accountId: id, at: now,
      });
    }
  }
  for (const [id, n] of creditsLastHour) {
    if (n >= 40) {
      push({
        key: `farming:${id}:${new Date(now).toISOString().slice(0, 13)}`,
        severity: "medium", kind: "automated_farming",
        title: "Possible automated farming",
        evidence: `${input.nameOf(id)} received ${n} separate gold credits in the last hour (threshold 40). Sustained machine-rate rewards; check claim kinds and chat activity.`,
        accountId: id, at: now,
      });
    }
  }
  for (const c of input.claims) {
    if (now - c.at < day) claims24.set(c.accountId, (claims24.get(c.accountId) ?? 0) + 1);
  }
  for (const [id, n] of claims24) {
    if (n >= 20) {
      push({
        key: `claim_burst:${id}:${new Date(now).toISOString().slice(0, 10)}`,
        severity: "medium", kind: "duplicate_rewards",
        title: "Many reward claims (24h)",
        evidence: `${input.nameOf(id)} made ${n} reward claims in 24h. Review claim keys for duplicates or scripted claiming.`,
        accountId: id, at: now,
      });
    }
  }
  // Marketplace manipulation: repeated pairs (wash trading) + price outliers.
  const pairCounts = new Map<string, { n: number; volume: number }>();
  for (const t of input.market) {
    if (t.status !== "completed") continue;
    const key = [t.sellerId, t.buyerId].sort((a, b) => a - b).join(":");
    const entry = pairCounts.get(key) ?? { n: 0, volume: 0 };
    entry.n += 1; entry.volume += t.price; pairCounts.set(key, entry);
  }
  for (const [pair, v] of pairCounts) {
    if (v.n >= 10) {
      const [a, b] = pair.split(":").map(Number);
      push({
        key: `wash:${pair}`, severity: "medium", kind: "marketplace_manipulation",
        title: "Repeated marketplace pair",
        evidence: `${input.nameOf(a ?? null)} and ${input.nameOf(b ?? null)} traded ${v.n} times (${v.volume} SNOW GOLD volume) — possible wash trading or gold transfer. Review sale prices against NPC values.`,
        accountId: null, at: now,
      });
    }
  }
  for (const o of marketPriceStats(input.listings, input.baseSell).outliers) {
    push({
      key: `price_outlier:${o.listingId}`, severity: "low",
      kind: "marketplace_manipulation", title: "Marketplace price outlier",
      evidence: `Listing #${o.listingId} (${o.itemId}) by ${input.nameOf(o.accountId)}: ${o.reason}. A high price alone is not abuse; it matters if it sells to a connected account.`,
      accountId: o.accountId, at: now,
    });
  }
  // Security-event driven alerts.
  const sec24 = input.security.filter((e) => now - e.at < day);
  const failedLogins = sec24.filter((e) => e.kind === "login_failed").length;
  if (failedLogins >= 20) {
    push({
      key: `login_failures:${new Date(now).toISOString().slice(0, 10)}`,
      severity: "high", kind: "account_attack", title: "Failed-login spike",
      evidence: `${failedLogins} failed logins in 24h — possible credential stuffing. Check Security tab for targeted accounts.`,
      accountId: null, at: now,
    });
  }
  const adminDenied = sec24.filter((e) => e.kind === "admin_denied");
  if (adminDenied.length > 0) {
    push({
      key: `admin_denied:${new Date(now).toISOString().slice(0, 10)}`,
      severity: "medium", kind: "privilege_probe", title: "Admin access denied",
      evidence: `${adminDenied.length} denied admin attempt(s) in 24h. Latest: ${adminDenied[0]?.detail ?? ""}`,
      accountId: adminDenied[0]?.accountId ?? null, at: adminDenied[0]?.at ?? now,
    });
  }
  const movement = sec24.filter((e) => e.kind === "suspicious_movement");
  if (movement.length > 0) {
    push({
      key: `movement:${new Date(now).toISOString().slice(0, 10)}`,
      severity: "medium", kind: "suspicious_movement", title: "Suspicious movement attempts",
      evidence: `${movement.length} teleport-speed movement attempt(s) in 24h (server speed budget blocked the excess). Latest: ${movement[0]?.detail ?? ""}`,
      accountId: movement[0]?.accountId ?? null, at: movement[0]?.at ?? now,
    });
  }
  const actionErrors = sec24.filter((e) => e.kind === "action_error").length;
  if (actionErrors >= 5) {
    push({
      key: `action_errors:${new Date(now).toISOString().slice(0, 10)}`,
      severity: "medium", kind: "server_errors", title: "Server action errors",
      evidence: `${actionErrors} unhandled action error(s) in 24h. See error monitoring in Live Ops for the latest messages.`,
      accountId: null, at: now,
    });
  }
  if (input.referralFlagged > 0) {
    push({
      key: "referral_flagged", severity: "medium", kind: "referral_abuse",
      title: "Flagged referrals awaiting review",
      evidence: `${input.referralFlagged} referral(s) flagged for possible self-referral/duplicate accounts; rewards are withheld until staff review in Growth.`,
      accountId: null, at: now,
    });
  }
  // Backup health.
  if (input.backup.count === 0) {
    push({
      key: "backup:none", severity: "high", kind: "backup",
      title: "No backup exists",
      evidence: "No backup record has ever been created. Create and verify one in Admin → Backup; migrations and payment activation stay gated until then.",
      accountId: null, at: now,
    });
  } else if (input.backup.lastAt !== null && now - input.backup.lastAt > 7 * day) {
    push({
      key: "backup:stale", severity: "medium", kind: "backup",
      title: "Backup is stale",
      evidence: `Newest backup is ${Math.floor((now - input.backup.lastAt) / day)} days old (schedule: ${input.backup.schedule}). Create a fresh backup and run the restore test.`,
      accountId: null, at: input.backup.lastAt,
    });
  } else if (!input.backup.lastVerified) {
    push({
      key: "backup:unverified", severity: "low", kind: "backup",
      title: "Newest backup not verified",
      evidence: "The newest backup has not passed checksum verification. Verify it and run the isolated restore test in Admin → Backup.",
      accountId: null, at: input.backup.lastAt ?? now,
    });
  }
  if (input.maintenance) {
    push({
      key: "maintenance:on", severity: "low", kind: "operations",
      title: "Maintenance mode is ON",
      evidence: "Players are blocked from game actions. Turn it off in Admin → World when the work is done.",
      accountId: null, at: now,
    });
  }
  if (input.slaBreaches > 0) {
    push({
      key: "support:sla", severity: "medium", kind: "support",
      title: "Support tickets past SLA",
      evidence: `${input.slaBreaches} open ticket(s) older than their priority SLA (${input.openTickets} open in total). Triage in Beta & Support.`,
      accountId: null, at: now,
    });
  }
  const rank: Record<AlertSeverity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  return alerts.sort((a, b) => rank[a.severity] - rank[b.severity] || b.at - a.at)
    .slice(0, 50);
}

// ---- support statistics ----
export interface TicketLike {
  id: number; kind: string; category: string; status: string;
  createdAt: number; updatedAt: number;
}
export function supportStats(
  tickets: TicketLike[], meta: Record<string, TicketMeta>, now: number,
) {
  const open = tickets.filter((t) => t.status === "open" || t.status === "in_progress");
  const priorityOf = (t: TicketLike): TicketPriority =>
    meta[String(t.id)]?.priority ?? defaultTicketPriority(t.category, t.kind);
  const byCategory: Record<string, number> = {};
  const byPriority: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  for (const t of tickets) {
    byCategory[t.category] = (byCategory[t.category] ?? 0) + 1;
    byStatus[t.status] = (byStatus[t.status] ?? 0) + 1;
  }
  for (const t of open) {
    const p = priorityOf(t);
    byPriority[p] = (byPriority[p] ?? 0) + 1;
  }
  const slaBreaches = open.filter((t) =>
    now - t.createdAt > TICKET_SLA_HOURS[priorityOf(t)] * 3600_000).length;
  const resolved = tickets.filter((t) => t.status === "resolved" || t.status === "closed");
  const resolutionHours = resolved
    .map((t) => (t.updatedAt - t.createdAt) / 3600_000)
    .filter((h) => h >= 0);
  const medianResolution = resolutionHours.length
    ? [...resolutionHours].sort((a, b) => a - b)[Math.floor(resolutionHours.length / 2)] ?? null
    : null;
  const oldestOpenHours = open.length
    ? Math.round((now - Math.min(...open.map((t) => t.createdAt))) / 3600_000)
    : null;
  return {
    total: tickets.length, open: open.length,
    resolved: resolved.length, byCategory, byPriority, byStatus,
    slaBreaches, oldestOpenHours,
    medianResolutionHours: medianResolution === null
      ? null : Math.round(medianResolution * 10) / 10,
    unassigned: open.filter((t) => !meta[String(t.id)]?.assigneeId).length,
  };
}

// ---- API timing percentiles ----
export function timingStats(samples: number[]) {
  if (samples.length === 0) return { count: 0, avgMs: null, p50Ms: null, p95Ms: null, maxMs: null };
  const sorted = [...samples].sort((a, b) => a - b);
  const pct = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? null;
  return {
    count: samples.length,
    avgMs: Math.round(samples.reduce((s, v) => s + v, 0) / samples.length),
    p50Ms: pct(0.5), p95Ms: pct(0.95), maxMs: sorted[sorted.length - 1] ?? null,
  };
}

// ---- config snapshots (safe rollback of settings, never player data) ----
export const SNAPSHOT_SETTING_KEYS = [
  "marketplace_fee_pct", "season_reward_pct", "npc_price_pct",
  "npc_price_min_pct", "npc_price_max_pct", "reward_cap_gold",
  "resource_spawn_pct", "monster_difficulty_pct",
  "maintenance_mode", "maintenance_message", "beta_announcement",
  "backup_schedule", "backup_retention_days",
] as const;

// ---- daily / weekly operations reports ----
export interface OpsReportInput {
  kind: "daily" | "weekly";
  now: number;
  generatedBy: string;
  accounts: number; heroes: number; online: number; activeSessions: number;
  registrations24h: number; registrations7d: number;
  dau: number; wau: number; mau: number;
  circulation: number; earnedPeriod: number; spentPeriod: number;
  marketVolumePeriod: number; marketSalesPeriod: number;
  openTickets: number; ticketsPeriod: number; slaBreaches: number;
  securityEventsPeriod: number; failedLoginsPeriod: number; actionErrorsPeriod: number;
  eventClaimsPeriod: number; topEvents: { kind: string; claims: number; gold: number }[];
  alerts: { severity: string; title: string }[];
  revenueNote: string; expensesNote: string;
  backupNote: string; maintenance: boolean;
  apiNote: string;
}
export function buildOpsReport(input: OpsReportInput): string {
  const period = input.kind === "daily" ? "last 24 hours" : "last 7 days";
  const lines = [
    `# Christmas Kingdom ${input.kind} operations report — ${new Date(input.now).toISOString().slice(0, 10)}`,
    `Generated ${new Date(input.now).toISOString()} by ${input.generatedBy} from verified database records.`,
    "",
    "## Player activity",
    `- Registered accounts: ${input.accounts} (${input.heroes} heroes); new registrations: ${input.registrations24h} in 24h, ${input.registrations7d} in 7d.`,
    `- Online now: ${input.online}; active sessions: ${input.activeSessions}.`,
    `- Active players: DAU ${input.dau} · WAU ${input.wau} · MAU ${input.mau} (session/ledger/chat/login evidence).`,
    "",
    "## Game performance",
    `- ${input.apiNote}`,
    `- Maintenance mode: ${input.maintenance ? "ON" : "off"}.`,
    `- Server action errors (${period}): ${input.actionErrorsPeriod}.`,
    "",
    "## Economy health (SNOW GOLD, in-game coin only)",
    `- Circulation: ${input.circulation.toLocaleString()} SNOW GOLD.`,
    `- Earned ${input.earnedPeriod.toLocaleString()} / spent ${input.spentPeriod.toLocaleString()} (${period}); net ${(input.earnedPeriod - input.spentPeriod).toLocaleString()}.`,
    `- Marketplace: ${input.marketSalesPeriod} sale(s), ${input.marketVolumePeriod.toLocaleString()} SNOW GOLD volume (${period}).`,
    "",
    "## Support",
    `- Open tickets: ${input.openTickets} (${input.slaBreaches} past SLA); ${input.ticketsPeriod} new in ${period}.`,
    "",
    "## Security incidents",
    `- Security events (${period}): ${input.securityEventsPeriod}; failed logins: ${input.failedLoginsPeriod}.`,
    input.alerts.length
      ? `- Open risk alerts: ${input.alerts.map((a) => `[${a.severity}] ${a.title}`).join("; ")}.`
      : "- Open risk alerts: none.",
    "",
    "## Revenue and expenses (real money)",
    `- ${input.revenueNote}`,
    `- ${input.expensesNote}`,
    "",
    "## Event performance",
    `- Event reward claims (${period}): ${input.eventClaimsPeriod}.`,
    ...(input.topEvents.length
      ? input.topEvents.map((e) => `- ${e.kind}: ${e.claims} claim(s), ${e.gold.toLocaleString()} SNOW GOLD paid.`)
      : ["- No event claims in the period."]),
    "",
    "## Backup and recovery",
    `- ${input.backupNote}`,
  ];
  return lines.join("\n");
}
