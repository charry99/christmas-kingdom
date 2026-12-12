# India Compliance Checklist (2026-12-12)

**Not legal or tax advice.** This is an owner review checklist. Commercial
payments must not be enabled before the owner reviews the required legal
and tax arrangements with qualified professionals (CA / lawyer). Items are
recorded in Admin → Business → Owner approval checklist when done.

## Business setup
- [ ] Decide business structure (proprietorship / partnership / LLP / private
      limited) and register accordingly (Udyam/MSME where applicable).
- [ ] PAN, bank account in the business/owner name for provider settlement.
- [ ] Trade licence / Shops & Establishments registration if applicable
      in the owner's state.
- [ ] Current account and bookkeeping from day one; separate game revenue
      from personal income.

## Tax
- [ ] GST: registration threshold analysis for services; if registered,
      GSTIN, tax invoices, monthly/quarterly returns, place-of-supply and
      OIDAR considerations for digital services to Indian/foreign players.
- [ ] GST on provider fees (input credit), TDS/TCS where applicable
      (including provider TCS under GST e-commerce provisions if applicable).
- [ ] Income tax: presumptive vs regular scheme, advance tax, records
      retention (invoices, settlement reports, refund proofs).
- [ ] Pricing display: decide tax-inclusive vs tax-exclusive consumer
      prices and state it clearly before checkout.

## Consumer protection & e-commerce
- [ ] Terms of service, privacy policy, refund/cancellation policy,
      community rules — published in-game before payments (registration
      already requires terms acceptance; payment terms must be added).
- [ ] Consumer Protection (E-Commerce) Rules: seller identity/contact,
      grievance officer with response timelines, no misleading pricing or
      fake scarcity, clear total price before payment.
- [ ] Digital goods refund rules stated plainly (consumed cosmetics,
      membership time used, chargeback handling).
- [ ] No gambling/lottery mechanics; no random paid loot boxes (already
      the design). Avoid "earn money" or investment-return claims for
      supporter packs (already disclaimed).

## Privacy & data (DPDP Act 2023)
- [ ] Privacy notice: what is collected (account, gameplay, support,
      feedback), purpose, retention, deletion path (account deletion and
      feedback delete-own exist).
- [ ] Consent for optional communications; data-principal rights process
      (access/correction/erasure) via support.
- [ ] Children's data: age gating/parental consent assessment if minors
      can play; no targeted ads to children.
- [ ] Security safeguards and breach-notification process.

## Payments regulation
- [ ] Provider KYC complete; settlement only to verified bank account.
- [ ] RBI payment-aggregator rules are the provider's licence burden —
      use a licensed PA/PG; never collect/store card data directly.
- [ ] Recurring payments (if ever): e-mandate rules, pre-debit
      notifications, easy cancellation. Current design avoids auto-renew.
- [ ] Chargeback/dispute process and evidence retention.

## IP & content
- [ ] Trademark search for "Christmas Kingdom" before commercial launch.
- [ ] Original assets/music only, or licensed; sponsor/creator disclosure
      rules (creator program already requires sponsorship disclosure).

## Gate
All applicable items reviewed → record `legal_review`, `tax_review`,
`business_setup`, `refund_policy` in the owner-approval checklist →
provider selection + prices → explicit owner sign-off → only then connect
live payments (separate code change, test-mode verification first).
