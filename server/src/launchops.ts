// Christmas Kingdom — Public Launch & Revenue Operations (Beta 0.15.0).
//
// HARD RULES encoded here, not just documented:
// - Live payments stay DISABLED in production (commercial.ts
//   PAYMENTS_ENABLED = false, no provider, no keys). Every entry point in
//   this file takes an explicit `enabled` flag; production always passes
//   false, so orders, webhook events and refunds reject and grant nothing.
//   The flag exists so the ledger logic itself can be unit-tested in
//   isolation before any owner-approved provider exists. It is never a
//   runtime switch: enabling payments requires a code change, a verified
//   provider, signed webhooks, and the owner-approval checklist below.
// - No card details are ever stored. Orders carry only product, amount,
//   currency, provider ids and status.
// - SNOW GOLD never enters this file. Real-money revenue categories are
//   cosmetic / membership / season_pass / sponsorship, tracked separately
//   per currency; currencies are never mixed or converted.
// - Nothing here fabricates players, payments or revenue: empty ledgers
//   report honest zeroes.
//
// Storage (no schema migration this phase — verified backup still pending):
// the payment ledger and the owner-approval checklist live in the existing
// settings table as bounded JSON, like expenses/feedback before them.
// Dedicated tables are gated on verified backup + migration; see
// FINAL-LAUNCH-READINESS.md.

import {
  PAYMENTS_DISABLED_MESSAGE, productById,
  type OperatingExpense, type ProductKind,
} from "./commercial";

// ------------------------------------------------------- store collections
export interface StoreCollection {
  id: string;
  name: string;
  icon: string;
  desc: string;
  /** Cosmetic ids in the collection (SNOW GOLD store / earnable tracks). */
  cosmeticIds: string[];
  /** How the collection is obtained today. */
  availability: string;
}
export const STORE_COLLECTIONS: StoreCollection[] = [
  {
    id: "collection_eternal_winter", name: "Eternal Winter Collection", icon: "❄️",
    desc: "Season 1 outfit, snow fox companion, sleigh appearance, frost weapon skin and aurora theme.",
    cosmeticIds: ["cos_outfit_season_s1", "cos_pet_snow_fox", "cos_mount_season_s1", "cos_weapon_frost", "cos_theme_aurora"],
    availability: "Earned on the Eternal Winter Season 1 premium track (not on sale; staff test grants only).",
  },
  {
    id: "collection_aurora_nights", name: "Aurora Nights Collection", icon: "🌌",
    desc: "Aurora Night outfit, aurora weapon skin, snowflake halo and aurora reindeer appearance.",
    cosmeticIds: ["cos_outfit_aurora", "cos_weapon_aurora", "cos_char_halo", "cos_mount_aurora", "cos_bundle_aurora"],
    availability: "SNOW GOLD store, individually or as the Aurora Nights Bundle. Cosmetic only.",
  },
  {
    id: "collection_companions", name: "Companion Collection", icon: "🦊",
    desc: "Arctic fox, hearth cat, festive penguin, snowy owl and aurora owl companions.",
    cosmeticIds: ["cos_pet_fox", "cos_pet_cat", "cos_pet_penguin", "cos_pet_owl", "cos_pet_aurora_owl", "cos_bundle_companions"],
    availability: "SNOW GOLD store, individually or as the Companion Bundle. Cosmetic only.",
  },
  {
    id: "collection_festive_classics", name: "Festive Classics Collection", icon: "🎄",
    desc: "Crimson and evergreen outfits, gilded celebration outfit, golden sleigh and cottage decorations.",
    cosmeticIds: ["cos_outfit_crimson", "cos_outfit_evergreen", "cos_outfit_gilded", "cos_mount_sleigh", "cos_house_tree", "cos_bundle_starter"],
    availability: "SNOW GOLD store. The Starlight outfit stays earnable-only (12 Days of Christmas).",
  },
  {
    id: "collection_founder_member", name: "Founder & Member Collection", icon: "👑",
    desc: "Founder supporter outfit/theme/emote and Kingdom Membership outfit, theme, emote and golden sleigh.",
    cosmeticIds: ["cos_supporter_outfit", "cos_theme_founder", "cos_emote_snow_angel", "cos_member_outfit", "cos_theme_member", "cos_emote_member_wave", "cos_mount_member"],
    availability: "Not on sale. Membership/supporter architecture only until the owner approves payments.",
  },
];

// ---------------------------------------------------------- payment ledger
export type RevenueCategory = "cosmetic" | "membership" | "season_pass" | "sponsorship";
export const REVENUE_CATEGORIES: RevenueCategory[] =
  ["cosmetic", "membership", "season_pass", "sponsorship"];
export const REVENUE_CATEGORY_LABELS: Record<RevenueCategory, string> = {
  cosmetic: "Cosmetic sales (real money)",
  membership: "Membership revenue",
  season_pass: "Season pass revenue",
  sponsorship: "Sponsorship revenue",
};
export function revenueCategoryForKind(kind: ProductKind): RevenueCategory {
  if (kind === "membership") return "membership";
  if (kind === "season_pass") return "season_pass";
  return "cosmetic"; // cosmetic_bundle + supporter_pack
}

export type LedgerOrderStatus = "created" | "paid" | "failed" | "cancelled" | "refunded" | "partially_refunded";
export interface LedgerOrder {
  id: string;
  accountId: number;
  productId: string;
  category: RevenueCategory;
  amountMinor: number;
  currency: string;
  /** Provider fee recorded from the verified webhook/settlement, minor units. */
  feeMinor: number;
  refundedMinor: number;
  status: LedgerOrderStatus;
  idempotencyKey: string;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  createdAt: number;
  paidAt: number | null;
  refundedAt: number | null;
}
export interface LedgerEvent {
  /** Provider event id — the idempotency key for webhook delivery. */
  eventId: string;
  kind: "payment_succeeded" | "payment_failed" | "refund_succeeded";
  orderId: string;
  at: number;
}
export interface PaymentLedger {
  orders: LedgerOrder[];
  events: LedgerEvent[];
}
export function emptyPaymentLedger(): PaymentLedger {
  return { orders: [], events: [] };
}
const MAX_LEDGER_ORDERS = 1000;
const MAX_LEDGER_EVENTS = 2000;
export function parsePaymentLedger(raw: string | null): PaymentLedger {
  if (!raw) return emptyPaymentLedger();
  try {
    const v = JSON.parse(raw) as Partial<PaymentLedger>;
    if (!v || typeof v !== "object") return emptyPaymentLedger();
    const orders = Array.isArray(v.orders) ? v.orders.filter((o): o is LedgerOrder =>
      !!o && typeof o === "object"
      && typeof o.id === "string" && typeof o.productId === "string"
      && Number.isInteger(o.amountMinor) && o.amountMinor > 0
      && typeof o.currency === "string" && typeof o.idempotencyKey === "string")
      .slice(-MAX_LEDGER_ORDERS) : [];
    const events = Array.isArray(v.events) ? v.events.filter((e): e is LedgerEvent =>
      !!e && typeof e === "object" && typeof e.eventId === "string" && typeof e.orderId === "string")
      .slice(-MAX_LEDGER_EVENTS) : [];
    return { orders, events };
  } catch { return emptyPaymentLedger(); }
}

/**
 * Create an order in the ledger. Server-side price only: the amount comes
 * from the catalog, never from the client. Idempotent: the same
 * idempotency key returns the existing order instead of a duplicate.
 * Rejects while payments are disabled or the product has no owner-set price.
 */
export function createLedgerOrder(
  ledger: PaymentLedger,
  input: { orderId: string; accountId: number; productId: string; idempotencyKey: string; now: number },
  enabled: boolean,
): { ok: boolean; order?: LedgerOrder; duplicate?: boolean; error?: string } {
  const existing = ledger.orders.find((o) => o.idempotencyKey === input.idempotencyKey);
  if (existing) return { ok: true, order: existing, duplicate: true };
  const product = productById(input.productId);
  if (!product) return { ok: false, error: "Unknown product." };
  if (!input.idempotencyKey || input.idempotencyKey.length < 8 || input.idempotencyKey.length > 80) {
    return { ok: false, error: "A valid idempotency key is required so retries cannot double-charge." };
  }
  if (!enabled || product.priceMinor === null) {
    return { ok: false, error: PAYMENTS_DISABLED_MESSAGE };
  }
  const order: LedgerOrder = {
    id: input.orderId, accountId: input.accountId, productId: product.id,
    category: revenueCategoryForKind(product.kind),
    amountMinor: product.priceMinor, currency: product.currency,
    feeMinor: 0, refundedMinor: 0, status: "created",
    idempotencyKey: input.idempotencyKey,
    providerOrderId: null, providerPaymentId: null,
    createdAt: input.now, paidAt: null, refundedAt: null,
  };
  ledger.orders.push(order);
  if (ledger.orders.length > MAX_LEDGER_ORDERS) ledger.orders.splice(0, ledger.orders.length - MAX_LEDGER_ORDERS);
  return { ok: true, order };
}

/**
 * Apply a verified provider webhook event. The caller must verify the
 * signature (commercial.verifyWebhookSignature) and the amount/currency
 * against the order before calling. Idempotent by provider event id:
 * redelivery is acknowledged without re-applying. Amount mismatch never
 * marks an order paid.
 */
export function applyPaymentEvent(
  ledger: PaymentLedger,
  event: {
    eventId: string; kind: LedgerEvent["kind"]; orderId: string;
    amountMinor: number; currency: string; feeMinor?: number;
    providerPaymentId?: string; now: number;
  },
  enabled: boolean,
): { ok: boolean; duplicate?: boolean; error?: string } {
  if (!enabled) return { ok: false, error: PAYMENTS_DISABLED_MESSAGE };
  if (ledger.events.some((e) => e.eventId === event.eventId)) {
    return { ok: true, duplicate: true };
  }
  const order = ledger.orders.find((o) => o.id === event.orderId);
  if (!order) return { ok: false, error: "Unknown order." };
  if (event.kind === "payment_succeeded") {
    if (order.status !== "created") return { ok: false, error: `Order is ${order.status}; payment cannot be applied.` };
    if (event.amountMinor !== order.amountMinor || event.currency.toUpperCase() !== order.currency) {
      return { ok: false, error: "Webhook amount/currency does not match the server order. Not marked paid." };
    }
    order.status = "paid";
    order.paidAt = event.now;
    order.feeMinor = Math.max(0, Math.floor(event.feeMinor ?? 0));
    order.providerPaymentId = event.providerPaymentId ?? order.providerPaymentId;
  } else if (event.kind === "payment_failed") {
    if (order.status !== "created") return { ok: false, error: `Order is ${order.status}; failure cannot be applied.` };
    order.status = "failed";
  } else { // refund_succeeded
    if (order.status !== "paid" && order.status !== "partially_refunded") {
      return { ok: false, error: `Order is ${order.status}; refund cannot be applied.` };
    }
    const refund = Math.floor(event.amountMinor);
    if (refund <= 0 || order.refundedMinor + refund > order.amountMinor) {
      return { ok: false, error: "Refund amount exceeds the paid amount." };
    }
    order.refundedMinor += refund;
    order.refundedAt = event.now;
    order.status = order.refundedMinor >= order.amountMinor ? "refunded" : "partially_refunded";
  }
  ledger.events.push({ eventId: event.eventId, kind: event.kind, orderId: event.orderId, at: event.now });
  if (ledger.events.length > MAX_LEDGER_EVENTS) ledger.events.splice(0, ledger.events.length - MAX_LEDGER_EVENTS);
  return { ok: true };
}

/** Staff-initiated refund request validation (provider call happens outside). */
export function refundRequestError(
  ledger: PaymentLedger, orderId: string, amountMinor: number, enabled: boolean,
): string | null {
  if (!enabled) return PAYMENTS_DISABLED_MESSAGE;
  const order = ledger.orders.find((o) => o.id === orderId);
  if (!order) return "Unknown order.";
  if (order.status !== "paid" && order.status !== "partially_refunded") {
    return `Order is ${order.status}; only paid orders can be refunded.`;
  }
  if (!Number.isInteger(amountMinor) || amountMinor <= 0
    || order.refundedMinor + amountMinor > order.amountMinor) {
    return "Refund amount must be positive and no more than the un-refunded paid amount.";
  }
  return null;
}

/** Player purchase history (real-money orders only; SNOW GOLD is separate). */
export function purchaseHistory(ledger: PaymentLedger, accountId: number) {
  return ledger.orders
    .filter((o) => o.accountId === accountId)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 50)
    .map((o) => ({
      id: o.id, productId: o.productId,
      productName: productById(o.productId)?.name ?? o.productId,
      category: o.category, amountMinor: o.amountMinor, currency: o.currency,
      refundedMinor: o.refundedMinor, status: o.status,
      at: new Date(o.createdAt).toISOString(),
      paidAt: o.paidAt ? new Date(o.paidAt).toISOString() : null,
    }));
}

// ---------------------------------------------------------- revenue report
export interface CategoryTotals {
  currency: string;
  byCategory: Record<RevenueCategory, number>; // gross minor per category
  grossMinor: number;
  refundsMinor: number;
  feesMinor: number;
  expensesMinor: number;
  netMinor: number;
  ordersPaid: number;
  ordersRefunded: number;
}
/**
 * Verified revenue breakdown. Gross = paid/partially-refunded/refunded
 * ledger orders (by category) + verified sponsorship payments. Refunds and
 * provider fees come from the ledger; expenses are staff-recorded.
 * Net = gross − refunds − fees − expenses, per currency.
 */
export function revenueBreakdown(
  ledger: PaymentLedger,
  sponsorPayments: { currency: string; amountMinor: number }[],
  expenses: OperatingExpense[],
): CategoryTotals[] {
  const map = new Map<string, CategoryTotals>();
  const row = (currency: string): CategoryTotals => {
    const key = currency.toUpperCase();
    let r = map.get(key);
    if (!r) {
      r = {
        currency: key,
        byCategory: { cosmetic: 0, membership: 0, season_pass: 0, sponsorship: 0 },
        grossMinor: 0, refundsMinor: 0, feesMinor: 0, expensesMinor: 0,
        netMinor: 0, ordersPaid: 0, ordersRefunded: 0,
      };
      map.set(key, r);
    }
    return r;
  };
  for (const o of ledger.orders) {
    if (o.status !== "paid" && o.status !== "partially_refunded" && o.status !== "refunded") continue;
    const r = row(o.currency);
    r.byCategory[o.category] += o.amountMinor;
    r.grossMinor += o.amountMinor;
    r.refundsMinor += o.refundedMinor;
    r.feesMinor += o.feeMinor;
    r.ordersPaid += 1;
    if (o.refundedMinor > 0) r.ordersRefunded += 1;
  }
  for (const sp of sponsorPayments) {
    const r = row(sp.currency);
    r.byCategory.sponsorship += sp.amountMinor;
    r.grossMinor += sp.amountMinor;
  }
  for (const e of expenses) row(e.currency).expensesMinor += e.amountMinor;
  for (const r of map.values()) {
    r.netMinor = r.grossMinor - r.refundsMinor - r.feesMinor - r.expensesMinor;
  }
  return [...map.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

// ------------------------------------------------------ owner approval gate
export const OWNER_APPROVAL_ITEMS = [
  { id: "legal_review", label: "Legal review complete (terms, privacy, consumer protection, refund policy published)" },
  { id: "tax_review", label: "Tax review complete (GST registration/collection, invoicing, income-tax records)" },
  { id: "business_setup", label: "Business/bank setup ready for provider KYC (settlement account in owner's name)" },
  { id: "provider_selected", label: "Payment provider selected from PAYMENT-PROVIDER-RESEARCH.md and fees confirmed in writing" },
  { id: "prices_set", label: "Owner-set prices and benefits approved for every product (no placeholder prices)" },
  { id: "refund_policy", label: "Refund/cancellation policy approved and support process staffed" },
  { id: "owner_signoff", label: "Explicit owner sign-off to connect live payments" },
] as const;
export type OwnerApprovalId = (typeof OWNER_APPROVAL_ITEMS)[number]["id"];
export interface OwnerApprovalState {
  items: Partial<Record<OwnerApprovalId, { done: boolean; by: number | null; at: number | null; note: string }>>;
}
export function emptyOwnerApproval(): OwnerApprovalState { return { items: {} }; }
export function parseOwnerApproval(raw: string | null): OwnerApprovalState {
  if (!raw) return emptyOwnerApproval();
  try {
    const v = JSON.parse(raw) as Partial<OwnerApprovalState>;
    if (!v || typeof v !== "object" || !v.items || typeof v.items !== "object") return emptyOwnerApproval();
    const items: OwnerApprovalState["items"] = {};
    for (const def of OWNER_APPROVAL_ITEMS) {
      const entry = (v.items as Record<string, unknown>)[def.id] as
        { done?: unknown; by?: unknown; at?: unknown; note?: unknown } | undefined;
      if (entry && typeof entry === "object") {
        items[def.id] = {
          done: entry.done === true,
          by: typeof entry.by === "number" ? entry.by : null,
          at: typeof entry.at === "number" ? entry.at : null,
          note: typeof entry.note === "string" ? entry.note.slice(0, 300) : "",
        };
      }
    }
    return { items };
  } catch { return emptyOwnerApproval(); }
}
export function ownerApprovalComplete(state: OwnerApprovalState): boolean {
  return OWNER_APPROVAL_ITEMS.every((def) => state.items[def.id]?.done === true);
}

// -------------------------------------------------------- launch readiness
export interface LaunchFacts {
  betaMode: string; // setup | invite | open | closed
  maintenanceAvailable: boolean;
  verifiedBackup: boolean;
  restoreTested: boolean;
  humanTestersAttested: number;
  paymentsEnabled: boolean;
  ownerApproval: OwnerApprovalState;
  pricesSet: boolean;
  supportOpen: number;
  registeredAccounts: number;
}
export interface LaunchItem {
  id: string; label: string;
  status: "ready" | "conditional" | "blocked" | "owner_action";
  evidence: string;
}
export function evaluateLaunchReadiness(f: LaunchFacts): {
  items: LaunchItem[];
  controlledLaunch: "READY" | "CONDITIONAL" | "BLOCKED";
  paymentsLaunch: "READY" | "CONDITIONAL" | "BLOCKED";
  summary: string;
} {
  const approvalDone = OWNER_APPROVAL_ITEMS.filter((d) => f.ownerApproval.items[d.id]?.done).length;
  const items: LaunchItem[] = [
    { id: "hosting", label: "Production hosting + HTTPS",
      status: "conditional",
      evidence: "Runs on the Muse web-artifact platform (HTTPS by platform). Custom domain is not configurable inside the artifact; see PUBLIC-LAUNCH-PLAN.md." },
    { id: "database", label: "Database persistence",
      status: "ready",
      evidence: `${f.registeredAccounts} registered account(s) persisted in the artifact database; player progress is preserved across deploys.` },
    { id: "backup", label: "Verified backup + restore test",
      status: f.verifiedBackup && f.restoreTested ? "ready" : "blocked",
      evidence: f.verifiedBackup && f.restoreTested
        ? "A verified backup has passed its isolated restore test."
        : "No verified backup with a passed restore test yet — create one in Admin → Backups before opening registration." },
    { id: "maintenance", label: "Maintenance mode + rollback",
      status: f.maintenanceAvailable ? "ready" : "blocked",
      evidence: "Admin maintenance toggle with player message, config snapshots with safe rollback, and documented rollback procedures." },
    { id: "error_monitoring", label: "Error monitoring",
      status: "conditional",
      evidence: "In-game Live Ops error/security monitoring from real records; no external APM (no paid infrastructure without approval)." },
    { id: "registration", label: "Registration mode",
      status: f.betaMode === "open" ? "ready" : "conditional",
      evidence: f.betaMode === "open"
        ? "Open registration is on."
        : `Registration is ${f.betaMode}-only (controlled launch). Open it in Admin only after the release gate passes.` },
    { id: "human_testers", label: "Real human testers (≥10)",
      status: f.humanTestersAttested >= 10 ? "ready" : "blocked",
      evidence: `${f.humanTestersAttested} attested real human tester(s). Automated accounts never count.` },
    { id: "onboarding", label: "Onboarding + beginner quests + support",
      status: "ready",
      evidence: `Guided tutorial, starter quests, Game Master help and in-game support tickets (${f.supportOpen} open).` },
    { id: "store", label: "Commercial store (cosmetic only)",
      status: "ready",
      evidence: "Bundles, premium outfits, pets, mounts, seasonal collections, membership and season pass catalogued with benefits; no pay-to-win, no loot boxes." },
    { id: "payments", label: "Live payments",
      status: f.paymentsEnabled ? "ready" : "owner_action",
      evidence: f.paymentsEnabled
        ? "Payments enabled with verified provider."
        : "Disabled by design. Ledger, signed-webhook validation, idempotency, refunds and purchase history are implemented and tested; connecting a provider needs the owner-approval checklist." },
    { id: "owner_approval", label: "Owner approval checklist (legal/tax/provider/prices)",
      status: approvalDone === OWNER_APPROVAL_ITEMS.length ? "ready" : "owner_action",
      evidence: `${approvalDone}/${OWNER_APPROVAL_ITEMS.length} items recorded. Payments must not be enabled before all are complete.` },
    { id: "prices", label: "Owner-set real-money prices",
      status: f.pricesSet ? "ready" : "owner_action",
      evidence: f.pricesSet ? "Catalog prices are owner-set." : "Prices are placeholders (not on sale) until the owner sets them." },
  ];
  const controlledBlocked = items.some((i) =>
    (i.id === "backup" || i.id === "human_testers" || i.id === "maintenance") && i.status === "blocked");
  const controlledLaunch = controlledBlocked ? "BLOCKED"
    : items.some((i) => i.status === "conditional") ? "CONDITIONAL" : "READY";
  const paymentsLaunch = f.paymentsEnabled && ownerApprovalComplete(f.ownerApproval) && f.pricesSet
    ? "READY" : "BLOCKED";
  return {
    items, controlledLaunch, paymentsLaunch,
    summary: `Controlled public launch: ${controlledLaunch}. Payments launch: ${paymentsLaunch} `
      + "(owner approval + legal/tax review + provider + prices required; nothing is charged today).",
  };
}

// ------------------------------------------------------ acquisition funnel
export interface FunnelStep { id: string; label: string; count: number; conversionPct: number | null }
export function acquisitionFunnel(counts: {
  visitors: number; inviteRequests: number; registrations: number;
  heroes: number; tutorialCompleted: number; payingCustomers: number;
}): FunnelStep[] {
  const raw: { id: string; label: string; count: number }[] = [
    { id: "visitors", label: "Landing visitors (counted)", count: counts.visitors },
    { id: "invite_requests", label: "Invite requests", count: counts.inviteRequests },
    { id: "registrations", label: "Registrations", count: counts.registrations },
    { id: "heroes", label: "Heroes created", count: counts.heroes },
    { id: "tutorial", label: "Tutorial completed", count: counts.tutorialCompleted },
    { id: "paying", label: "Paying customers", count: counts.payingCustomers },
  ];
  return raw.map((step, i) => ({
    ...step,
    conversionPct: i === 0 || (raw[i - 1]?.count ?? 0) === 0
      ? null
      : Math.round((step.count / (raw[i - 1]?.count ?? 1)) * 1000) / 10,
  }));
}
