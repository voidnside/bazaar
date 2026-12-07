import Link from 'next/link';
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
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/media/${card.imageAssetId}`}
            alt={card.product.name}
            className="h-40 w-full object-cover"
          />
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
