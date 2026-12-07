'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireUser } from '@/modules/identity/session';
import type { MembershipContext } from '@/modules/merchant-accounts/service';
import {
  resolveActiveAccount,
} from '@/modules/merchant-accounts/active-account';
import { resolveActiveStore } from '@/modules/stores/active-store';
import { toMinorUnits } from './money';
import {
  AttributeTypeChangeError,
  ConflictError,
  NotFoundError,
  ValidationError,
  VariantCapExceededError,
} from './errors';
import type { AttributeInputDef } from './validation';
import {
  addSelectOption,
  createAttribute,
  createProductType,
  setAttributeArchived,
  setOptionArchived,
  updateAttribute,
} from './type-service';
import {
  createProduct,
  getProduct,
  setPublicationState,
  updateProduct,
} from './product-service';
import { addVariant, setVariantAxes, updateVariant } from './variant-service';
import {
  removeProductImage,
  uploadProductImage,
  uploadVariantFile,
} from '@/modules/media/service';

export type CatalogFormState = {
  errors?: Record<string, string[]>;
  message?: string;
  success?: boolean;
} | null;

type CatalogContext = {
  ctx: MembershipContext;
  storeId: string;
  currency: string;
};

/** Session + active account + active store, all re-verified server-side. */
async function requireCatalogContext(): Promise<CatalogContext> {
  const session = await requireUser();
  const active = await resolveActiveAccount(session.user.id);
  if (!active) {
    redirect('/dashboard?setup=account');
    throw new Error('unreachable');
  }

  const store = await resolveActiveStore(active);
  if (!store) {
    redirect('/dashboard?setup=store');
    throw new Error('unreachable');
  }

  return { ctx: active, storeId: store.id, currency: store.currency };
}

function stateFromError(error: unknown): CatalogFormState {
  if (error instanceof ValidationError) {
    return { errors: error.fieldErrors };
  }
  if (error instanceof AttributeTypeChangeError) {
    return { message: error.message };
  }
  if (error instanceof VariantCapExceededError) {
    return { message: error.message };
  }
  if (error instanceof ConflictError) {
    return { message: error.message };
  }
  if (error instanceof NotFoundError) {
    return { message: error.message };
  }
  throw error;
}

/** Zod issues grouped by field, shaped for CatalogFormState.errors. */
function fieldErrorsFrom(error: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

function valuesFromFormData(
  defs: AttributeInputDef[],
  formData: FormData,
): Record<string, unknown> {
  const incoming: Record<string, unknown> = {};
  for (const def of defs) {
    const name = `attr_${def.id}`;
    if (def.dataType === 'multi_select') {
      incoming[def.id] = formData.getAll(name).map(String);
    } else if (def.dataType === 'boolean') {
      // Hidden input "false" + checkbox "true"; last value wins.
      const all = formData.getAll(name).map(String);
      incoming[def.id] = all.length > 0 ? all[all.length - 1] : null;
    } else {
      const raw = formData.get(name);
      incoming[def.id] = raw === null ? null : String(raw);
    }
  }
  return incoming;
}

// --- Product types -----------------------------------------------------------

export async function createTypeAction(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  const { ctx, storeId } = await requireCatalogContext();

  const name = z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(80)
    .safeParse(formData.get('name'));
  if (!name.success) {
    return { errors: fieldErrorsFrom(name.error) };
  }

  try {
    const created = await createProductType(ctx, storeId, name.data);
    redirect(`/dashboard/types/${created.id}`);
  } catch (error) {
    return stateFromError(error);
  }
}

// --- Attributes ---------------------------------------------------------------

export async function createAttributeAction(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  const { ctx, storeId } = await requireCatalogContext();

  const parsed = z
    .object({
      typeId: z.string().min(1),
      label: z
        .string()
        .trim()
        .min(1, 'Label is required')
        .max(80, 'Label must be at most 80 characters'),
      dataType: z.enum([
        'text',
        'number',
        'boolean',
        'select',
        'multi_select',
        'date',
      ]),
      unit: z.string().trim().max(20).optional(),
      options: z.string().optional(),
    })
    .safeParse({
      typeId: formData.get('typeId'),
      label: formData.get('label'),
      dataType: formData.get('dataType'),
      unit: formData.get('unit') ?? undefined,
      options: formData.get('options') ?? undefined,
    });

  if (!parsed.success) {
    return { errors: fieldErrorsFrom(parsed.error) };
  }

  const options = (parsed.data.options ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  try {
    await createAttribute(ctx, storeId, parsed.data.typeId, {
      label: parsed.data.label,
      dataType: parsed.data.dataType,
      unit: parsed.data.unit || null,
      required: formData.get('required') === 'on' || formData.get('required') === 'true',
      visible: formData.get('visible') === 'on' || formData.get('visible') === 'true',
      filterable:
        formData.get('filterable') === 'on' || formData.get('filterable') === 'true',
      options,
    });
  } catch (error) {
    return stateFromError(error);
  }

  revalidatePath(`/dashboard/types/${parsed.data.typeId}`);
  return { success: true };
}

export async function updateAttributeAction(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  const { ctx, storeId } = await requireCatalogContext();

  const attributeId = z.string().min(1).safeParse(formData.get('attributeId'));
  if (!attributeId.success) return { message: 'Missing attribute' };

  const label = z
    .string()
    .trim()
    .min(1)
    .max(80)
    .safeParse(formData.get('label'));
  if (!label.success) return { errors: { label: ['Label is required'] } };

  try {
    await updateAttribute(ctx, storeId, attributeId.data, {
      label: label.data,
      required: formData.get('required') === 'on',
      visible: formData.get('visible') === 'on',
      filterable: formData.get('filterable') === 'on',
    });
  } catch (error) {
    return stateFromError(error);
  }

  revalidatePath('/dashboard/types');
  return { success: true };
}

export async function archiveAttributeAction(formData: FormData): Promise<void> {
  const { ctx, storeId } = await requireCatalogContext();

  const attributeId = z.string().min(1).safeParse(formData.get('attributeId'));
  const archived = formData.get('archived') === 'true';
  if (!attributeId.success) return;

  try {
    await setAttributeArchived(ctx, storeId, attributeId.data, archived);
  } catch (error) {
    stateFromError(error);
  }
  revalidatePath('/dashboard/types');
}

export async function addOptionAction(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  const { ctx, storeId } = await requireCatalogContext();

  const attributeId = z.string().min(1).safeParse(formData.get('attributeId'));
  const label = z.string().trim().min(1).max(60).safeParse(formData.get('label'));
  if (!attributeId.success || !label.success) {
    return { errors: { label: ['Option label is required'] } };
  }

  try {
    await addSelectOption(ctx, storeId, attributeId.data, label.data);
  } catch (error) {
    return stateFromError(error);
  }

  revalidatePath('/dashboard/types');
  return { success: true };
}

export async function archiveOptionAction(formData: FormData): Promise<void> {
  const { ctx, storeId } = await requireCatalogContext();

  const optionId = z.string().min(1).safeParse(formData.get('optionId'));
  const archived = formData.get('archived') === 'true';
  if (!optionId.success) return;

  try {
    await setOptionArchived(ctx, storeId, optionId.data, archived);
  } catch (error) {
    stateFromError(error);
  }
  revalidatePath('/dashboard/types');
}

// --- Products ------------------------------------------------------------------

const productIdentitySchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Slug must be at least 3 characters')
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug may contain lowercase letters, numbers, and hyphens'),
  description: z.string().trim().max(5000).optional(),
});

export async function createProductAction(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  const { ctx, storeId } = await requireCatalogContext();

  const productTypeId = z.string().min(1).safeParse(formData.get('productTypeId'));
  if (!productTypeId.success) {
    return { message: 'Choose a product type' };
  }

  const categoryIdRaw = String(formData.get('categoryId') ?? '').trim();

  const identity = productIdentitySchema.safeParse({
    name: formData.get('name'),
    slug: formData.get('slug'),
    description: formData.get('description') || undefined,
  });
  if (!identity.success) {
    return { errors: fieldErrorsFrom(identity.error) };
  }

  const { listAttributes } = await import('./type-service');
  const defs = await listAttributes(productTypeId.data);

  try {
    const created = await createProduct(ctx, storeId, {
      productTypeId: productTypeId.data,
      categoryId: categoryIdRaw || null,
      ...identity.data,
      values: valuesFromFormData(defs, formData),
      publicationState: 'draft',
    });
    redirect(`/dashboard/products/${created.id}`);
  } catch (error) {
    return stateFromError(error);
  }
}

export async function updateProductAction(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  const { ctx, storeId } = await requireCatalogContext();

  const productId = z.string().min(1).safeParse(formData.get('productId'));
  if (!productId.success) return { message: 'Missing product' };

  const identity = productIdentitySchema.safeParse({
    name: formData.get('name'),
    slug: formData.get('slug'),
    description: formData.get('description') || undefined,
  });
  if (!identity.success) {
    return { errors: fieldErrorsFrom(identity.error) };
  }

  try {
    const existing = await getProduct(ctx, storeId, productId.data);
    const { listAttributes } = await import('./type-service');
    const defs = await listAttributes(existing.productTypeId);

    await updateProduct(ctx, storeId, productId.data, {
      ...identity.data,
      categoryId: String(formData.get('categoryId') ?? '').trim() || null,
      values: valuesFromFormData(defs, formData),
    });
  } catch (error) {
    return stateFromError(error);
  }

  revalidatePath(`/dashboard/products/${productId.data}`);
  return { success: true };
}

export async function setPublicationAction(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  const { ctx, storeId } = await requireCatalogContext();

  const productId = z.string().min(1).safeParse(formData.get('productId'));
  const state = z
    .enum(['draft', 'published', 'archived'])
    .safeParse(formData.get('state'));
  if (!productId.success || !state.success) return { message: 'Invalid request' };

  try {
    await setPublicationState(ctx, storeId, productId.data, state.data);
  } catch (error) {
    // Publish-gate errors (missing required values) surface in the UI.
    return stateFromError(error);
  }

  revalidatePath(`/dashboard/products/${productId.data}`);
  revalidatePath('/dashboard/products');
  return { success: true };
}

// --- Variants --------------------------------------------------------------------

export async function setAxesAction(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  const { ctx, storeId } = await requireCatalogContext();

  const productId = z.string().min(1).safeParse(formData.get('productId'));
  const axesJson = z.string().min(2).safeParse(formData.get('axesJson'));
  if (!productId.success || !axesJson.success) {
    return { message: 'Invalid axes payload' };
  }

  let axes: { name: string; values: string[] }[];
  try {
    const parsed = JSON.parse(axesJson.data);
    if (!Array.isArray(parsed)) throw new Error('bad shape');
    axes = parsed.map((axis) => ({
      name: String(axis.name ?? ''),
      values: Array.isArray(axis.values)
        ? axis.values.map((value: unknown) => String(value))
        : [],
    }));
  } catch {
    return { message: 'Invalid axes payload' };
  }

  try {
    await setVariantAxes(ctx, storeId, productId.data, axes);
  } catch (error) {
    return stateFromError(error);
  }

  revalidatePath(`/dashboard/products/${productId.data}`);
  return { success: true };
}

export async function updateVariantAction(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  const { ctx, storeId, currency } = await requireCatalogContext();

  const variantId = z.string().min(1).safeParse(formData.get('variantId'));
  if (!variantId.success) return { message: 'Missing variant' };

  const sku = z.string().trim().min(1, 'SKU is required').max(60).safeParse(formData.get('sku'));
  if (!sku.success) return { errors: { sku: ['SKU is required'] } };

  const price = toMinorUnits(String(formData.get('price') ?? ''), currency);
  if (price === null) {
    return {
      errors: {
        price: [`Enter a valid amount for ${currency}`],
      },
    };
  }

  const modeRaw = formData.get('fulfillmentMode');
  const fulfillmentMode =
    modeRaw === 'digital' ? ('digital' as const) : ('physical' as const);

  const stockRaw = String(formData.get('stock') ?? '').trim();
  let stock: number | null = null;
  if (fulfillmentMode === 'physical') {
    if (stockRaw === '' || !/^\d+$/.test(stockRaw)) {
      return { errors: { stock: ['Stock must be a whole number'] } };
    }
    stock = Number(stockRaw);
  }

  try {
    await updateVariant(ctx, storeId, variantId.data, {
      sku: sku.data,
      priceAmount: price,
      stock,
      fulfillmentMode,
      active: formData.get('active') === 'on',
    });
  } catch (error) {
    return stateFromError(error);
  }

  revalidatePath(`/dashboard/products/${formData.get('productId') ?? ''}`);
  return { success: true };
}

export async function addVariantAction(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  const { ctx, storeId, currency } = await requireCatalogContext();

  const productId = z.string().min(1).safeParse(formData.get('productId'));
  if (!productId.success) return { message: 'Missing product' };

  const sku = z.string().trim().min(1).max(60).safeParse(formData.get('sku'));
  const combinationJson = z.string().min(2).safeParse(formData.get('combinationJson'));
  if (!sku.success || !combinationJson.success) {
    return { errors: { sku: ['SKU is required'] } };
  }

  const price = toMinorUnits(String(formData.get('price') ?? ''), currency);
  if (price === null) {
    return { errors: { price: [`Enter a valid amount for ${currency}`] } };
  }

  let combination: Record<string, string>;
  try {
    const parsed = JSON.parse(combinationJson.data);
    combination = Object.fromEntries(
      Object.entries(parsed).map(([key, value]) => [String(key), String(value)]),
    );
  } catch {
    return { message: 'Invalid combination' };
  }

  const modeRaw = formData.get('fulfillmentMode');
  const fulfillmentMode =
    modeRaw === 'digital' ? ('digital' as const) : ('physical' as const);
  const stockRaw = String(formData.get('stock') ?? '').trim();

  try {
    await addVariant(ctx, storeId, productId.data, {
      combination,
      sku: sku.data,
      priceAmount: price,
      fulfillmentMode,
      stock:
        fulfillmentMode === 'physical' && /^\d+$/.test(stockRaw)
          ? Number(stockRaw)
          : null,
    });
  } catch (error) {
    return stateFromError(error);
  }

  revalidatePath(`/dashboard/products/${productId.data}`);
  return { success: true };
}

// --- Media ------------------------------------------------------------------------

export async function uploadImageAction(formData: FormData): Promise<void> {
  const { ctx, storeId } = await requireCatalogContext();

  const productId = z.string().min(1).safeParse(formData.get('productId'));
  const file = formData.get('file');
  if (!productId.success || !(file instanceof File) || file.size === 0) return;

  try {
    await uploadProductImage(ctx, storeId, productId.data, file);
  } catch (error) {
    stateFromError(error);
    return;
  }
  revalidatePath(`/dashboard/products/${productId.data}`);
}

export async function removeImageAction(formData: FormData): Promise<void> {
  const { ctx, storeId } = await requireCatalogContext();

  const imageId = z.string().min(1).safeParse(formData.get('imageId'));
  const productId = z.string().min(1).safeParse(formData.get('productId'));
  if (!imageId.success) return;

  try {
    await removeProductImage(ctx, storeId, imageId.data);
  } catch (error) {
    stateFromError(error);
    return;
  }
  if (productId.success) {
    revalidatePath(`/dashboard/products/${productId.data}`);
  }
}

export async function uploadFileAction(formData: FormData): Promise<void> {
  const { ctx, storeId } = await requireCatalogContext();

  const variantId = z.string().min(1).safeParse(formData.get('variantId'));
  const productId = z.string().min(1).safeParse(formData.get('productId'));
  const file = formData.get('file');
  if (!variantId.success || !(file instanceof File) || file.size === 0) return;

  try {
    await uploadVariantFile(ctx, storeId, variantId.data, file);
  } catch (error) {
    stateFromError(error);
    return;
  }
  if (productId.success) {
    revalidatePath(`/dashboard/products/${productId.data}`);
  }
}
