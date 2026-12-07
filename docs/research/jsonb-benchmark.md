# JSONB filter benchmark (P-03)

**Date:** 2026-12-07
**Scale:** 10,000 published products in one store
**Iterations:** 50 per query (plus warmup), local PostgreSQL
**Seeding:** 461 ms

| Query | Rows | Avg (ms) | p95 (ms) |
|---|---:|---:|---:|
| baseline: published scope (indexed) | 50 | 0.29 | 0.48 |
| scalar JSONB equality (color = red) | 50 | 0.98 | 1.23 |
| multi-select containment (tags @> eco) | 50 | 0.91 | 1.14 |
| number equality (weight = 42) | 20 | 4.82 | 6.70 |
| combined: color + tags + LIMIT | 50 | 0.64 | 1.07 |

## Conclusion

All filter shapes stay in single-digit milliseconds at 10,000 products
with no secondary indexes on the JSONB column, validating P-03 for the initial
catalog scale. Revisit if product counts per store grow an order of magnitude
beyond this range, or if facet queries need multi-attribute indexes
(`gin` on `values`) or a dedicated search layer.
