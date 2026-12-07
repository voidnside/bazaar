import { createHmac, randomUUID } from 'node:crypto';
import {
  PaymentProviderError,
  type CheckoutParams,
  type PaymentProvider,
  type ProviderCheckout,
  type ProviderEvent,
} from './provider';

/**
 * Dev payment simulator: emulates Stripe-hosted Checkout plus signed
 * webhooks entirely in-process, so the full lifecycle (redirect → signed
 * webhook → paid transition) runs without credentials. The redirect itself
 * never mutates order state — only a verified webhook does.
 */

export const DEV_WEBHOOK_SECRET =
  process.env.DEV_WEBHOOK_SECRET ?? 'dev-webhook-secret';

export function signDevEvent(body: string): string {
  return createHmac('sha256', DEV_WEBHOOK_SECRET).update(body).digest('hex');
}

export type DevWebhookEvent = {
  id: string;
  type: 'payment.succeeded' | 'payment.failed';
  data: { object: { metadata: { order_id: string } } };
};

export function buildDevEvent(
  type: DevWebhookEvent['type'],
  orderId: string,
  eventId?: string,
): DevWebhookEvent {
  return {
    id: eventId ?? `evt_dev_${randomUUID()}`,
    type,
    data: { object: { metadata: { order_id: orderId } } },
  };
}

function baseUrl(): string {
  return (
    process.env.DEV_PAYMENT_BASE_URL ??
    process.env.BETTER_AUTH_URL ??
    'http://localhost:3001'
  );
}

export function devProvider(): PaymentProvider {
  return {
    name: 'dev',

    async createCheckoutSession(
      params: CheckoutParams,
    ): Promise<ProviderCheckout> {
      // The session ID embeds our payment row for easy correlation.
      const providerSessionId = `dev_cs_${params.paymentId}`;
      return {
        url: `${baseUrl()}/dev-pay/${providerSessionId}`,
        providerSessionId,
      };
    },

    async refund(params) {
      // Simulated refund; no external movement of money in dev mode.
      return { providerRefundId: `dev_rf_${params.providerSessionId}` };
    },

    verifyAndParseEvent(body: string, signature: string | null): ProviderEvent {
      if (!signature) {
        throw new PaymentProviderError('Missing signature');
      }
      const expected = signDevEvent(body);
      if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) {
        throw new PaymentProviderError('Invalid signature');
      }

      let parsed: DevWebhookEvent;
      try {
        parsed = JSON.parse(body) as DevWebhookEvent;
      } catch {
        throw new PaymentProviderError('Invalid payload');
      }
      if (!parsed.id || !parsed.type || !parsed.data?.object?.metadata?.order_id) {
        throw new PaymentProviderError('Malformed event');
      }

      const type =
        parsed.type === 'payment.succeeded' || parsed.type === 'payment.failed'
          ? parsed.type
          : 'payment.other';

      return {
        id: parsed.id,
        type,
        orderId: parsed.data.object.metadata.order_id,
        raw: parsed as unknown as Record<string, unknown>,
      };
    },
  };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
