import { and, eq, isNull } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '@/db/client';
import { entitlement, order, orderLine } from '@/db/schema';
import { getSession } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { canAccessAsset, getAssetForRead } from '@/modules/media/service';
import { getStorage } from '@/modules/media/storage';
import { NotFoundError } from '@/modules/catalog/errors';

/**
 * Serves private digital files (Phase 5):
 * - buyers with `?order=<orderToken>` need a PAID order holding an
 *   unrevoked entitlement for this asset;
 * - merchants may preview their own store's assets with a session;
 * - everyone else gets 401/403. Paid-customer access is entitlement-based,
 *   never a permanent object URL.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ assetId: string }> },
) {
  const { assetId } = await params;

  try {
    const asset = await getAssetForRead(assetId);
    if (asset.kind !== 'digital_file') {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const orderToken = new URL(request.url).searchParams.get('order');

    if (orderToken) {
      // Buyer path: token must belong to a paid order with a live entitlement.
      const [granted] = await db
        .select({ id: order.id })
        .from(order)
        .innerJoin(orderLine, eq(orderLine.orderId, order.id))
        .innerJoin(entitlement, eq(entitlement.orderLineId, orderLine.id))
        .where(
          and(
            eq(order.token, orderToken),
            eq(order.state, 'paid'),
            eq(entitlement.assetId, assetId),
            isNull(entitlement.revokedAt),
          ),
        )
        .limit(1);

      if (!granted) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    } else {
      // Merchant preview path: owning account only.
      const session = await getSession();
      if (!session) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const ctx = await resolveActiveAccount(session.user.id);
      const allowed = ctx ? await canAccessAsset(ctx, asset) : false;
      if (!allowed) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
    }

    const object = await getStorage().read(asset.storageKey);
    return new NextResponse(object.stream as unknown as BodyInit, {
      headers: {
        'Content-Type': asset.mimeType,
        'Content-Length': String(object.byteSize),
        'Content-Disposition': `attachment; filename="${asset.originalName.replace(/"/g, '')}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Failed to read asset' }, { status: 500 });
  }
}
