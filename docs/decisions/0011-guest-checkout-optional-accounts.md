# ADR 0011: Guest checkout with optional accounts

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

The platform could require customer accounts, allow only guest checkout, or
combine guest checkout with optional account creation. Digital entitlements and
order lookups need a durable identity for the buyer.

## Decision

Checkout is guest by default. After purchase, the buyer can optionally create
an account to see their order history. Digital entitlements and order lookup
are keyed to the order and its email address, not to a login session.
Authentication for checkout is never required.

## Rationale

- Required accounts add friction and abandonments at the highest-value step.
- Entitlements must not depend on the buyer remembering a password; the order
  plus verified email is sufficient.
- Account creation after purchase converts interested buyers without gating
  the sale.

## Consequences and mitigations

### Costs

- The platform now has two identity systems: merchant auth and lightweight
  customer accounts.
- Email-based order lookup and download links are an abuse surface (enumeration,
  spamming).

### Mitigations

- Use tokenized, expiring order/download links instead of open email lookup;
  rate-limit requests per address and IP.
- Keep customer accounts minimal in v1: identity plus linked orders, no saved
  payment methods.

## Alternatives not selected

### Accounts required

Highest friction; rejected for conversion reasons.

### Guest only, no accounts

Simplest, but forgoes repeat-customer order history entirely; account creation
after purchase is cheap once orders exist.

## Revisit this decision if

- Merchants need customer accounts for pricing, loyalty, or repeat purchasing.
