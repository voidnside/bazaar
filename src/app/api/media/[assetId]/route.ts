import { NextResponse } from 'next/server';
import { getAssetForRead } from '@/modules/media/service';
import { getStorage } from '@/modules/media/storage';
import { NotFoundError } from '@/modules/catalog/errors';

/**
 * Serves public product images. Digital assets are private and served only
 * through /api/files/[assetId] with an authorization check.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ assetId: string }> },
) {
  const { assetId } = await params;

  try {
    const asset = await getAssetForRead(assetId);
    if (asset.kind !== 'image') {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const object = await getStorage().read(asset.storageKey);
    return new NextResponse(object.stream as unknown as BodyInit, {
      headers: {
        'Content-Type': object.mimeType,
        'Content-Length': String(object.byteSize),
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Failed to read asset' }, { status: 500 });
  }
}
