# Production Security Report (Beta 0.15.0, 2026-12-12)

## Scope & evidence
Audit of the existing implementation plus this phase's launch/revenue
additions. No production data was reset; player progress preserved; no
migration this phase.

## Authentication & authorization
- Passwords hashed server-side; recovery via one-time recovery code
  (hashed, rotated on use); sessions are hashed tokens with expiry;
  sign-out-everywhere and account deletion exist.
- Server-authoritative actions: client sends intents; prices, rewards,
  balances and eligibility are computed/verified server-side.
- Least-privilege staff roles (Super Admin, Game Admin, Moderator, Economy
  Manager, Event Manager, Support Agent) with per-permission checks.
  New this phase: owner-approval checklist is **Super Admin only**
  (`launch_approve`), audit-logged + security-event logged.
- Two-person approval available for sensitive admin actions; destructive
  actions require confirmation; balance changes always write ledger entries.

## Payment security (architecture; payments disabled)
- No provider, no API keys/secrets in code or DB, no card data ever stored.
- Server-side price verification; client cannot set amounts.
- Signed webhooks: HMAC-SHA256 over raw payload, constant-time compare;
  amount/currency must match the server order or it never marks paid.
- Idempotency: order keys + webhook event ids; redelivery is a no-op.
- Webhook endpoint rate-limited; while disabled it rejects everything and
  records a security event (verified live this phase).
- Refunds validated against paid/un-refunded amounts; partial refunds
  supported; over-refunds rejected. Logic unit-tested (30 checks).

## Database & data protection
- Artifact database with role-gated access only through actions; no direct
  client DB access. Passwords/recovery codes/session tokens never exposed
  in admin payloads, exports, feedback, or support summaries (redaction).
- Backups: create/verify/isolated restore test in Admin. **Gap:** no
  verified backup + restore test recorded yet — the top launch blocker.
- Rate limits on auth/webhook/high-frequency actions; input validation via
  typed schemas with length/range limits; reserved-name impersonation
  protection; chat moderation, mutes/blocks, player reports.

## Account recovery test status
Recovery flow exists (code → reset → new code). A recorded owner drill is
part of the human-test plan (REAL-PLAYER-TEST-REPORT.md) and release-gate
attestations; not yet attested. Do not declare it tested until done.

## Incident response (procedure)
1. Maintenance mode on (Admin) with player message.
2. Preserve evidence: audit log, security events, Live Ops alerts.
3. Rotate affected credentials/sessions (sign-out everywhere for accounts;
   provider keys if payments ever enabled).
4. Roll back config via snapshots; code via previous build; data only via
   verified backup restore.
5. Notify affected players honestly; record post-incident actions.

## Known gaps / owner actions
- Verified backup + restore test (blocker for open registration).
- ≥10 real human testers incl. recovery + mobile drills (blocker).
- External APM/alerting and custom domain need owner/platform decisions
  (paid infrastructure requires approval).
- Before payments: provider KYC, webhook secret management outside the
  game DB, legal/tax review, test-mode security verification.
