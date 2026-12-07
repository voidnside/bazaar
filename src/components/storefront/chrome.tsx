import Link from 'next/link';
import type { StorefrontStore } from '@/modules/storefront/service';
import type { Category } from '@/db/schema';

/** Store branding header (ADR 0010: name, logo, colors only). */
export function StoreHeader({
  storeRow,
  cartCount,
}: {
  storeRow: StorefrontStore;
  cartCount: number;
}) {
  const primary = storeRow.settings?.colorPrimary ?? '#111827';
  const accent = storeRow.settings?.colorAccent ?? '#2563eb';

  return (
    <header
      className="px-6 py-4 text-white"
      style={{ backgroundColor: primary }}
    >
      <div className="mx-auto flex max-w-5xl items-center justify-between">
        <Link href={`/stores/${storeRow.slug}`} className="flex items-center gap-3">
          {storeRow.settings?.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={storeRow.settings.logoUrl}
              alt=""
              className="h-8 w-8 rounded object-cover"
            />
          )}
          <span className="text-lg font-semibold">{storeRow.name}</span>
        </Link>
        <Link
          href={`/stores/${storeRow.slug}/cart`}
          className="rounded-md px-3 py-1.5 text-sm font-medium"
          style={{ backgroundColor: accent }}
        >
          Cart ({cartCount})
        </Link>
      </div>
    </header>
  );
}

export function CategoryNav({
  storeRow,
  categories,
  activeId,
}: {
  storeRow: StorefrontStore;
  categories: Category[];
  activeId?: string;
}) {
  if (categories.length === 0) return null;

  return (
    <nav className="mx-auto flex max-w-5xl flex-wrap gap-2 px-6 py-3">
      {categories.map((entry) => (
        <Link
          key={entry.id}
          href={`/stores/${storeRow.slug}/categories/${entry.slug}`}
          className={`rounded-full px-3 py-1 text-sm ${
            activeId === entry.id
              ? 'bg-blue-600 text-white'
              : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
          }`}
        >
          {entry.name}
        </Link>
      ))}
    </nav>
  );
}
