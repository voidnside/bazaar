'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { db } from '@/db/client';
import { connectedPaymentAccount } from '@/db/schema';

export type PaymentsFormState = {
  message?: string;
  success?: boolean;
} | null;

/**
 * Connect the merchant account's single payment account (ADR 0004).
 * Dev provider: simulated Express account, active immediately.
 * Stripe: requires the account-link onboarding flow (needs API credentials).
 */
export async function connectPaymentAction(): Promise<PaymentsFormState> {
  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard?setup=account');

  const existing = await db
    .select()
    .from(connectedPaymentAccount)
    .where(eq(connectedPaymentAccount.accountId, ctx.accountId))
    .limit(1);
  if (existing.length > 0) {
    return { message: 'A payment account is already connected' };
  }

  if (process.env.STRIPE_SECRET_KEY) {
    return {
      message:
        'Stripe onboarding uses the account-link flow; set PAYMENT_PROVIDER=dev for local development.',
    };
  }

  await db.insert(connectedPaymentAccount).values({
    id: randomUUID(),
    accountId: ctx.accountId,
    provider: 'dev',
    providerAccountId: `acct_dev_${randomUUID().slice(0, 8)}`,
    status: 'active',
  });

  revalidatePath('/dashboard/payments');
  return { success: true, message: 'Payment account connected (dev mode)' };
}

export async function getPaymentConnection(accountId: string) {
  const [row] = await db
    .select()
    .from(connectedPaymentAccount)
    .where(eq(connectedPaymentAccount.accountId, accountId))
    .limit(1);
  return row ?? null;
}
