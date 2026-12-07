import { randomUUID } from 'node:crypto';
import { db } from '@/db/client';
import { sentEmail } from '@/db/schema';

/**
 * Email port (ADR 0018 pattern). The dev transport records messages in the
 * `sent_email` table (a local inbox); setting RESEND_API_KEY switches to the
 * Resend HTTP API without touching callers.
 */

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
};

export interface EmailProvider {
  readonly name: 'dev' | 'resend';
  send(message: EmailMessage): Promise<void>;
}

export class EmailProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmailProviderError';
  }
}

function devProvider(): EmailProvider {
  return {
    name: 'dev',
    async send(message) {
      await db.insert(sentEmail).values({
        id: randomUUID(),
        provider: 'dev',
        recipient: message.to,
        subject: message.subject,
        body: message.text,
      });
      console.log(`[dev-email] to=${message.to} subject=${message.subject}`);
    },
  };
}

function resendProvider(): EmailProvider {
  return {
    name: 'resend',
    async send(message) {
      const apiKey = process.env.RESEND_API_KEY;
      if (!apiKey) throw new EmailProviderError('RESEND_API_KEY not set');

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM ?? 'orders@example.com',
          to: [message.to],
          subject: message.subject,
          text: message.text,
        }),
      });

      if (!response.ok) {
        throw new EmailProviderError(`Resend error: ${response.status}`);
      }

      // Record for local observability even when sending remotely.
      await db.insert(sentEmail).values({
        id: randomUUID(),
        provider: 'resend',
        recipient: message.to,
        subject: message.subject,
        body: message.text,
      });
    },
  };
}

export function getEmailProvider(): EmailProvider {
  return process.env.RESEND_API_KEY ? resendProvider() : devProvider();
}

/** Send but never let notification failures break the triggering flow. */
export async function sendEmailSafe(message: EmailMessage): Promise<void> {
  try {
    await getEmailProvider().send(message);
  } catch (error) {
    console.error('Email delivery failed', error);
  }
}
