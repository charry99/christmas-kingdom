# Christmas Kingdom — Referral Security Report

Date: 2026-12-12 · Beta 0.9.0 · Growth Engine

## Program definition (live)

- Every player has a unique referral code, display form `CK-XXXX-XXXX`
  (8 characters from an unambiguous alphabet — no 0/O/1/I/L), issued at
  registration or on first open of Invite & Rewards for pre-existing heroes.
  Codes are stored in `growth_state_v1` (settings JSON; no migration) and
  included in admin backup exports.
- A referral is recorded once, at registration, when a valid code is
  supplied. The registration source, referral code, and beta invite id are
  recorded with it.
- **A referral code never replaces a beta invite code.** Registration stays
  invite-only; this was verified in the sandbox (registration with a
  referral code but no invite code is rejected).
- Rewards are SNOW GOLD only (internal currency, no cash value), paid to the
  referrer for verified milestones the referred hero genuinely reaches:
  hero created 50, tutorial complete 75, total level 20 → 100, first guild
  joined 75, total level 35 → 150. Maximum 450 per friend, and a hard cap of
  **1,500 SNOW GOLD per referrer per calendar month**. The referred player
  can claim a one-time 50 SNOW GOLD welcome gift. Rules are disclosed in the
  panel and on the landing page before anyone registers.

## Server-side validation

- Milestones are verified from server-gathered facts only (hero existence,
  tutorial completion state, total level across the nine skills, guild
  membership counter) — the client cannot assert a milestone.
- Every claim checks: the referral belongs to the claimant, review state
  allows payment, the milestone is actually met, the monthly cap has room,
  and the once-only `reward_claims` gate has not been used. Payouts go
  through the SNOW GOLD ledger (`gainGold`) and are audit-logged.
- Idempotency: the client's stable request-id + in-flight guard (Audit Fix
  Batch 1) plus the server `processed_requests` dedupe and `reward_claims`
  unique gate make double-taps and retries safe. Duplicate claims are
  rejected, not double-paid.
- Creator bonuses (100 SNOW GOLD per verified referred hero reaching total
  level 20) additionally require: approved creator status, a cleared (not
  flagged/confirmed) referral, verified level, explicit staff/owner payout
  approval, and a once-only gate per referred hero.

## Anti-abuse

- **Self-referral** is blocked structurally (the referrer must already exist
  when the referral is recorded at registration) and checked explicitly.
- **Circular referrals** are structurally impossible for the same reason: a
  referral edge is created once, pointing from a new account to an existing
  one, and can never be rewritten. No separate cycle-detection algorithm is
  claimed.
- **Duplicate-account signals** (available data only — no IP or device
  fingerprinting, by privacy design):
  - new username resembles the referrer's (normalized comparison +
    Levenshtein distance),
  - referral burst: 5+ referrals to the same referrer in 24 hours,
  - the new account used the same beta invite as the referrer,
  - the same beta invite has already been used by 3+ accounts.
  Any signal **flags** the referral: rewards are withheld until staff review
  in Admin → Growth (permission `referral_review`: Game Administrator,
  Moderator, Super Admin). Staff either clear it (genuine; rewards become
  claimable) or confirm it as a duplicate (never pays). Flag reasons are
  shown to reviewers and the review state is shown honestly to the referrer.
- **Invalid codes** never block an otherwise valid registration (the player
  is told the code was not applied) and are logged as security events.
- **Rate limits**: referral-code checking and invite requests are
  rate-limited (globally and per contact); duplicate pending invite requests
  for the same contact are rejected. Registration keeps its existing
  protections (invite gating, reserved usernames, terms acceptance).
- **Caps**: per-friend maximum (450) and per-referrer monthly cap (1,500)
  bound the total issuance even if abuse slips past detection; the economy
  dashboard and ledger make every payout inspectable.
- Account deletion removes the player's code, source record, profile,
  creator record, and their own referral record; referrals where the deleted
  account was the referrer remain as history only and can never pay (no hero,
  no claims).

## Privacy

- The landing code checker reveals only the inviting hero's public name (and
  creator status) — the same information visible in-game.
- No IP addresses, device fingerprints, third-party analytics, or tracking
  cookies are collected. Referral data shown to a player is their own;
  staff access is least-privilege and audit-logged.

## Known limitations (honest)

- Without IP/device signals, a determined person with multiple beta invites
  and dissimilar usernames may not be flagged automatically. The mitigations
  are the invite-only gate itself (invites are scarce and staff-issued), the
  milestone effort required (tutorial, total level 20/35, guild), the caps,
  and human review of flagged cases. This is acceptable at invite-only beta
  scale and must be revisited before any public registration.
- Referral state lives in settings JSON until the verified backup +
  migration allow dedicated tables with indexed constraints.

## Verification performed

- Unit checks (part of the 53/53 growth suite): code generation/
  normalization/validation/formatting including display-form round-trip,
  every milestone met/unmet, username similarity, each abuse signal in
  isolation, and a clean referral producing zero flags.
- Sandbox: registration without invite rejected despite referral code;
  malformed and unknown codes rejected honestly; unauthenticated claim/admin
  actions denied. A real normalization bug (display-form codes failing
  validation) was found by sandbox testing and fixed.
- Not exercised: an end-to-end referred registration → milestone → claim
  cycle, because sandbox registration is invite-only and no staff credentials
  are held by the builder. Not claimed as live-tested.

## Remaining blockers

1. Owner playtest: issue your code, check it on the landing page, invite one
   real tester, and watch the milestone/claim flow and Admin → Growth queue.
2. Verified backup + migration before moving referral state to dedicated
   tables and before any public-registration decision.
3. Revisit duplicate detection (within privacy limits) if registration ever
   opens beyond invite-only.
