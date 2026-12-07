# ADR 0014: Stripe Connect Express accounts with direct charges

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

The platform needs merchant-owned payment accounts shared across a merchant
account's stores (D-04). Stripe Connect offers three charge patterns, and the
merchant-of-record posture differs for each. The product brief states that the
platform operator is not the seller of record for every store, and D-13 places
tax responsibility on the merchant.

Note: this ADR refines the original D-14 entry, which proposed destination
charges. Verification against Stripe's charge-type documentation showed that
destination charges default the platform to merchant of record, conflicting
with the product brief. Direct charges were selected instead.

## Decision

- Merchants onboard as **Express** accounts, connected once per merchant
  account and shared by its stores.
- Use **direct charges**: each charge is created on the connected account
  (using the `Stripe-Account` header), making the connected account the
  merchant of record.
- The platform takes **zero application fee through MVP and launch**; no
  `application_fee_amount` is set. Take-rate pricing is an explicit post-launch
  revisit, not an open implementation item.
- Connected accounts must hold the `card_payments` capability.
- Refunds are merchant-initiated full refunds from the order detail page;
  partial refunds are deferred. Refunds and chargebacks settle against the
  connected account's balance.
- Refunding a physical line **auto-restocks** its quantity in the same
  transaction as the refund record.
- Payment confirmation comes only from verified, signature-checked,
  idempotently processed webhooks. Webhook events are routed by their
  `account` field to the owning merchant account.
- Provider metadata always carries `store_id` and `order_id`.

## Rationale

- The connected account is merchant of record, matching the product brief and
  the merchant-owned tax posture in D-13 without `on_behalf_of` complexity.
- Stripe's guidance maps direct charges to "e-commerce platform for independent
  sellers"; shoppers transact with the merchant's store, not the platform.
- Fees, refunds, and chargebacks land on the seller's balance, which is the
  correct economic and legal party.
- With zero platform fee there is no platform-side funds flow to reconcile in
  v1.

## Consequences and mitigations

### Costs

- The platform earns nothing per transaction through launch; monetization is
  an explicit post-launch decision.
- Each connected account needs `card_payments` active; a merchant who disables
  it breaks their own checkout.
- Funds settle in the connected account's country; cross-border settlement
  rules are the merchant's concern.
- Webhook handling must resolve the account → merchant mapping on every event.

### Mitigations

- Monitor capability status during onboarding and surface account issues in
  the dashboard.
- Persist the connected-account ID on the merchant account and resolve events
  against it; reject events for unknown accounts.
- Keep webhook processing idempotent and replay-safe (MVP Phase 4 acceptance).
- Design the fee as a single optional `application_fee_amount` so a take rate
  can be added later without changing charge type.

## Alternatives not selected

### Destination charges (original D-14 proposal)

Platform is merchant of record by default; `on_behalf_of` can shift it but
requires recipient and merchant onboarding configuration and platform-mediated
refunds. No benefit at MVP stage.

### Destination charges with platform as merchant of record

Simplest integration but contradicts the product brief and moves tax and
liability posture onto the platform.

### Standard accounts

Merchant fully owns their Stripe account with less platform control over
onboarding, capabilities, and metadata.

## Revisit this decision if

- The platform needs a take rate early and direct-charge fee economics prove
  insufficient.
- Refund or dispute management must be delegated into the merchant's Express
  Dashboard more deeply.
- Settlement country or cross-border flows become a merchant blocker.
