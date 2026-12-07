# ADR 0016: Digital files are attached per variant

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Digital goods need a private file delivered after payment. The file could be
attached to the product (shared by all variants) or to each variant, allowing
different files for different variants (for example different formats or
editions).

## Decision

Each variant carries its own private digital file. Variants of one product may
share the same file or differ. A simple non-variable product has one default
variant, so its single file lives there. Files are stored in private
object storage and are never exposed through permanent public URLs.

## Rationale

- Per-variant files cover format-tiered and edition-tiered digital goods
  without a second entitlement concept.
- The default-variant rule means simple products still have exactly one place
  to attach a file.
- Entitlement is naturally "paid order line → that variant's file".

## Consequences and mitigations

### Costs

- Slightly more schema and merchant UI than a single product-level asset.
- A product whose variants should share a file requires either re-uploading or
  a shared-asset reference.

### Mitigations

- Keep the asset row separate from the variant and allow multiple variants to
  reference one asset, so deduplication can be added without schema change.
- Validate at publish time that digital variants have a file.

## Alternatives not selected

### One file per product

Simpler, but blocks format/edition tiers and would need a schema move later.

### Per-variant files plus DRM

DRM and license keys are explicit non-goals for v1.

## Revisit this decision if

- Merchants need one upload shared across many variants, or subscription-based
  digital delivery.
