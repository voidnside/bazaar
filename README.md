# Bazaar

A multi-merchant ecommerce platform where each merchant can manage multiple
stores and define the catalog that fits each one.

The project is intended to support catalog-driven physical and digital goods.
Its central product challenge is letting merchants customize product types and
attributes without weakening core commerce behavior such as pricing, variants,
inventory, checkout, and orders.

## Status

**All five MVP phases implemented.** 112 unit/integration tests plus a
9-scenario Playwright suite pass across tenancy, catalog, publication, media,
storefront, cart, checkout, webhooks, fulfillment, entitlements, and auth
hardening.

- Phase 1 — merchant accounts, stores, active-store switching
- Phase 2 — configurable catalog, variants, publication states, media
- Phase 3 — public storefront, filters, nested categories, revalidating cart
- Phase 4 — checkout, orders, signed idempotent webhooks (dev simulator;
  switch to Stripe with `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET`)
- Phase 5 — merchant order dashboard, line-level fulfillment with tracking,
  entitlement-gated downloads, full refunds with auto-restock, transactional
  email via the dev inbox (`sent_email` table; set `RESEND_API_KEY` for Resend)

Deferred items remain listed in [docs/MVP.md](docs/MVP.md).

## Highlights

- **Merchant-defined catalog without breaking commerce** — product types
  declare typed attribute schemas, validated with Zod at every boundary and
  stored as indexed JSONB; pricing, variants, inventory, checkout and orders
  keep working. A benchmark at 10k products backs the filter design.
- **Tenancy enforced in the query layer** — with cross-tenant isolation tests,
  not just a `where` clause someone can forget.
- **Checkout is server-side** — prices and availability are revalidated before
  an order exists; webhooks are signed and idempotent; the payment provider
  sits behind a port that runs a dev simulator and flips to real Stripe when
  `STRIPE_SECRET_KEY` is set.
- **Two fulfillment paths** — physical goods and entitlement-gated digital
  downloads, with refunds that automatically restock.
- **Five MVP phases shipped end to end** — tenancy and auth hardening, the
  configurable catalog, storefront and cart, checkout/orders/webhooks, then
  fulfillment, entitlements and refunds; each phase has its own acceptance
  criteria in [docs/MVP.md](docs/MVP.md).

**Not deployed — there is no hosted demo.** Everything runs locally
(`pnpm db:dev` + `pnpm dev`); the seeded merchants, products and orders are
**development-only sample data**. Payments are **simulated by default** —
the dev provider completes checkout without moving money. Real Stripe
charges require `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET`, which are
intentionally unset here.

## Screenshots

**Storefront with merchant-defined attribute filters**

![Coffee storefront with origin, roast and altitude filters beside three products](docs/screenshots/01-storefront.jpeg)

**Cart — prices and availability revalidated before checkout**

![Cart page showing Yirgacheffe with variant SKU, subtotal and checkout button](docs/screenshots/02-cart.jpeg)

**Checkout — email, shipping address and order summary**

![Checkout form with email and shipping fields above the order summary](docs/screenshots/03-checkout.jpeg)

**Merchant dashboard — multiple stores under one account**

![Dashboard listing three stores with Make active buttons and a quick-create form](docs/screenshots/04-dashboard.jpeg)

## Testing

```bash
pnpm db:dev        # embedded PostgreSQL (dev on :5433, vitest uses :5434)
pnpm test          # 112 vitest unit/integration tests
pnpm build         # required once before E2E
pnpm test:e2e      # Playwright: auth, catalog/storefront/checkout, fulfillment
pnpm bench:filters # P-03 JSONB benchmark at 10k products
```

The E2E suite runs against a fresh `ecom_e2e` database and a production build
on port 3200 with the dev payment provider.

## Product direction

- One merchant account can own multiple independent stores.
- Each store has its own storefront, branding, catalog, and orders.
- Merchants define product types and typed custom attributes from a blank slate.
- Products can have per-product variant axes such as size and color.
- Physical and digital products have distinct fulfillment paths.
- A merchant connects one payment account shared by their stores.

## Documentation

- [Product brief](docs/PRODUCT.md) — users, workflows, v1 scope, and boundaries
- [Architecture](docs/ARCHITECTURE.md) — tenancy, catalog model, modules, and
  technical direction
- [Data model](docs/data-model.md) — proposed logical schema, storage rules,
  and transaction boundaries
- [Checkout flow](docs/checkout-flow.md) — cart, order, payment, refund, and
  fulfillment state transitions
- [MVP plan](docs/MVP.md) — proposed delivery phases and acceptance criteria
- [Operations](docs/OPERATIONS.md) — runbook: env vars, testing, migrations,
  provider switching, deployment, backups, known production gaps
- [Decision log](docs/DECISIONS.md) — index of confirmed decisions, proposals,
  and post-launch revisits
- [Decisions](docs/decisions/) — full ADRs, one file per confirmed decision
- [Research](docs/research/prior-art.md) — Stripe charge models and catalog
  prior art

## Stack

Next.js (App Router) · TypeScript · PostgreSQL · Drizzle ORM · Zod · Better
Auth · Stripe · Tailwind CSS · Vitest · Playwright — see
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the pieces fit together.
