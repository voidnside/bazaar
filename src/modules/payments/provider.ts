import { devProvider } from './dev-provider';
import { stripeProvider } from './stripe-provider';

/**
 * Payment provider port (ADR 0014). Domain code depends only on this
 * interface; the dev simulator and the Stripe adapter implement it.
 */

export type CheckoutLineItem = {
  name: string;
  amount: number;
  quantity: number;
};

export type CheckoutParams = {
  /** Our payment row ID. */
  paymentId: string;
  orderId: string;
  orderToken: string;
  storeId: string;
  accountId: string;
  currency: string;
  totalAmount: number;
  lineItems: CheckoutLineItem[];
  shipping: { required: boolean; amount: number } | null;
  buyerEmail: string | null;
  successUrl: string;
  cancelUrl: string;
  /** Provider-side connected account (direct charge target). */
  connectedAccountId: string;
};

export type ProviderCheckout = {
  url: string;
  providerSessionId: string;
};

/** Normalized provider events; adapters map their native types onto these. */
export type ProviderEvent = {
  /** Provider event ID — unique, the idempotency key. */
  id: string;
  type: 'payment.succeeded' | 'payment.failed' | 'payment.other';
  orderId: string | null;
  raw: Record<string, unknown>;
};

export interface PaymentProvider {
  readonly name: 'stripe' | 'dev';
  createCheckoutSession(params: CheckoutParams): Promise<ProviderCheckout>;
  /** Full refund against the original checkout (ADR 0014). */
  refund(params: RefundParams): Promise<{ providerRefundId: string }>;
  /** Throws when the signature is invalid. */
  verifyAndParseEvent(body: string, signature: string | null): ProviderEvent;
}

export type RefundParams = {
  providerSessionId: string;
  connectedAccountId: string;
  amount: number;
  currency: string;
  reason?: string;
};

export class PaymentProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentProviderError';
  }
}

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

/** Stripe when credentials exist, otherwise the dev simulator. */
export function getPaymentProvider(): PaymentProvider {
  const explicit = process.env.PAYMENT_PROVIDER;
  if (explicit === 'stripe') return stripeProvider();
  if (explicit === 'dev') return devProvider();
  return stripeConfigured() ? stripeProvider() : devProvider();
}
