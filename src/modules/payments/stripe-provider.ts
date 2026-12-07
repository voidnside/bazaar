import Stripe from 'stripe';
import {
  PaymentProviderError,
  stripeConfigured,
  type CheckoutParams,
  type PaymentProvider,
  type ProviderCheckout,
  type ProviderEvent,
} from './provider';

/**
 * Stripe adapter: Express connected accounts with direct charges (ADR 0014).
 * Checkout Sessions are created ON the connected account (Stripe-Account
 * header), so the connected account is merchant of record and bears fees,
 * refunds, and chargebacks. No application fee is set (zero fee through
 * launch).
 */

const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? '';

// Countries accepted for shipping-address collection at checkout.
const SHIPPING_COUNTRIES = [
  'US', 'CA', 'GB', 'AU', 'NZ', 'IE', 'DE', 'FR', 'ES', 'IT', 'NL', 'BE',
  'AT', 'CH', 'SE', 'NO', 'DK', 'FI', 'PL', 'CZ', 'PT', 'GR', 'JP', 'SG',
  'HK', 'KR', 'IN', 'AE',
];

let client: Stripe | null = null;

function stripe(): Stripe {
  if (!stripeConfigured()) {
    throw new PaymentProviderError('Stripe is not configured');
  }
  if (!client) {
    client = new Stripe(process.env.STRIPE_SECRET_KEY!);
  }
  return client;
}

export function stripeProvider(): PaymentProvider {
  return {
    name: 'stripe',

    async createCheckoutSession(
      params: CheckoutParams,
    ): Promise<ProviderCheckout> {
      const metadata = {
        order_id: params.orderId,
        order_token: params.orderToken,
        store_id: params.storeId,
        payment_id: params.paymentId,
      };

      const session = await stripe().checkout.sessions.create(
        {
          mode: 'payment',
          line_items: params.lineItems.map((item) => ({
            price_data: {
              currency: params.currency.toLowerCase(),
              product_data: { name: item.name },
              unit_amount: item.amount,
            },
            quantity: item.quantity,
          })),
          ...(params.shipping?.required
            ? {
                shipping_address_collection: {
                  allowed_countries: SHIPPING_COUNTRIES,
                },
                ...(params.shipping.amount > 0
                  ? {
                      shipping_options: [
                        {
                          shipping_rate_data: {
                            display_name: 'Shipping',
                            type: 'fixed_amount' as const,
                            fixed_amount: {
                              amount: params.shipping.amount,
                              currency: params.currency.toLowerCase(),
                            },
                          },
                        },
                      ],
                    }
                  : {}),
              }
            : {}),
          ...(params.buyerEmail ? { customer_email: params.buyerEmail } : {}),
          success_url: params.successUrl,
          cancel_url: params.cancelUrl,
          metadata,
          payment_intent_data: { metadata },
        },
        // Direct charge: the connected account is merchant of record.
        { stripeAccount: params.connectedAccountId },
      );

      if (!session.url) {
        throw new PaymentProviderError('Stripe returned no checkout URL');
      }

      return { url: session.url, providerSessionId: session.id };
    },

    async refund(params) {
      const session = await stripe().checkout.sessions.retrieve(
        params.providerSessionId,
        {},
        { stripeAccount: params.connectedAccountId },
      );
      const paymentIntent =
        typeof session.payment_intent === 'string'
          ? session.payment_intent
          : session.payment_intent?.id;
      if (!paymentIntent) {
        throw new PaymentProviderError('Checkout session has no payment intent');
      }

      const refund = await stripe().refunds.create(
        {
          payment_intent: paymentIntent,
          amount: params.amount,
          ...(params.reason ? { reason: params.reason } : {}),
        },
        { stripeAccount: params.connectedAccountId },
      );

      return { providerRefundId: refund.id };
    },

    verifyAndParseEvent(body: string, signature: string | null): ProviderEvent {
      if (!WEBHOOK_SECRET) {
        throw new PaymentProviderError('Stripe webhook secret not configured');
      }
      let event: Stripe.Event;
      try {
        event = stripe().webhooks.constructEvent(
          body,
          signature ?? '',
          WEBHOOK_SECRET,
        );
      } catch {
        throw new PaymentProviderError('Invalid Stripe signature');
      }

      let type: ProviderEvent['type'] = 'payment.other';
      let orderId: string | null = null;

      if (event.type === 'checkout.session.completed') {
        const session = event.data.object as Stripe.Checkout.Session;
        orderId = session.metadata?.order_id ?? null;
        type = session.payment_status === 'paid' ? 'payment.succeeded' : 'payment.other';
      } else if (event.type === 'checkout.session.expired') {
        const session = event.data.object as Stripe.Checkout.Session;
        orderId = session.metadata?.order_id ?? null;
        type = 'payment.failed';
      } else if (event.type === 'payment_intent.payment_failed') {
        const intent = event.data.object as Stripe.PaymentIntent;
        orderId = intent.metadata?.order_id ?? null;
        type = 'payment.failed';
      } else if (event.type === 'payment_intent.succeeded') {
        const intent = event.data.object as Stripe.PaymentIntent;
        orderId = intent.metadata?.order_id ?? null;
        type = 'payment.succeeded';
      }

      return { id: event.id, type, orderId, raw: event as unknown as Record<string, unknown> };
    },
  };
}
