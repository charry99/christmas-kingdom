# Ecosystem 2.0 QA — Report (Beta 0.16.0, 2026-12-12)

## Verified in this build
- **Pure logic 35/35** (`server/src/ecosystem.ts`): profile visibility
  (public/members/private/owner), tolerant parse, prune keeps pending work
  and caps history, video URL allowlist + query stripping + http/evil-host
  rejection, website validation, cosmetic tradeability (provenance,
  earnable, free, bundle, missing), price bounds, guild achievements,
  registration trend, per-currency financial summary (net, currency
  separation, empty), fee split + clamp.
- **TypeScript clean**: server and client (`tsc --noEmit` both projects).
- **Production build passes** (web artifact build pipeline).
- **Audit pass**: desktop + phone, 0 console errors/warnings, 0px mobile
  overflow, no broken images, no unreachable/clipped controls. Landing
  Player Portal captured with honest empty states (no public profiles,
  guilds, creators, sponsors or listings — real current data) and the
  transparent 5% SNOW GOLD fee / no-cash-out disclosure.
- **Probe drive**: Portal nav link clicked at phone width; portal section
  rendered correctly (screenshot inspected).
- **Security boundaries (unauthenticated, sandbox)**: `ecosystem`
  export_data refused ("Please log in"), admin `ecosystem_video_review`
  refused, anonymous portal contains zero profiles/leaders (default
  members-only privacy working), payments still disabled, fee note and
  invite-only copy intact. Security review: no findings (user-supplied
  creator/social links cleared as click-only navigation).

## Covered by design + code review (owner playtest still required)
Authenticated flows could not be driven end-to-end here without the
owner's account, so these are implemented server-side with permission
checks, audit logging and idempotency, and await owner playtest:
privacy change + public profile appearance on landing, data export
download, guild announcement/rules + event create/RSVP/cancel permission
boundaries, creator video/campaign submit → staff review → public display,
sponsor apply → approve-as-prospect → dashboard (and non-display until
agreement approval), cosmetic list/cancel/buy (escrow, provenance,
already-owned, own-listing, price bounds, fee split, expiry return),
market report → staff resolve/remove-with-return, membership cancel,
Business Center figures against known records.

## Owner playtest checklist
1. Ecosystem (key O) → Privacy: set public, reload logged-out landing
   portal — your showcase appears; set private — it disappears.
2. Download data export; confirm no passwords/tokens inside.
3. Guild tab: (leader/officer) save announcement/rules, schedule an
   event, RSVP, cancel.
4. Creators: if approved, submit a video + campaign; approve them in
   Admin → Ecosystem; confirm they appear on profile + calendar.
5. Market: list a store-bought cosmetic, cancel it (returns), re-list;
   buy another hero's cosmetic; report a listing; resolve/remove it in
   Admin → Ecosystem (escrow returns to seller).
6. Sponsors: submit an application; approve in Admin → Ecosystem;
   confirm prospect + dashboard, and that nothing displays until you
   approve the agreement + activate + set the window in Admin → Sponsors.
7. Admin → Ecosystem: sanity-check active players, trend, retention,
   marketplace, membership (sold = 0), sponsor revenue and finances
   ($0 until verified payments/expenses are recorded).

## Unchanged gates
Invite-only beta; payments disabled, prices unset, revenue $0; controlled
public launch BLOCKED (verified backup/restore + 10 real human testers);
no schema migration; no paid infrastructure; no gambling/pay-to-win.
