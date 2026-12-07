# Ecom

A hosted, multi-merchant ecommerce platform where each merchant can manage
multiple stores and define the catalog that fits each one.

The project is intended to support catalog-driven physical and digital goods.
Its central product challenge is letting merchants customize product types and
attributes without weakening core commerce behavior such as pricing, variants,
inventory, checkout, and orders.

## Status

**All five MVP phases implemented.** 101 tests pass across tenancy, catalog,
publication, media, storefront, cart, checkout, webhooks, fulfillment, and
entitlements.

- Phase 1 — merchant accounts, stores, active-store switching
- Phase 2 — configurable catalog, variants, publication states, media
- Phase 3 — public storefront, filters, nested categories, revalidating cart
- Phase 4 — checkout, orders, signed idempotent webhooks (dev simulator;
  switch to Stripe with `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET`)
- Phase 5 — merchant order dashboard, line-level fulfillment with tracking,
  entitlement-gated downloads, full refunds with auto-restock, transactional
  email via the dev inbox (`sent_email` table; set `RESEND_API_KEY` for Resend)

Deferred items remain listed in [docs/MVP.md](docs/MVP.md).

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
- [Decision log](docs/DECISIONS.md) — index of confirmed decisions, proposals,
  and post-launch revisits
- [Decisions](docs/decisions/) — full ADRs, one file per confirmed decision
- [Research](docs/research/prior-art.md) — Stripe charge models and catalog
  prior art

## Initial technical direction

The leading stack proposal is Next.js App Router, TypeScript, PostgreSQL,
Drizzle, and Zod. This aligns with the existing Bookwise project’s stack and
with Stockroom’s use of Next.js, TypeScript, and PostgreSQL. The stack remains
provisional until implementation planning.
