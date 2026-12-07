# ADR 0005: V1 supports physical and digital goods

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

The platform could launch with physical goods only, digital only, or both.
Digital and physical products share catalog and checkout foundations but differ
in fulfillment: stock and shipping versus entitlement-gated file access.

## Decision

V1 supports both physical and digital products, including mixed carts and
mixed orders. Fulfillment state is tracked per order line so digital lines can
become available while physical lines remain unfulfilled. Services,
subscriptions, and marketplace selling stay out of scope.

## Rationale

- The catalog and checkout model is shared, so supporting both is mostly a
  fulfillment concern.
- The digital path proves the entitlement and private-file design cheaply.
- Mixed carts are a natural consequence of one catalog per store.

## Consequences and mitigations

### Costs

- Order lines need independent fulfillment state, not one order-level flag.
- Stock logic must apply only to physical variants while entitlements apply
  only to digital ones.

### Mitigations

- Model fulfillment at the order-line level from the start (see
  [checkout-flow.md](../checkout-flow.md)).
- Keep inventory operations transactional and guarded against overselling.

## Alternatives not selected

### Physical-only v1

Simpler fulfillment, but excludes the digital demonstration scenario and the
entitlement design entirely.

### Digital-only v1

Fastest path to a working store, but skips the stock concurrency invariants
that are core to the commerce claims.

## Revisit this decision if

- Fulfillment complexity threatens the MVP timeline; the phases can be split
  so digital or physical ships first.
