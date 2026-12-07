# ADR 0004: One payment account shared by a merchant account's stores

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Payments can be connected per store or once per merchant account. The legal
business behind the stores is the same entity, and the platform is not the
seller of record.

## Decision

The merchant account connects one payment account (Stripe Connect, see
[ADR 0014](0014-stripe-express-destination-charges.md)) that is shared by all
of its stores. Every order records the store that originated the purchase, and
the originating store and order identifiers are included in provider metadata.

## Rationale

- Merchants connect payments once, not once per store.
- One legal business maps to one connected payment account.
- Store identity on the order preserves per-store reporting and reconciliation
  even though funds settle to a single account.

## Consequences and mitigations

### Costs

- Payouts mix revenue from all of the account's stores.
- Per-store settlement reporting cannot come from payout data alone.

### Mitigations

- Store `store_id` and `order_id` in provider metadata and in local order
  records so reporting is derived locally.
- Build merchant reporting grouped by store, not by payout.

## Alternatives not selected

### Per-store payment accounts

Rejected for v1 (non-goal): it complicates onboarding and assumes each store
is a separate legal entity, which the platform does not verify.

### Platform-held merchant funds

Marketplace-held funds and platform-managed payouts are non-goals and would
change the platform's regulatory posture.

## Revisit this decision if

- Merchants need payouts separated per store or per brand.
- A store is operated by a different legal business than its account.
