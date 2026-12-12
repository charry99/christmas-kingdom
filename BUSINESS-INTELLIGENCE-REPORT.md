# Christmas Kingdom — Business Intelligence Report

Beta 0.11.0 · Live Operations (2026-12-12). Verified records only. Payments
are disabled, membership/season pass are not on sale, and **real-money
revenue is $0**. Nothing in this report is estimated or backfilled.

## Where it lives

Admin → Live Ops → Business intelligence (Economy Manager / Game
Administrator / Super Admin), alongside the existing Business tab (expenses,
membership/season counts, sponsorships) and Growth tab (acquisition,
referral conversion, retention cohorts, CAC from recorded ad spend).

## Tracked lines

| Line | Source | Current truth |
| --- | --- | --- |
| Gross payment revenue | verified sponsor payments only | $0 (none recorded) |
| Refunds | payment provider (none connected) | $0 |
| Payment fees | payment provider (none connected) | $0 |
| Operating expenses | staff-recorded expense entries | none recorded yet |
| Net profit | gross − refunds − fees − expenses, per currency | $0 |
| Membership revenue | sales (not on sale) | $0; active members are staff test grants |
| Cosmetic sales | SNOW GOLD purchases (internal) | real-money $0; SNOW GOLD total shown separately |
| Season pass sales | sales (not on sale) | $0; premium holders are staff test grants |
| Sponsorship income | staff-recorded verified payments | $0 verified |
| Player conversion | paying accounts ÷ registrations | honest 0% while payments disabled |
| Customer retention | 7d cohort + Day 1/7/30 cohorts (Growth) | not measurable until accounts age |

Definitions are shown in the UI next to the numbers so staff grants and
SNOW GOLD can never be mistaken for revenue. Orphaned sponsor payments
(sponsor deleted) are excluded from verified totals and flagged by the
integrity check.

## Gated on owner approval + verified backup/migration

Orders, payment transactions, refunds and fees from a real provider;
membership/season-pass/cosmetic real-money sales; sponsor payment reversal.
Activation checklist: provider, pricing, legal/KYC/tax, terms and refund
policy (COMMERCIAL-LAUNCH-REPORT.md).
