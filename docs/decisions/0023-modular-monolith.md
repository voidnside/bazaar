# ADR 0023: Modular monolith with explicit module boundaries

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

The application could be structured as a modular monolith, as separate
services, or as an unstructured single codebase. Premature service operations
are a known cost; so is a codebase with no enforced boundaries.

## Decision

One deployment and one codebase, organized as a **modular monolith** with ten
explicit modules, each exposing a narrow service interface:

| Module | Owns |
|---|---|
| Identity and access | Authentication, merchant membership, authorization |
| Merchant accounts | Account settings, payment connection |
| Stores | Store creation, slugs, branding, active-store context |
| Catalog | Product types, attribute definitions, products, variants, categories |
| Storefront | Published catalog queries, product display, filters |
| Cart and checkout | Validated prices, purchasable variants, checkout transition |
| Orders | Immutable purchase snapshots, state transitions |
| Payments | Stripe integration, verified payment events, refunds |
| Fulfillment | Stock operations, physical completion, digital entitlements |
| Media | Product images, private digital assets |

Cross-module calls go through the service interfaces, not through another
module's tables or internals. Modules are tested independently, and tenant
scoping is enforced at the access boundary.

## Rationale

- Avoids premature microservice operations while keeping domain boundaries
  explicit enough to test and evolve.
- Matches the tenancy and isolation rules in ARCHITECTURE.md: one authorization
  path, one place per data-access area to apply it.
- Payments, fulfillment, and catalog are the areas most likely to grow; giving
  them clear seams now lowers later extraction cost.

## Consequences and mitigations

### Costs

- Module boundaries are convention-enforced; a shared codebase can still leak
  dependencies without tooling.
- Narrow interfaces add indirection compared to direct calls.

### Mitigations

- Add lint/dependency rules (for example import-boundary checks) when the
  scaffold exists.
- Keep each module's public surface in one file so reviews can see the
  contract.
- Per-module integration tests with cross-tenant negative cases.

## Alternatives not selected

### Separate services per domain

Operational overhead (network boundaries, distributed transactions for
checkout) unjustified for a single team and an MVP timeline.

### Unstructured single codebase

Fastest initially; guarantees entanglement of catalog, checkout, and payment
logic that the invariants require to be independently testable.

## Revisit this decision if

- A module needs independent scaling or a distinct deployment cadence.
- Checkout/stock contention reveals a hot path worth isolating.
