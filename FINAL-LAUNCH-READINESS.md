# Final Launch Readiness (Beta 0.15.0, 2026-12-12)

## Decision
- **Controlled public launch: BLOCKED** (verified backup + restore test,
  and ≥10 real human testers, still outstanding).
- **Controlled invite-only operation: CONDITIONAL / continuing.**
- **Payments launch: BLOCKED** (owner approval, legal/tax review, provider,
  prices all outstanding; payments disabled, revenue $0).
- Never declare READY without evidence. The in-game panels compute these
  verdicts from real records: Admin → Release Gate and Admin → Business →
  Public launch readiness.

## Implemented this phase (evidence)
- Store: 5 seasonal collections, Gilded Celebration outfit, Aurora Owl pet,
  Crystal Sleigh mount appearance, Aurora Nights + Companion SNOW GOLD
  bundles; 3 real-money collection-bundle products (benefits listed,
  price owner-to-set, not on sale).
- Kingdom Plus: collections list, bundle products, real-money purchase
  history (empty, honest note) and refund-policy summary.
- Revenue operations: payment ledger (orders/events), category split
  (cosmetic/membership/season pass/sponsorship), gross/refunds/fees/
  expenses/net per currency, SNOW GOLD separate — Admin → Business.
- Payments architecture: server-side pricing, signed-webhook validation,
  idempotency (orders + events), full/partial refunds, purchase history.
  Disabled in production; webhook verified rejecting live.
- Owner-approval gate: 7-item checklist, Super Admin only, audit +
  security logged; recording approval never enables payments.
- Launch readiness panel + acquisition funnel from real counted records.
- Docs: PUBLIC-LAUNCH-PLAN, PAYMENT-PROVIDER-RESEARCH,
  COMMERCIAL-STORE-REPORT, REVENUE-OPERATIONS-GUIDE,
  INDIA-COMPLIANCE-CHECKLIST, PRODUCTION-SECURITY-REPORT, this file.

## Verification
- Logic tests: 30/30 (catalog integrity, disabled rejections, ledger
  payment/refund/idempotency/mismatch, revenue math, signature, approval,
  readiness verdicts, funnel).
- Production build passes (TypeScript strict); no migration; existing
  accounts/heroes/SNOW GOLD untouched.
- Authenticated admin/player flows need owner playtest (checklist below).

## Rollback procedures
- Config: Admin config snapshots → restore previous snapshot.
- Code: redeploy previous build (source synced to GitHub `premium-relaunch`).
- Data: restore only a verified backup after a passed restore test;
  never hand-edit production rows.
- Registration: switch beta mode back to invite/closed instantly;
  maintenance mode for full stop with player message.
- Payments (future): disable provider checkout + `PAYMENTS_ENABLED` code
  flag; ledger remains readable for refunds/reconciliation.

## Owner checklist (in order)
1. Admin → Backups: create backup, verify, run restore test.
2. Recruit ≥10 real human testers; complete the test plan; record
   attestations in Admin → Release Gate.
3. Playtest Beta 0.15.0: Kingdom Plus collections/purchase history,
   Admin → Business revenue/readiness/funnel, owner-approval recording.
4. Decide controlled launch: flip registration to open only when the gate
   passes; announce through official channels.
5. Payments (separate decision): legal/tax review → business/bank setup →
   written provider quotes (Razorpay/Cashfree shortlist) → set prices →
   refund policy published → record checklist → explicit sign-off →
   test-mode integration verification → enable.
6. Custom domain / external monitoring: owner + platform decision
   (paid infrastructure needs explicit approval).

## Honest limits
- Hosting/domain/HTTPS are platform-managed; custom domain is not
  configurable inside the artifact.
- Provider fees in the research doc are indicative, not live quotes.
- Ledger/approval storage is bounded settings JSON until verified backup
  allows dedicated tables via migration.
- No fake players, revenue, testers, or profit claims anywhere.
