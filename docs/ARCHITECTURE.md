# Architecture

**Status:** accepted architectural direction; exact package choices (P-01) and
table schemas remain in design. See [data-model.md](data-model.md) for the
proposed logical schema.

## System shape

Bazaar is planned as a **hosted multi-tenant SaaS** implemented initially as a
modular monolith. One deployment serves many merchant accounts. Each merchant
account can own multiple stores.

```text
Platform
└── Merchant account (tenant; connected payment account)
    ├── Store A (storefront, catalog, orders)
    └── Store B (storefront, catalog, orders)
```

The initial application can serve merchant administration and customer
storefronts from one web app. Domain boundaries should remain explicit so that
modules can be tested independently. Microservices are not part of the initial
design.

## Proposed stack

| Concern | Proposal | Notes |
|---|---|---|
| Web application | Next.js App Router | Familiar from both portfolio projects |
| Language | TypeScript, strict mode | Shared application and domain types |
| Database | PostgreSQL | Relational commerce data plus JSONB custom values |
| Database layer | Drizzle | Aligns with Bookwise; decision remains provisional |
| Validation | Zod | Validate forms, API inputs, and custom attribute values |
| Payments | Stripe Connect | Proposed provider for merchant-owned accounts |
| Object storage | S3-compatible private/public storage | Public product media; private digital assets |
| Tests | Vitest and PostgreSQL integration tests | Test business invariants and tenant isolation |

Use the simplest deployment that supports the chosen host and PostgreSQL
provider. A monorepo or separate deployable customer/admin apps is not required
for the first version.

## Ownership and tenancy

### Conceptual entities

```text
User
└── MerchantMembership
    └── MerchantAccount
        ├── ConnectedPaymentAccount
        └── Store
            ├── StoreSettings
            ├── ProductType
            ├── Product
            │   └── ProductVariant
            ├── Category
            └── Order
                └── OrderLine
```

- A user authenticates to the platform.
- A merchant account is the tenant boundary and represents the business
  connected to payments.
- A store is an independently branded sales channel owned by that account.
- Products, product types, categories, and orders are store-scoped.
- The initial user who creates the merchant account is its owner. Membership
  entities leave room for future staff roles.

### Isolation rules

- Resolve the active merchant account and store from authenticated membership,
  never from an untrusted client-supplied ID alone.
- Scope every merchant/store query server-side.
- Use database foreign keys and, where appropriate, composite constraints to
  ensure records belong to the correct store and merchant account.
- Treat product media and digital-file authorization as tenant-scoped data too.
- Add cross-tenant negative tests for every data-access area.
- PostgreSQL row-level security is not required for v1; revisit if the threat
  model or deployment demands defense in depth.

## Catalog model

### Fixed commerce data

Keep stable commerce concepts in relational columns and tables: merchant
account, store, product, product type, variant, SKU, price, currency,
fulfillment mode, stock, order, and payment state.

### Configurable product types

A store owns its product types. Each product type contains attribute
definitions with stable IDs and configuration such as:

- Stable field ID/key and merchant-facing label
- Data type and validation constraints
- Required status
- Storefront visibility
- Filterable status
- Select options or an optional numeric unit, where applicable

Product-specific custom values are stored as JSONB keyed by stable attribute
IDs. They are validated against the product type definition on every write.
Labels are presentation data and must not be used as value keys.

The JSONB approach avoids a database migration for every merchant-defined field.
Only explicitly filterable attributes should be exposed to dynamic facet
queries. Query performance and indexing must be validated against expected
catalog sizes before scaling beyond the initial product.

### Schema evolution

- Attribute definitions have stable identities.
- Renaming a label does not change the stored value identity.
- Once used, an attribute's data type cannot be changed silently. A type change
  requires a new field and an explicit migration path.
- Archive fields and options rather than deleting historical meaning.
- Adding a required field to an in-use product type must either be backfilled
  or explicitly grandfather existing products.
- Order lines preserve purchase-time snapshots and do not depend on the current
  product-type schema.

### Products and variants

- A product selects one store-owned product type.
- Descriptive product values come from that type's custom fields.
- A product can define its own variant axes, such as Color and Size.
- Each purchasable combination is a distinct variant with its own SKU and price.
- Physical variants have stock quantities; digital fulfillment is granted
  after payment confirmation.
- A product without visible options still has one default variant so cart,
  order, and pricing logic have one consistent sellable unit.

The exact combination-generation UX, limits on axes/variants, and whether
digital variants can grant different files remain implementation decisions.

## Commerce domains

Keep business rules separated into modules with narrow service interfaces:

- **Identity and access** — authentication, merchant membership, authorization
- **Merchant accounts** — account settings and payment connection
- **Stores** — store creation, slugs, branding, and active-store context
- **Catalog** — product types, definitions, products, variants, categories
- **Storefront** — published catalog queries, product display, and filters
- **Cart and checkout** — validated prices and purchasable variants
- **Orders** — immutable purchase snapshots and state transitions
- **Payments** — provider integration and verified payment events
- **Fulfillment** — stock reservation, physical completion, digital entitlements
- **Media** — product images and protected digital files

These are logical boundaries within one application and one deployment, not
initially separate services.

## Payments and order integrity

- Store the connected payment-account reference on the merchant account.
- Include the originating store and order identifiers in provider metadata.
- Verify webhook signatures and process events idempotently.
- Do not mark an order paid based only on a browser redirect.
- Preserve order-line snapshots of product name, SKU, quantity, and price at
  purchase time.
- Keep monetary values in integer minor units or an explicitly exact decimal
  representation; never use floating-point arithmetic for money.
- If an account represents a different legal business, use a separate merchant
  account and payment connection.

Stripe Connect is decided: Express accounts with direct charges, the connected
account as merchant of record, zero platform fee for MVP, and merchant-initiated
full refunds. See [ADR 0014](decisions/0014-stripe-express-direct-charges.md).

## Fulfillment and files

- Physical inventory belongs to a variant and is changed through guarded,
  transactional operations.
- Inventory must not become negative when concurrent checkout attempts compete
  for the last units.
- Digital assets are stored privately. A public storefront must never expose a
  permanent object-storage URL.
- Digital access is granted only after verified payment and is checked against
  the order entitlement when a download is requested.
- Mixed carts use order-line-level fulfillment state so digital access does not
  wait for physical shipment and vice versa.

## Security and reliability invariants

1. A merchant cannot access another merchant's account or data.
2. A store cannot access another store's private catalog or orders.
3. Client input never determines the final price, payment state, or stock
   balance.
4. Payment webhooks can be safely retried.
5. Product schema validation happens server-side.
6. Order history remains intelligible after products or attribute definitions
   change.
7. Digital download access requires a valid paid entitlement.

## Deferred and revisit triggers

No open decisions block implementation. Revisit later:

- Background/webhook processing limits under Vercel (ADR 0018).
- Row-level security remains out of scope for v1; revisit if the threat model
  or deployment demands defense in depth.
- JSONB filter benchmark runs during Phase 2 (P-03, scheduled).
