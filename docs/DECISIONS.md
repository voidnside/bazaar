# Decision log

Confirmed decisions live as full ADRs in [`decisions/`](decisions/). This file
is the index. Proposals that still need validation are listed at the bottom.

## Confirmed decisions

| ID | Decision | ADR |
|---|---|---|
| D-01 | Hosted multi-merchant platform, not self-hosted v1 | [0001](decisions/0001-hosted-multi-merchant-platform.md) |
| D-02 | One merchant account can manage multiple stores | [0002](decisions/0002-multiple-stores-per-account.md) |
| D-03 | Each store has its own catalog and product types | [0003](decisions/0003-store-scoped-catalog.md) |
| D-04 | One payment account is shared by a merchant account's stores | [0004](decisions/0004-shared-payment-account.md) |
| D-05 | V1 supports physical and digital goods | [0005](decisions/0005-physical-and-digital-goods.md) |
| D-06 | Product types are created from blank; no starter templates in v1 | [0006](decisions/0006-product-types-from-blank.md) |
| D-07 | Custom field types: text, number with optional unit, boolean, single-select, multi-select, date | [0007](decisions/0007-custom-field-type-set.md) |
| D-08 | Variant axes are defined per product, not enforced by product type | [0008](decisions/0008-variant-axes-per-product.md) |
| D-09 | Custom-field schema changes must be safe | [0009](decisions/0009-safe-schema-changes.md) |
| D-10 | Storefront customization is limited to branding basics in v1 | [0010](decisions/0010-branding-only-customization.md) |
| D-11 | Guest checkout by default, with optional account creation after purchase | [0011](decisions/0011-guest-checkout-optional-accounts.md) |
| D-12 | Address collection, one flat/free rate per store, manual fulfillment with optional tracking | [0012](decisions/0012-flat-rate-shipping.md) |
| D-13 | One currency per store; integer minor units; tax-exclusive | [0013](decisions/0013-single-currency-per-store.md) |
| D-14 | Stripe Express with direct charges; merchant is merchant of record; zero platform fee for MVP; full refunds in v1 | [0014](decisions/0014-stripe-express-direct-charges.md) |
| D-15 | Variant combinations auto-generated with a cap; disableable, never deleted | [0015](decisions/0015-auto-generated-variant-combinations.md) |
| D-16 | Each variant carries its own private digital file | [0016](decisions/0016-per-variant-digital-files.md) |
| D-17 | Publication states draft/published/archived; required-field changes grandfather and gate publishing | [0017](decisions/0017-publication-states-publish-gate.md) |
| D-18 | Vercel hosting, Cloudflare R2 storage, Resend email | [0018](decisions/0018-vercel-r2-resend.md) |
| D-19 | Application stack: Next.js App Router, strict TypeScript, PostgreSQL, Drizzle, Zod | [0019](decisions/0019-application-stack.md) |
| D-20 | Merchant authentication is email and password via an established auth library | [0020](decisions/0020-merchant-auth-email-password.md) |
| D-21 | Stock decrements at pending-order creation with guarded updates and expiry release | [0021](decisions/0021-stock-decrement-expiry-release.md) |
| D-22 | Categories are a nested hierarchy, one primary category per product in v1 | [0022](decisions/0022-nested-categories.md) |
| D-23 | Modular monolith with ten explicit modules and narrow service interfaces | [0023](decisions/0023-modular-monolith.md) |

D-14 supersedes the original destination-charges wording; see the ADR context
section for why.

## Proposed technical choices

| ID | Proposal | Status |
|---|---|---|
| P-01 | Next.js App Router, TypeScript, PostgreSQL, Drizzle, and Zod | Resolved — see [ADR 0019](decisions/0019-application-stack.md). |
| P-02 | Stripe Connect for merchant-owned payment accounts | Resolved — see [ADR 0014](decisions/0014-stripe-express-direct-charges.md). |
| P-03 | Store-specific custom values in validated JSONB keyed by stable attribute IDs | **Validated** at 10k products: all filter shapes ≤7 ms p95 with no GIN index — see [research/jsonb-benchmark.md](research/jsonb-benchmark.md). Rebenchmark beyond 100k/store. |
| P-04 | One application deployment with explicit modules | Resolved — see [ADR 0023](decisions/0023-modular-monolith.md). |
| P-05 | Account creator is the owner in v1; membership records for later staff roles | Resolved — see [ADR 0002](decisions/0002-multiple-stores-per-account.md). |

## Open items before implementation

**None.** All pre-implementation decisions are recorded as ADRs 0001–0023.

Post-launch revisits (not blocking): platform take-rate pricing (ADR 0014),
catalog templates (ADR 0006), and the deferred items in
[MVP.md](MVP.md).
