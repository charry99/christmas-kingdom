# Security Release Report — Christmas Kingdom

Date: 2026-12-12 · Payments disabled · Registration invite-only.

## Verified this release

- Unauthenticated `releaseGate` and `playerFeedback` actions refused
  ("Please log in"); gate data is staff-only (`release_gate_view`), recording
  attestations needs Game Administrator/Super Admin, feedback triage needs
  Moderator/Support/Game Admin — all enforced server-side, denials audit-logged
  and recorded as security events.
- Payment webhook with a bad signature rejected while payments are disabled;
  nothing granted. `PAYMENTS_ENABLED = false`; no provider, keys or prices.
- Feedback privacy: credentials redacted before storage, length/rating/device
  validated by schema, 3/day cap, delete-own, removed on account deletion,
  aggregates + hero name only for staff.
- Audit: 0 console errors, no external requests, security review no findings.

## Existing controls (audited in code)

PBKDF2-SHA256 password hashing, hashed session tokens with expiry + caps,
recovery codes (hashed, regenerable), auth/game/chat rate limits with
security-event logging, input validation via action schemas, reserved-name
impersonation blocks, least-privilege staff roles with cross-staff rank
checks, two-person approval for sensitive admin actions (≥2 staff),
destructive-action confirmation, audit log, maintenance mode, movement
token-bucket anti-teleport, reward caps, CSV formula-injection hardening,
backup exports exclude password/recovery/session/invite hashes, restore
tests isolated (never overwrite production).

## Open security items before open registration

1. **Verified backup + restore test — missing (0 backup records). Critical.**
   Also keep an off-device copy; a backup inside the same database is not
   disaster recovery.
2. Single staff account: no second pair of eyes; two-person approval cannot
   bite until a second trusted staff account exists.
3. Session/rate-limit state is process-local (resets on restart) — acceptable
   for invite beta, revisit before open registration.
4. Full-catalog state payload (~188 KB) on unauthenticated responses —
   bandwidth/DoS cost; catalog-once + delta state remains future work.
5. No external security audit / penetration test has been performed.
6. Feedback/attestation/settings JSON is included in admin backup exports
   (settings export wholesale) — treat backup files as private player data.
