import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import {
  AttributeRowForm,
  CreateAttributeForm,
} from '@/components/catalog/type-forms';
import { requireUser } from '@/modules/identity/session';
import { resolveActiveAccount } from '@/modules/merchant-accounts/active-account';
import { resolveActiveStore } from '@/modules/stores/active-store';
import { NotFoundError } from '@/modules/catalog/errors';
import {
  listAttributes,
  requireProductType,
} from '@/modules/catalog/type-service';

export default async function TypeDetailPage({
  params,
}: {
  params: Promise<{ typeId: string }>;
}) {
  const { typeId } = await params;

  const session = await requireUser();
  const ctx = await resolveActiveAccount(session.user.id);
  if (!ctx) redirect('/dashboard?setup=account');

  const store = await resolveActiveStore(ctx);
  if (!store) redirect('/dashboard?setup=store');

  let type;
  try {
    type = await requireProductType(ctx, store.id, typeId);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }

  const attributes = await listAttributes(type.id);

  return (
    <section className="flex flex-col gap-8">
      <div>
        <p className="text-sm text-gray-500">
          <Link href="/dashboard/types" className="text-blue-600 hover:underline">
            Product types
          </Link>
        </p>
        <h1 className="text-xl font-semibold">{type.name}</h1>
        <p className="text-sm text-gray-600">
          Labels are presentation; each attribute keeps a stable key so product
          values survive renames.
        </p>
      </div>

      <div>
        <h2 className="mb-3 font-medium">Attributes</h2>
        {attributes.length === 0 ? (
          <p className="mb-4 rounded-md border border-dashed border-gray-300 p-6 text-sm text-gray-600">
            No attributes yet. Add the first one below.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {attributes.map((attribute) => (
              <AttributeRowForm key={attribute.id} attribute={attribute} />
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-gray-200 pt-6">
        <h2 className="mb-3 font-medium">Add attribute</h2>
        <CreateAttributeForm typeId={type.id} />
      </div>
    </section>
  );
}
