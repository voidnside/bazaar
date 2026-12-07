import { formatPrice } from '@/modules/storefront/render';
import { sendEmailSafe } from './provider';
import type { Order, OrderLine } from '@/db/schema';

/** Transactional order emails (D-012). All sends are failure-swallowed. */

type StoreRef = { name: string; slug: string };

function orderReference(order: Order): string {
  return order.token.slice(0, 8).toUpperCase();
}

function statusUrl(order: Order, store: StoreRef): string {
  return `/stores/${store.slug}/orders/${order.token}`;
}

export async function sendOrderPaidEmail(
  order: Order,
  lines: OrderLine[],
  store: StoreRef,
): Promise<void> {
  if (!order.buyerEmail) return;

  const items = lines
    .map(
      (line) =>
        `- ${line.productName} (${line.variantLabel}) x${line.quantity} — ${formatPrice(line.unitPriceAmount * line.quantity, order.currency)}`,
    )
    .join('\n');

  await sendEmailSafe({
    to: order.buyerEmail,
    subject: `Order confirmed — ${store.name} #${orderReference(order)}`,
    text: [
      `Thanks for your order at ${store.name}.`,
      '',
      items,
      '',
      `Total: ${formatPrice(order.totalAmount, order.currency)}`,
      '',
      'Digital items unlock immediately; physical items ship after payment.',
      `View order: ${statusUrl(order, store)}`,
    ].join('\n'),
  });
}

export async function sendOrderFulfilledEmail(
  order: Order,
  lines: OrderLine[],
  store: StoreRef,
  trackingNumbers: string[],
): Promise<void> {
  if (!order.buyerEmail) return;

  const tracking =
    trackingNumbers.length > 0
      ? `Tracking: ${trackingNumbers.join(', ')}`
      : 'No tracking number was provided.';

  await sendEmailSafe({
    to: order.buyerEmail,
    subject: `Your order has shipped — ${store.name} #${orderReference(order)}`,
    text: [
      `Good news: your order from ${store.name} is on its way.`,
      '',
      ...lines.map((line) => `- ${line.productName} x${line.quantity}`),
      '',
      tracking,
      `View order: ${statusUrl(order, store)}`,
    ].join('\n'),
  });
}

export async function sendOrderRefundedEmail(
  order: Order,
  store: StoreRef,
): Promise<void> {
  if (!order.buyerEmail) return;

  await sendEmailSafe({
    to: order.buyerEmail,
    subject: `Order refunded — ${store.name} #${orderReference(order)}`,
    text: [
      `Your order ${orderReference(order)} at ${store.name} has been refunded.`,
      `Refund amount: ${formatPrice(order.totalAmount, order.currency)}`,
      'Digital access tied to this order has been removed.',
      `View order: ${statusUrl(order, store)}`,
    ].join('\n'),
  });
}
