# ADR 0012: Flat-rate shipping with address collection and manual tracking

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Physical orders need a shipping address and a shipping rate. Carrier
integrations, shipping labels, and zones are non-goals for v1, but merchants
still need to collect destinations and mark shipments done.

## Decision

- Orders containing physical lines collect a shipping address at checkout.
- Each store configures one flat shipping rate, or free shipping.
- Fulfillment is manual: the merchant marks physical order lines fulfilled and
  may enter an optional tracking number.
- No shipping zones, carrier-calculated rates, label printing, or automated
  carrier tracking in v1.

## Rationale

- Covers the actual v1 workflow (receive address, ship it, tell the buyer)
  without carrier dependencies.
- Flat rate keeps checkout math exact and webhook handling simple.

## Consequences and mitigations

### Costs

- Flat rates can under- or over-charge for real shipments; the merchant
  absorbs the variance.
- No automated tracking updates for buyers.

### Mitigations

- Store-level rate configuration with clear display before payment.
- Emit order-status emails when the merchant enters a tracking number.
- Design the rate config so zones or carrier tables can replace it later.

## Alternatives not selected

### Carrier-calculated rates

Requires carrier accounts, package dimensions, and live API calls at checkout;
deferred with carrier integrations.

### Digital-only checkout in v1

Rejected because physical fulfillment is half of the confirmed scope (D-05).

## Revisit this decision if

- Merchants repeatedly lose money on shipping, or ask for zones and
  dimensional rates.
