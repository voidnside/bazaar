import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  AxesEditor,
  ProductEditorForm,
  PublicationButtons,
} from '@/components/catalog/product-forms';
import {
  AddVariantForm,
  ImageSection,
  VariantRowForm,
} from '@/components/catalog/variant-forms';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { resolveActiveStore } from '@/modules/stores/active-store';
import { NotFoundError } from '@/modules/catalog/errors';
import { getProductDetail } from '@/modules/catalog/product-service';
import { hasMissingRequiredValues } from '@/modules/catalog/validation';
import { listCategories } from '@/modules/categories/service';

const STATE_BADGES: Record<string, string> = {
  draft: 'bg-gray-100 text-gray-600',
  published: 'bg-green-100 text-green-700',
  archived: 'bg-amber-100 text-amber-700',
};

export default async function ProductEditorPage({
  params,
}: {
  params: Promise<{ productId: string }>;
}) {
  const { productId } = await params;

  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard?setup=account');

  const store = await resolveActiveStore(ctx);
  if (!store) redirect('/dashboard?setup=store');

  let detail;
  try {
    detail = await getProductDetail(ctx, store.id, productId);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }

  const { product, type, defs, axes, variants, images, files } = detail;
  const categories = await listCategories(ctx, store.id);
  const incomplete = hasMissingRequiredValues(defs, product.values);
  const fileByVariant = new Map(files.map((f) => [f.variantId, f.asset]));

  return (
    <section className="flex flex-col gap-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-gray-500">
            <Link
              href="/dashboard/products"
              className="text-blue-600 hover:underline"
            >
              Products
            </Link>
          </p>
          <h1 className="flex items-center gap-3 text-xl font-semibold">
            {product.name}
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs ${STATE_BADGES[product.publicationState] ?? ''}`}
            >
              {product.publicationState}
            </span>
          </h1>
          <p className="text-sm text-gray-600">Type: {type.name}</p>
        </div>
        <PublicationButtons
          productId={product.id}
          state={product.publicationState}
          incomplete={incomplete}
        />
      </div>

      <div>
        <h2 className="mb-3 font-medium">Details & attributes</h2>
        <ProductEditorForm
          product={product}
          defs={defs}
          categories={categories}
        />
      </div>

      <div className="border-t border-gray-200 pt-6">
        <h2 className="mb-1 font-medium">Images</h2>
        <p className="mb-3 text-sm text-gray-500">
          Public product images, served from the storage adapter.
        </p>
        <ImageSection productId={product.id} images={images} />
      </div>

      <div className="border-t border-gray-200 pt-6">
        <h2 className="mb-1 font-medium">Variant axes</h2>
        <p className="mb-3 text-sm text-gray-500">
          Combinations are generated from the axes; disable combinations you
          don&apos;t sell instead of deleting them.
        </p>
        <AxesEditor productId={product.id} axes={axes} />
      </div>

      <div className="border-t border-gray-200 pt-6">
        <h2 className="mb-3 font-medium">
          Variants ({variants.filter((v) => v.active).length} sellable)
        </h2>
        <ul className="mb-6 flex flex-col gap-3">
          {variants.map((variant) => (
            <VariantRowForm
              key={variant.id}
              variant={variant}
              currency={store.currency}
              productId={product.id}
              file={fileByVariant.get(variant.id) ?? null}
            />
          ))}
        </ul>

        <h3 className="mb-2 text-sm font-medium">Add manual variant</h3>
        <AddVariantForm
          productId={product.id}
          axes={axes}
          currency={store.currency}
        />
      </div>
    </section>
  );
}
