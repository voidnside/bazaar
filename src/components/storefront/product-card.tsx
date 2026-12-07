import Link from 'next/link';
import Image from 'next/image';
import { formatPrice } from '@/modules/storefront/render';
import type { StorefrontProductCard } from '@/modules/storefront/service';

export function ProductCard({
  storeSlug,
  card,
}: {
  storeSlug: string;
  card: StorefrontProductCard;
}) {
  return (
    <li className="overflow-hidden rounded-md border border-gray-200 bg-white">
      <Link href={`/stores/${storeSlug}/products/${card.product.slug}`}>
        {card.imageAssetId ? (
          <div className="relative h-40 w-full">
            <Image
              src={`/api/media/${card.imageAssetId}`}
              alt={card.product.name}
              fill
              sizes="(max-width: 640px) 50vw, 33vw"
              className="object-cover"
            />
          </div>
        ) : (
          <div className="flex h-40 w-full items-center justify-center bg-gray-100 text-sm text-gray-600">
            No image
          </div>
        )}
        <div className="p-3">
          <p className="font-medium">{card.product.name}</p>
          <p className="text-sm text-gray-600">
            {card.minPriceAmount !== null
              ? `From ${formatPrice(card.minPriceAmount, card.currency)}`
              : '—'}
          </p>
        </div>
      </Link>
    </li>
  );
}
