# Christmas Kingdom — Final Launch Checklist

Live version: Admin → Growth → Global launch & marketing → Final launch
checklist (staff mark items done; every mark is audit-logged). Owner-only
items need the Super Admin/owner personally. Do not open public registration
or announce a launch date until the blockers in `LAUNCH-READINESS-REPORT.md`
are cleared.

## Product checks

- [ ] **Registration tested end-to-end** — register with a beta invite (and,
  when opening, without one); terms acceptance + referral attribution verified.
- [ ] **Login + recovery tested** — log in/out; recover with the one-time
  recovery code; old sessions revoked.
- [ ] **Core gameplay playtested** *(owner)* — tutorial, gather/craft/quest/
  combat loop, daily gift, marketplace on a real hero.
- [ ] **Multiplayer verified with 2+ heroes** *(owner)* — presence, chat
  channels, party, guild, co-op boss hit + reward.
- [ ] **Mobile layout checked** — phone-width landing, auth, HUD, panels,
  bottom navigation, no horizontal scroll.
- [ ] **Security review current** — Audit Fix Batch 1 applied; rate limits,
  idempotency, least-privilege staff roles, audit log reviewed.
- [ ] **Payments state confirmed** *(owner)* — disabled + revenue $0, or
  provider/pricing/legal approved before any activation.
- [ ] **Verified backup created + restore-tested** *(owner)* — Admin →
  Backup: create, verify checksum, isolated restore test, external copy.
- [ ] **Support + moderation ready** — tickets answered, reports queue clear,
  mutes/blocks tested, Discord mod rules posted.

## Launch-asset checks

- [ ] **Official Discord created + link set** *(owner)* — 9-channel structure
  from `DISCORD-COMMUNITY-GUIDE.md`; invite pasted in Admin → Growth.
- [ ] **Official social accounts created + links set** *(owner)* — X, YouTube,
  Instagram, TikTok handles secured; links in Admin → Growth.
- [ ] **Trailer captured from real gameplay** *(owner)* — storyboard in
  `TRAILER-STORYBOARD.md`; no fabricated footage; owner approves the cut.
- [ ] **Launch content approved** *(owner)* — 60-item library reviewed;
  approve only what will actually be posted, in calendar order.
- [ ] **Registration mode decision made** *(owner)* — stay invite-only or open
  public beta in Admin → Beta (opening requires confirmation).

## Go / no-go

- **GO invite-only launch marketing** when product checks pass and links/
  content are approved.
- **GO public registration** only after the verified backup exists, the
  owner playtest passes, and support/moderation coverage is staffed.
- **NO-GO** for payments until provider + pricing + legal + migration gates
  clear (see `COMMERCIAL-LAUNCH-REPORT.md`).
