# ADR 0003: Each store has its own catalog and product types

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Stores under one merchant account may serve different brands and product
categories. Product types, products, categories, and orders could be shared at
the account level or scoped to each store.

## Decision

Product types, products, categories, variants, and orders are store-scoped.
Stores under the same merchant account never share catalog definitions or
order history. Store independence is enforced with database foreign keys and
composite constraints where appropriate.

## Rationale

- Different stores legitimately need different attribute definitions and
  product structures.
- Isolation is simpler to test when the store is the catalog boundary.
- Matches the product principle of store independence.

## Consequences and mitigations

### Costs

- Similar stores cannot reuse each other's product types; merchants rebuild
  definitions per store.
- Cross-store reporting must be assembled at the merchant-account level.

### Mitigations

- Keep definitions cheap to recreate; a catalog export/import tool is already
  deferred to post-MVP (CSV migration).
- Report orders by store using the store ID recorded on each order.

## Alternatives not selected

### Account-level shared product types

Sharing would couple schema changes across stores and weaken the isolation
invariant. It could be layered later as an explicit "copy type to store"
action rather than shared mutable state.

## Revisit this decision if

- Merchants repeatedly ask to reuse product types across their own stores.
