# Christmas Kingdom — Public Launch Plan (Beta 0.15.0, 2026-12-12)

## Verdict today
- **Controlled public launch: BLOCKED** until (1) a verified backup passes its
  isolated restore test and (2) at least 10 real human testers complete the
  test plan (REAL-PLAYER-TEST-REPORT.md). Automated accounts never count.
- **Payments launch: BLOCKED** until the owner-approval checklist is complete
  (legal, tax, business/bank setup, provider, prices, refund policy, explicit
  sign-off) — Admin → Business → Public launch readiness.
- Until then: invite-only registration, payments disabled, real-money
  revenue $0, no fake players or revenue, no pay-to-win.

## 1. Launch infrastructure — audit evidence
| Item | Status | Evidence |
|---|---|---|
| Production hosting | Conditional | Runs on the Muse web-artifact platform; deploys are platform-managed. No paid infrastructure added. |
| Custom domain | Owner action | Not configurable inside the artifact. If a public domain is required, it needs a platform/hosting decision by the owner (cost + approval). |
| HTTPS | Ready (platform) | Served over HTTPS by the platform; no in-app certificate handling. |
| Database persistence | Ready | Artifact SQLite database; accounts/heroes/SNOW GOLD persist across deploys (1 account, 1 hero at last audit, untouched by this phase; no migration). |
| Backups & recovery | **Blocked** | Backup create/verify/isolated-restore-test exists in Admin → Backups, but no verified backup + restore test is recorded yet. Owner action. |
| Error monitoring | Conditional | In-game Live Ops: API timings, error/security events, risk alerts from real records. No external APM (paid infra needs approval). |
| Maintenance mode | Ready | Admin toggle + player-facing message; game refuses play while on (staff exempt per existing rules). |
| Rollback | Ready (procedure) | Config snapshots with safe rollback in Admin; code rollback = redeploy previous build; data rollback = restore verified backup. See FINAL-LAUNCH-READINESS.md. |

## 2. Player experience
- Registration: invite-only by design (conversion capped); landing page,
  invite requests and referral-code entry exist; terms acceptance required.
  Open registration is a Super Admin switch (`beta_set_mode`) and must only
  be flipped after the release gate passes.
- Onboarding: 6-step guided tutorial with SNOW GOLD rewards, welcome flow,
  restartable; starter quests ("First Timber", Chapter 1, daily wood).
- Loading: instant splash, crash-recovery screen, stale-session auto-clear
  (Beta 0.14.0 opening fix).
- Mobile: phone-first HUD/panels, safe-area bottom nav; audit checks phone
  width every build. Real-device playtest still required (attestation).
- Support: in-game tickets (bug/support, categories incl. purchase dispute
  and refund request), support assistant with human escalation, feedback
  system with delete-own.

## 3. Commercial store (cosmetic only)
Bundles, premium outfits, pets, mounts, seasonal collections, membership and
season pass are catalogued with benefits in Kingdom Plus and Shop →
Cosmetics. SNOW GOLD prices are live; real-money prices are placeholders
("not yet on sale") until the owner sets them. See COMMERCIAL-STORE-REPORT.md.

## 4. Payments
Architecture complete and tested, **not activated**: order ledger, server-side
price verification, signed-webhook validation (HMAC-SHA256, constant-time),
idempotency (order keys + webhook event ids), refunds (full/partial),
purchase history. No provider, no keys, no card data ever stored, no fake
success. See PAYMENT-PROVIDER-RESEARCH.md and REVENUE-OPERATIONS-GUIDE.md.

## 5. Revenue management
Admin → Business splits verified revenue by category — cosmetic, membership,
season pass, sponsorship — plus gross, refunds, payment fees, operating
expenses and net profit per currency. SNOW GOLD is always separate.

## 6. Customer acquisition
Launch campaigns/events, creator partnerships (application, review,
disclosure), referral tracking (milestones, caps, anti-abuse), community
events, content library/social drafts (never auto-posted), and the
acquisition funnel (visitors → invite requests → registrations → heroes →
tutorial → paying) in Admin → Business. All from real counted records.

## 7. Business dashboard
Owner/staff-only (economy/commercial roles; approval checklist Super Admin
only), verified records only. See REVENUE-OPERATIONS-GUIDE.md.

## 8. Legal & compliance
INDIA-COMPLIANCE-CHECKLIST.md. Payments must not be enabled before the owner
reviews legal/tax arrangements.

## 9. Production security
PRODUCTION-SECURITY-REPORT.md.

## Launch sequence (controlled)
1. Owner: create + verify backup, run restore test. Record attestation.
2. Recruit ≥10 real human testers; run REAL-PLAYER-TEST-REPORT.md plan.
3. Fix critical issues; re-check release gate (Admin → Release Gate) and
   launch readiness (Admin → Business).
4. Owner decision: open registration (invite → open) with maintenance-mode
   rollback ready; announce via official channels only.
5. Payments only after the full owner-approval checklist + provider KYC +
   written fees + test-mode end-to-end verification. Separate decision.
