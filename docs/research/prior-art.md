# Research: prior art

**Status:** notes on external prior art backing the open proposals and the
confirmed decision set. Findings inform decisions; they do not override the
decision log.

## Stripe Connect charge models

Verified against Stripe's charge-type documentation
(`docs.stripe.com/connect/charges` and destination-charge guides), 2026-12-07.

| | Direct charges | Destination charges | Separate charges & transfers |
|---|---|---|---|
| Merchant of record | Connected account | Platform (or connected account via `on_behalf_of`) | Platform |
| Charge created on | Connected account | Platform | Platform |
| Stripe fees debited from | Connected account (or platform, by config) | Platform | Platform |
| Refunds/chargebacks reduce | Connected account balance | Platform balance | Platform balance |
| Platform fee | `application_fee_amount` | `application_fee_amount` or `transfer_data.amount` | Manual |
| Multi-seller cart | No | No | Yes |
| Complexity | Low | Low | High |
| Stated best fit | "e-commerce platform for independent sellers" (Shopify example), SaaS | Marketplaces/on-demand (branded service, rideshare) | Multi-seller splits |

Key findings:

- Destination charges make the **platform** the merchant of record by default.
  Shifting it to the connected account requires `on_behalf_of`, plus `recipient`
  and `merchant` configuration on the connected account, and has cross-region
  settlement rules.
- `on_behalf_of` destination charges also constrain who can manage refunds and
  disputes.
- For indirect charges Stripe recommends assigning negative-balance and
  Stripe-fee responsibility to the platform, which conflicts with a
  merchant-responsible tax/fee posture.
- Direct charges require the `card_payments` capability on the connected
  account.

Decision impact: this table overturned the original destination-charges
proposal (old D-14) in favor of direct charges — see
[ADR 0014](decisions/0014-stripe-express-direct-charges.md). Zero application
fee for MVP keeps the platform out of funds flow entirely.

## Configurable catalog prior art

| System | Approach | Takeaway for Bazaar |
|---|---|---|
| Shopify | Metafields/metaobjects with typed definitions; product "options" defined at type level, combinations generated | Type-level options are the mainstream pattern; Bazaar deliberately chose product-level axes (ADR 0008) for structural variety within a type |
| Shopify | Option values are a closed set per product; out-of-stock combinations can be hidden | Supports ADR 0015's disable-instead-of-delete posture |
| Medusa (modules) | Product attributes via module extension; variants carry prices/stock/SKU | Confirms the fixed-commerce-columns + flexible-attributes split |
| BigCommerce custom fields | Typed product fields with storefront visibility and filtering flags | Confirms required/visible/filterable as the standard flag set (D-07) |
| Solidus/Spree option types | Type-level option types and values, variant per combination | Classic EAV-style approach; shows why stable IDs and archival matter (ADR 0009) |
| WooCommerce attributes | Global attribute taxonomies with per-product variation axes | Attributes as reusable definitions with per-product usage matches the product-type model |

Common industry pattern: **typed attribute definitions with stable identity,
never label-keyed values** — consistent with D-09.

## Guest checkout and entitlements

- Most storefront platforms default to guest checkout with optional account
  creation post-purchase; digital delivery (Steam, itch.io, Gumroad-style)
  keys access to an order/receipt rather than requiring a login.
- Supports ADR 0011: entitlements keyed by order + email with tokenized,
  expiring download links rather than required customer accounts.

## Flat-rate shipping

- Flat/free store-level shipping is the baseline configuration in every major
  platform before zones or carrier tables are configured; carrier-calculated
  rates are consistently an add-on requiring package dimensions.
- Supports ADR 0012 as the v1 default with a replaceable rate configuration.

## Research follow-ups

- P-03: JSONB filter-query performance needs an empirical benchmark, scheduled
  for Phase 2 with a ~10k-product synthetic catalog; Shopify and BigCommerce
  both maintain dedicated indexing/search layers for attribute filtering,
  which suggests the JSONB approach has a ceiling to measure
  (see [data-model.md](data-model.md)).
- Currency support is a broad list of Stripe-supported ISO currencies, one per
  store (ADR 0013).
