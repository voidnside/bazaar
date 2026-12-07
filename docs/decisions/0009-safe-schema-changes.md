# ADR 0009: Custom-field schema changes must be safe

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Attribute definitions are merchant-defined after products already hold values.
Editing a definition can silently reinterpret stored data, orphan values, or
corrupt order history if the platform allows destructive changes.

## Decision

- Attribute definitions have stable IDs; labels are presentation only and are
  never used as value keys.
- An attribute's data type cannot be changed in place once it is used. A type
  change requires creating a new field plus an explicit migration path.
- Fields and select options are archived, not deleted, so historical meaning
  survives.
- Adding a required field to an in-use product type never auto-unpublishes or
  blocks edits; validation gates the publish transition instead (see
  [ADR 0017](0017-publication-states-publish-gate.md)).
- Order lines keep purchase-time snapshots and never depend on the current
  product-type schema.

## Rationale

- Product principle: changing a catalog definition must not silently corrupt
  existing products or historical orders.
- Renaming a label must not change the identity of stored values.

## Consequences and mitigations

### Costs

- Some edits are unavailable (no in-place type change, no hard delete of used
  fields), which can surprise merchants.
- The editor must explain why an action is disabled or archival.

### Mitigations

- Offer explicit "create replacement field" flows, with a value-copy step
  later if needed.
- Keep an audit of archived fields/options for support.

## Alternatives not selected

### Destructive edits with cascade cleanup

Fast but risks losing data that orders and reports still reference.

### Rebuild-and-migrate on every change

Guarantees consistency but imposes migrations on merchant edits at catalog
scale.

## Revisit this decision if

- Merchants need a guided value-migration tool for type changes.
