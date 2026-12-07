# ADR 0013: One currency per store, tax-exclusive pricing

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

The platform could support multi-currency pricing and automated tax
calculation, or keep money handling simple. The platform is not the seller of
record for every store.

## Decision

- Each store has exactly one currency, selected at store creation from a
  broad list of Stripe-supported ISO currencies.
- All monetary values are stored in integer minor units; no floating-point
  arithmetic anywhere.
- Prices are tax-exclusive by default; the merchant is responsible for
  determining and remitting their own taxes.
- Automated tax calculation and multi-currency display are out of scope for
  v1.

## Rationale

- One currency per store keeps prices, webhooks, refunds, and reports exact.
- Tax automation conflicts with the "not seller of record" posture and is an
  explicit non-goal.
- Minor-unit integers avoid rounding defects in carts, orders, and refunds.

## Consequences and mitigations

### Costs

- Shoppers in other currencies see no conversion (or their card issuer
  converts).
- Merchants in unsupported-by-Stripe currencies cannot sign up.
- Merchants must handle tax themselves, which some will get wrong.

### Mitigations

- Supported list = Stripe-supported ISO currencies; validate the chosen
  currency against Stripe at store creation.
- Store currency on the store and echo it on every price, cart, and order
  payload.

## Alternatives not selected

### Multi-currency at launch

Adds FX rates, per-currency rounding, and refund edge cases to Phase 4 with no
validated demand.

### Platform tax calculation (Stripe Tax)

Useful later; requires tax-registration posture the platform has not decided.

## Revisit this decision if

- Merchants in unsupported currencies are blocked, or tax automation becomes a
  sales requirement.
