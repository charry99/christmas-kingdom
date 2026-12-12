# Christmas Kingdom: Eternal Winter — Brand Guidelines

Premium fantasy MMORPG identity for a free, browser-based Christmas MMORPG.
Implemented in `client/src/theme.css`, the landing page in `client/src/App.tsx`
(`KingdomCrest`, gold serif wordmark) and `server/src/marketing.ts` (`BRAND`).

## Name & lockup

- **Name:** Christmas Kingdom
- **Subtitle:** ETERNAL WINTER (letterspaced caps under the wordmark)
- **Tagline:** "A living Christmas fantasy MMORPG in your browser."
- **Promise:** "Gather, craft, quest, battle and celebrate with real heroes —
  free to play, cosmetic-only store, no pay-to-win, no gambling."
- **Crest:** gold-rimmed emerald shield, pine with star topper, crimson banner,
  snow dots. Procedural SVG (`KingdomCrest` in App.tsx) — no external assets.
  Minimum clear space = crest height ÷ 4; never stretch, recolour or place on
  busy photography without the dark gradient scrim used on the landing hero.

## Colour palette (theme.css tokens)

| Token | Hex | Use |
|---|---|---|
| Night | `#071a24` | Page background, deep winter sky |
| Emerald | `#0e2a26` | Panels, crest field |
| Gold | `#f2b63c` | Borders, accents, currency |
| Gold bright | `#ffe9a8` | Highlights, wordmark gradient peak |
| Crimson | `#d63a2f` | Primary actions (Play Now, claim) |
| Ice | `#7dd3fc` | Boss/ice accents, links on dark |
| Snow | `#f4fbf7` | Primary text on dark |

Wordmark uses the `.ck-gold-text` gradient (cream → gold → cream → deep gold).
Dark theme only: the kingdom is a winter night; do not invert to a light theme.

## Typography

Local system stacks only (no external font hosts — zero-cost + privacy):

- **Display/serif:** "Iowan Old Style", "Palatino Linotype", Palatino, Georgia —
  wordmark, section headings, panel titles. Black weight, tight leading.
- **UI/sans:** system-ui stack — body, buttons, HUD. Bold for actions.
- Letterspaced caps (0.38em) only for the ETERNAL WINTER subtitle and small
  status labels; never for body copy.

## Voice

- Warm and festive, never hype-driven: state what is playable today and label
  what is planned (e.g. classes are Premium Phase 3, not playable yet).
- Always name the beta status honestly (invite-only until the owner opens
  registration in Admin → Beta).
- SNOW GOLD is in-game coin only — never cash, crypto, or an investment.
- No guaranteed earnings, no fake scarcity, no invented player counts,
  testimonials, ratings or reviews.
- Rewards copy always states the exact amount, cap and once-only rule.

## Imagery

- Real gameplay only: live renderer previews, genuine screenshots/recordings
  from the current build, labelled as such.
- Never stock photos, AI-generated "gameplay", or staged trades/fake players.
- Screenshots must not expose private chat, emails or invite codes.

## Landing page structure (implemented)

Hero (live renderer + crest + Play Now / Request invite / Log in) → sticky
section nav → announcements → six regions → live-renderer region preview →
how it plays → events & seasons → launch events with published rules →
searchable guides (quests/areas/skills from the live catalog) → community &
Discord structure → referral check → invite request → FAQ → status/legal.
Mobile-first: single column, thumb-reach CTAs, no horizontal scroll.

## Do / Don't

- Do: show real online counts, real catalog numbers, real reward amounts.
- Do: keep CTAs honest ("Request a beta invite" while invite-only).
- Don't: "Play now — instant access" while registration is invite-only.
- Don't: imply classes, payments or a Discord exist before they do; official
  links appear only after staff set them in Admin → Growth.
