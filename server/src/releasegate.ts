// Christmas Kingdom — Global Beta 1.0 validation & release gate (Beta 0.14.0).
//
// Release-freeze layer: NO new gameplay, NO schema migration, NO player-data
// rewrite. Player feedback and staff release attestations live in one bounded
// settings JSON key (`release_gate_state_v1`), parsed defensively here.
// The gate is computed from real records + explicit staff attestations.
// Automated/simulated activity is never counted as a human tester, unknown
// evidence never counts as a pass, and READY requires every criterion to pass.

export const FEEDBACK_CATEGORIES = [
  "gameplay", "visuals", "performance", "bug", "feature", "purchase",
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];
export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  gameplay: "Gameplay satisfaction",
  visuals: "Visual quality",
  performance: "Performance",
  bug: "Bug report",
  feature: "Requested feature",
  purchase: "Purchase experience",
};
export const FEEDBACK_DEVICES = ["mobile", "desktop", "tablet", "unknown"] as const;
export type FeedbackDevice = (typeof FEEDBACK_DEVICES)[number];
export const FEEDBACK_STATUSES = ["new", "reviewed", "actioned", "closed"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export interface FeedbackEntry {
  id: string;
  accountId: number;
  heroName: string;
  category: FeedbackCategory;
  satisfaction: number; // 1..5, required
  visualRating: number | null; // 1..5
  performanceRating: number | null; // 1..5
  message: string;
  device: FeedbackDevice;
  status: FeedbackStatus;
  staffNote: string;
  at: number;
  updatedAt: number;
}

export const ATTESTATION_IDS = [
  "human_testers",
  "mobile_playtest",
  "load_test",
  "recovery_drill",
  "operating_costs_reviewed",
] as const;
export type AttestationId = (typeof ATTESTATION_IDS)[number];
export const ATTESTATION_LABELS: Record<AttestationId, string> = {
  human_testers: "Real human testers completed the test plan",
  mobile_playtest: "Real-device mobile playtest completed",
  load_test: "Simulated load test (10/25/50/100) completed off production data",
  recovery_drill: "Server-interruption / recovery drill completed",
  operating_costs_reviewed: "Operating costs reviewed against real bills",
};
export interface Attestation {
  done: boolean;
  count: number | null; // e.g. number of human testers; never inferred
  note: string;
  by: number | null;
  byName: string;
  at: number | null;
}

export interface ReleaseGateState {
  feedback: FeedbackEntry[];
  attestations: Partial<Record<AttestationId, Attestation>>;
}

const clampRating = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5 ? v : null;

export function parseReleaseGateState(raw: string | null): ReleaseGateState {
  const empty: ReleaseGateState = { feedback: [], attestations: {} };
  if (!raw) return empty;
  try {
    const v = JSON.parse(raw) as Partial<ReleaseGateState>;
    const feedback = Array.isArray(v.feedback)
      ? v.feedback.filter((e): e is FeedbackEntry =>
        !!e && typeof e === "object"
        && typeof e.id === "string" && typeof e.accountId === "number"
        && (FEEDBACK_CATEGORIES as readonly string[]).includes(e.category)
        && clampRating(e.satisfaction) !== null
        && typeof e.at === "number")
        .map((e) => ({
          ...e,
          heroName: typeof e.heroName === "string" ? e.heroName.slice(0, 40) : "",
          visualRating: clampRating(e.visualRating),
          performanceRating: clampRating(e.performanceRating),
          message: typeof e.message === "string" ? e.message.slice(0, 1000) : "",
          device: (FEEDBACK_DEVICES as readonly string[]).includes(e.device) ? e.device : "unknown",
          status: (FEEDBACK_STATUSES as readonly string[]).includes(e.status) ? e.status : "new",
          staffNote: typeof e.staffNote === "string" ? e.staffNote.slice(0, 500) : "",
          updatedAt: typeof e.updatedAt === "number" ? e.updatedAt : e.at,
        }))
      : [];
    const attestations: ReleaseGateState["attestations"] = {};
    if (v.attestations && typeof v.attestations === "object") {
      for (const id of ATTESTATION_IDS) {
        const a = v.attestations[id];
        if (a && typeof a === "object") {
          attestations[id] = {
            done: a.done === true,
            count: typeof a.count === "number" && Number.isInteger(a.count) && a.count >= 0
              ? Math.min(a.count, 100000) : null,
            note: typeof a.note === "string" ? a.note.slice(0, 500) : "",
            by: typeof a.by === "number" ? a.by : null,
            byName: typeof a.byName === "string" ? a.byName.slice(0, 40) : "",
            at: typeof a.at === "number" ? a.at : null,
          };
        }
      }
    }
    return { feedback, attestations };
  } catch {
    return empty;
  }
}

/** Bounded storage: newest 500 feedback entries are kept. */
export function pruneReleaseGateState(state: ReleaseGateState): ReleaseGateState {
  state.feedback = [...state.feedback].sort((a, b) => a.at - b.at).slice(-500);
  return state;
}

export interface FeedbackSummary {
  total: number;
  uniquePlayers: number;
  newCount: number;
  avgSatisfaction: number | null;
  avgVisual: number | null;
  avgPerformance: number | null;
  lowSatisfaction: number; // satisfaction <= 2
  byCategory: Record<string, number>;
  byStatus: Record<string, number>;
  byDevice: Record<string, number>;
}

const avg = (values: number[]): number | null =>
  values.length === 0 ? null
    : Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 100) / 100;

export function summarizeFeedback(feedback: FeedbackEntry[]): FeedbackSummary {
  const byCategory: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  const byDevice: Record<string, number> = {};
  for (const e of feedback) {
    byCategory[e.category] = (byCategory[e.category] ?? 0) + 1;
    byStatus[e.status] = (byStatus[e.status] ?? 0) + 1;
    byDevice[e.device] = (byDevice[e.device] ?? 0) + 1;
  }
  return {
    total: feedback.length,
    uniquePlayers: new Set(feedback.map((e) => e.accountId)).size,
    newCount: feedback.filter((e) => e.status === "new").length,
    avgSatisfaction: avg(feedback.map((e) => e.satisfaction)),
    avgVisual: avg(feedback.flatMap((e) => e.visualRating === null ? [] : [e.visualRating])),
    avgPerformance: avg(feedback.flatMap((e) => e.performanceRating === null ? [] : [e.performanceRating])),
    lowSatisfaction: feedback.filter((e) => e.satisfaction <= 2).length,
    byCategory, byStatus, byDevice,
  };
}

// ---- release gate evaluation (pure; facts come from real rows) ----
export type GateStatus = "READY" | "CONDITIONAL" | "BLOCKED";
export type CriterionSeverity = "critical" | "major" | "minor";
export type CriterionStatus = "pass" | "fail" | "unknown";
export interface GateCriterion {
  id: string;
  label: string;
  severity: CriterionSeverity;
  status: CriterionStatus;
  evidence: string;
  workaround: string;
}
export interface GateFacts {
  integrityHealthy: boolean;
  integrityDetail: string;
  betaMode: string;
  paymentsEnabled: boolean;
  verifiedBackup: boolean;
  restoreTested: boolean;
  humanTesters: number | null; // attested count only; null = no evidence
  mobilePlaytest: boolean;
  loadTest: boolean;
  recoveryDrill: boolean;
  operatingCostsReviewed: boolean;
  expenseRows: number;
  feedbackUniquePlayers: number;
  openTickets: number;
  openReports: number;
  superAdmins: number;
  staffAccounts: number;
  accounts: number;
  heroes: number;
}

export function evaluateGate(f: GateFacts): {
  status: GateStatus;
  controlledInviteStatus: GateStatus;
  criteria: GateCriterion[];
  blockers: string[];
  summary: string;
} {
  const c = (
    id: string, label: string, severity: CriterionSeverity,
    status: CriterionStatus, evidence: string, workaround: string,
  ): GateCriterion => ({ id, label, severity, status, evidence, workaround });
  const criteria: GateCriterion[] = [
    c("integrity", "Data & economy integrity (ledger reconciliation, duplicate claims, orphans)",
      "critical", f.integrityHealthy ? "pass" : "fail", f.integrityDetail,
      "Keep registration invite-only and investigate every failed integrity check before inviting more players."),
    c("backup", "Verified backup with isolated restore test",
      "critical", f.verifiedBackup && f.restoreTested ? "pass" : "fail",
      f.verifiedBackup
        ? (f.restoreTested ? "A verified backup exists and its restore test passed."
          : "A verified backup exists but no restore test has passed yet.")
        : "No verified backup record exists yet.",
      "Super Admin: Admin → Backup → create backup, verify it, run the restore test, and keep an off-device copy."),
    c("human_testers", "At least 10 real human testers completed the test plan",
      "critical",
      f.humanTesters === null ? "unknown" : f.humanTesters >= 10 ? "pass" : "fail",
      f.humanTesters === null
        ? "No human-tester attestation recorded. Automated accounts never count."
        : `${f.humanTesters} human tester(s) attested by staff.`,
      "Invite 10+ real people, run REAL-PLAYER-TEST-REPORT.md checklist, then attest the true count here."),
    c("payments", "Payments safe (disabled, or verified provider configuration)",
      "critical", f.paymentsEnabled ? "unknown" : "pass",
      f.paymentsEnabled
        ? "Payments report enabled — provider verification evidence is required."
        : "Payments are disabled; nothing is on sale for real money; webhook rejects and grants nothing.",
      "Keep payments disabled until a provider, pricing, refunds, tax/legal and webhook verification are approved."),
    c("registration", "Registration controlled while blockers remain",
      "critical", f.betaMode === "open" ? "fail" : "pass",
      `Registration mode is "${f.betaMode}" (${f.accounts} account(s), ${f.heroes} hero(es)).`,
      "Keep invite-only (or closed) until every critical criterion passes."),
    c("staff", "Staff coverage (Super Admin present)",
      "major", f.superAdmins >= 1 ? "pass" : "fail",
      `${f.superAdmins} Super Admin(s), ${f.staffAccounts} staff account(s) total.`,
      "A second trusted staff account also unlocks two-person approval for sensitive actions."),
    c("mobile", "Real-device mobile playtest",
      "major", f.mobilePlaytest ? "pass" : "unknown",
      f.mobilePlaytest ? "Attested by staff." : "No real-device mobile playtest attested yet (audit viewports are not a device).",
      "Play on a low-end Android and an iPhone: movement, panels, chat, marketplace, rotation, safe areas."),
    c("load", "Simulated load test 10/25/50/100 (separate from real players)",
      "major", f.loadTest ? "pass" : "unknown",
      f.loadTest ? "Attested by staff." : "No off-production load test attested. Production must not be stress-tested with fake accounts.",
      "Run LOAD-TEST-REPORT.md plan against a staging copy; record p50/p95, errors, DB size and recovery."),
    c("recovery", "Server-interruption recovery drill",
      "major", f.recoveryDrill ? "pass" : "unknown",
      f.recoveryDrill ? "Attested by staff." : "No recovery drill attested yet.",
      "On staging: interrupt, restart, confirm sessions/heroes/ledger survive and maintenance mode works."),
    c("feedback", "Player feedback sample (10+ unique players)",
      "major", f.feedbackUniquePlayers >= 10 ? "pass" : "unknown",
      `${f.feedbackUniquePlayers} unique player(s) have submitted feedback so far.`,
      "Ask every beta tester to submit Kingdom Menu → Player feedback after their session."),
    c("support_load", "Support & moderation queues manageable",
      "minor", f.openTickets <= 20 && f.openReports <= 20 ? "pass" : "fail",
      `${f.openTickets} open ticket(s), ${f.openReports} open report(s).`,
      "Triage urgent/high tickets first; do not widen invites while queues grow faster than staff can answer."),
    c("costs", "Operating costs known from real bills",
      "major", f.operatingCostsReviewed && f.expenseRows > 0 ? "pass" : "unknown",
      f.expenseRows > 0
        ? `${f.expenseRows} expense row(s) recorded${f.operatingCostsReviewed ? " and reviewed" : ", not yet attested as reviewed"}.`
        : "No expense rows recorded. Recorded $0 is not proof that hosting/domain/support cost $0.",
      "Record hosting, database, domain and support costs in Admin → Business, then attest the review."),
  ];
  const criticalBad = criteria.filter((x) => x.severity === "critical" && x.status !== "pass");
  const otherBad = criteria.filter((x) => x.severity !== "critical" && x.status !== "pass");
  const status: GateStatus = criticalBad.length > 0 ? "BLOCKED"
    : otherBad.length > 0 ? "CONDITIONAL" : "READY";
  // Controlled invite-only testing may continue while Global Beta 1.0 is
  // blocked, provided integrity holds, payments stay off and registration
  // stays controlled. It is never READY on missing evidence.
  const controlledInviteStatus: GateStatus =
    !f.integrityHealthy || f.paymentsEnabled || f.betaMode === "open" ? "BLOCKED"
      : status === "READY" ? "READY" : "CONDITIONAL";
  return {
    status,
    controlledInviteStatus,
    criteria,
    blockers: criteria.filter((x) => x.status !== "pass")
      .map((x) => `${x.label} — ${x.evidence}`),
    summary: status === "READY"
      ? "Every critical, major and minor criterion passes on recorded evidence."
      : status === "CONDITIONAL"
        ? "No critical blocker remains; major/minor items below need documented workarounds before open registration."
        : "Critical evidence is missing or failing. Do not open registration or enable payments.",
  };
}
