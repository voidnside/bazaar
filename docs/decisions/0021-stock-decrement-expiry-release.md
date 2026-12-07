# ADR 0021: Stock decrements at order creation with expiry release

- **Status:** Accepted
- **Decision date:** 2026-12-07

## Context

Physical stock can be decremented when the pending order is created, reserved
without decrementing until payment, or decremented only when payment is
confirmed. The last option allows two shoppers to both pay for the last unit;
the middle option needs separate reservation bookkeeping with the same
contention problems.

## Decision

- Physical stock is **decremented when the pending order is created**, inside
  the checkout transaction, using a guarded update (`WHERE stock >= quantity`)
  so concurrent attempts cannot oversell.
- If payment fails, the buyer abandons checkout, or the order expires, the
  quantity is **released back to stock** in a transactional operation.
- Pending orders carry an expiry window (proposed 15–30 minutes, final value
  configurable); expiry releases stock and cancels the order.
- Payment confirmation therefore never competes for stock — the units were
  already taken.

## Rationale

- Guarantees the core invariant: concurrent attempts cannot oversell the last
  unit (MVP Phase 5 acceptance).
- No separate reservation entity to reconcile; one decrement, one release.
- Release-on-expiry bounds how long abandoned checkouts hold inventory.

## Consequences and mitigations

### Costs

- Abandoned carts briefly hold stock; a hot item can be "out of stock" while
  expired orders are pending release.
- Expiry jobs must run reliably or stock leaks.

### Mitigations

- Keep the expiry window short; sweep expired orders on a schedule and on
  order-list reads.
- Release stock idempotently: releasing an already-released order is a no-op.

## Alternatives not selected

### Reserve, commit on payment

Cleaner money-wise, but reservations add a second contention path with no
oversell benefit over guarded decrement.

### Decrement on payment only

Simplest, but two concurrent payments can both succeed for the last unit —
violates Phase 5 acceptance.

## Revisit this decision if

- Long-dwelling pending orders distort stock for high-demand products.
