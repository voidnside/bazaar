# Checkout flow

**Status:** proposed lifecycle for cart, order, payment, and fulfillment
states. Phase 4 and Phase 5 acceptance criteria in [MVP.md](MVP.md) test these
transitions.

## Overview

```mermaid
stateDiagram-v2
    [*] --> Cart: add active variant
    Cart --> Cart: revalidate on open
    Cart --> Order: checkout (snapshot + reserve stock)
    Order --> Order: pending payment
    Order --> Paid: verified payment webhook
    Order --> Cancelled: expiry / payment failure
    Paid --> Refunded: merchant full refund
    Paid --> Paid: refund initiated
    state Paid {
        [*] --> DigitalEntitled: webhook grants entitlements
        [*] --> PhysicalUnfulfilled: awaiting merchant
        PhysicalUnfulfilled --> PhysicalFulfilled: merchant marks fulfilled
    }
```

## 1. Cart

- A cart belongs to one store and holds variant IDs plus quantities.
- Only active, purchasable variants can be added (disabled combinations from
  ADR 0015 are rejected server-side).
- Opening or submitting a cart **revalidates** every line against current
  variant state: price, stock, publication state, and active flag. Changed or
  unavailable lines are reported to the buyer rather than silently adjusted.
- Client-supplied prices are never trusted; the server reads prices from the
  variant.

## 2. Checkout transition (cart → order)

One transaction:

1. Revalidate all lines against current catalog state.
2. Snapshot each line: product name, variant name, SKU, unit price, quantity,
   fulfillment mode, currency.
3. For physical lines: validate shipping address, apply the store's flat
   shipping rate, and **decrement stock** with a guarded update
   (`WHERE stock >= quantity`) so concurrent attempts cannot oversell. The
   pending order carries an expiry window (proposed 15–30 minutes).
4. Create the order in `pending` state with buyer email; write the shipping
   address only if the order has physical lines.
5. Create the Stripe Checkout Session / PaymentIntent for the full exact
   amount in the store's currency, tagged with `order_id` and `store_id`
   metadata.

Failure at any step rolls back; no order exists without its stock guard and
snapshot.

## 3. Payment confirmation

- The buyer is redirected to Stripe-hosted checkout. **The redirect itself
  never marks an order paid.**
- Confirmation comes only from signature-verified webhooks
  (`checkout.session.completed`, `payment_intent.succeeded`, etc.).
- On the verified event, in one transaction:
  - transition `pending` → `paid` (idempotent on provider event ID),
  - grant digital entitlements for digital lines,
  - record the `webhook_event` row with the unique provider event ID.
- Replayed or out-of-order events are no-ops: the paid transition and
  entitlements exist once.
- Failed, expired, or abandoned sessions release the decremented stock and
  move the order `pending` → `cancelled`. Release is idempotent: releasing an
  already-released order is a no-op. A scheduled sweep cancels expired pending
  orders (ADR 0021).

## 4. Fulfillment

### Digital lines

- `pending` → `entitled` at payment confirmation.
- Download requests check the entitlement for that order line server-side and
  issue short-lived signed URLs to the private asset; no permanent public URL
  is ever exposed.
- A mixed order can have entitled digital lines while physical lines are still
  unfulfilled.

### Physical lines

- Merchant reviews order details in the dashboard and marks lines `fulfilled`,
  optionally entering a tracking number; the buyer receives a status email.
- Stock was already decremented at checkout; a cancellation or refund releases
  it back through a guarded, transactional operation.

## 5. Refunds (v1: full refunds only)

- The merchant initiates a full refund from the order detail page (ADR 0014).
- The refund is created against the connected account; the order moves to
  `refunded`.
- Refunding a physical line auto-restocks its quantity in the same transaction
  as the refund record (ADR 0014).
- Digital entitlements are revoked on refund; physical restock behavior is a
  documented merchant action.
- Partial refunds are deferred.

## Invariants

1. Client input never determines price, payment state, or stock balance.
2. A redirect can never mark an order paid.
3. Every provider webhook is signature-verified and idempotently processed.
4. Stock never goes negative under concurrent checkout.
5. Order lines remain intelligible after catalog or attribute changes.
6. Digital files require a valid paid entitlement, checked server-side.
7. Refund and fulfillment transitions are recorded, not overwritten silently.
