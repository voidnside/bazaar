import { and, asc, eq } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  attributeDefinition,
  productType,
  selectOption,
} from '@/db/schema';
import type { MembershipContext } from '@/modules/merchant-accounts/service';
import { requireStore } from '@/modules/stores/service';
import {
  AttributeTypeChangeError,
  ConflictError,
  NotFoundError,
  isUniqueViolation,
} from './errors';
import {
  ATTRIBUTE_DATA_TYPES,
  isAttributeDataType,
  type AttributeDataType,
} from './validation';

/**
 * Product types and attribute definitions (ADRs 0006, 0007, 0009).
 * All entry points verify the store belongs to the caller's account first.
 */

export type CreateAttributeInput = {
  label: string;
  dataType: AttributeDataType;
  unit?: string | null;
  required?: boolean;
  visible?: boolean;
  filterable?: boolean;
  options?: string[]; // labels for select / multi_select
};

/** Stable key derived from the label; never changes after creation. */
export function keyFromLabel(label: string, taken: Set<string>): string {
  const base =
    label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'field';
  let key = base;
  let suffix = 2;
  while (taken.has(key)) {
    key = `${base}_${suffix++}`;
  }
  return key;
}

export async function createProductType(
  ctx: MembershipContext,
  storeId: string,
  name: string,
) {
  await requireStore(ctx, storeId);

  try {
    const [created] = await db
      .insert(productType)
      .values({ id: crypto.randomUUID(), storeId, name: name.trim() })
      .returning();
    if (!created) throw new Error('Failed to create product type');
    return created;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError('A product type with that name already exists');
    }
    throw error;
  }
}

export async function listProductTypes(ctx: MembershipContext, storeId: string) {
  await requireStore(ctx, storeId);

  return db
    .select()
    .from(productType)
    .where(eq(productType.storeId, storeId))
    .orderBy(asc(productType.name));
}

/** Resolve a type, ensuring it belongs to the caller's store scope. */
export async function requireProductType(
  ctx: MembershipContext,
  storeId: string,
  typeId: string,
) {
  await requireStore(ctx, storeId);

  const [row] = await db
    .select()
    .from(productType)
    .where(and(eq(productType.id, typeId), eq(productType.storeId, storeId)))
    .limit(1);
  if (!row) throw new NotFoundError('Product type not found');
  return row;
}

export async function listAttributes(typeId: string) {
  const defs = await db
    .select()
    .from(attributeDefinition)
    .where(eq(attributeDefinition.productTypeId, typeId))
    .orderBy(asc(attributeDefinition.position), asc(attributeDefinition.createdAt));

  const optionRows = await db
    .select()
    .from(selectOption)
    .orderBy(asc(selectOption.position), asc(selectOption.createdAt));

  const optionsByAttribute = new Map<string, typeof optionRows>();
  for (const option of optionRows) {
    const list = optionsByAttribute.get(option.attributeId) ?? [];
    list.push(option);
    optionsByAttribute.set(option.attributeId, list);
  }

  return defs.map((def) => ({
    ...def,
    options: optionsByAttribute.get(def.id) ?? [],
  }));
}

export async function createAttribute(
  ctx: MembershipContext,
  storeId: string,
  typeId: string,
  input: CreateAttributeInput,
) {
  await requireProductType(ctx, storeId, typeId);

  if (!isAttributeDataType(input.dataType)) {
    throw new Error('Unsupported attribute type');
  }
  if (
    (input.dataType === 'select' || input.dataType === 'multi_select') &&
    (input.options ?? []).length === 0
  ) {
    throw new Error('Select attributes need at least one option');
  }

  const existing = await listAttributes(typeId);
  const taken = new Set(existing.map((def) => def.key));

  try {
    return await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(attributeDefinition)
        .values({
          id: crypto.randomUUID(),
          productTypeId: typeId,
          key: keyFromLabel(input.label, taken),
          label: input.label.trim(),
          dataType: input.dataType,
          unit: input.unit?.trim() || null,
          required: input.required ?? false,
          visible: input.visible ?? true,
          filterable: input.filterable ?? false,
          position: existing.length,
        })
        .returning();
      if (!created) throw new Error('Failed to create attribute');

      if (
        (input.dataType === 'select' || input.dataType === 'multi_select') &&
        input.options?.length
      ) {
        await tx.insert(selectOption).values(
          input.options.map((label, index) => ({
            id: crypto.randomUUID(),
            attributeId: created.id,
            value: keyFromLabel(label, new Set()),
            label: label.trim(),
            position: index,
          })),
        );
      }

      return created;
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError('That attribute already exists on this type');
    }
    throw error;
  }
}

/**
 * Rename a label or toggle flags. The stable key is never touched, so stored
 * product values are preserved (ADR 0009). A data-type change always throws.
 */
export async function updateAttribute(
  ctx: MembershipContext,
  storeId: string,
  attributeId: string,
  input: {
    label?: string;
    required?: boolean;
    visible?: boolean;
    filterable?: boolean;
    dataType?: string;
  },
) {
  const [def] = await db
    .select()
    .from(attributeDefinition)
    .innerJoin(productType, eq(attributeDefinition.productTypeId, productType.id))
    .where(eq(attributeDefinition.id, attributeId))
    .limit(1);

  if (!def) throw new NotFoundError('Attribute not found');
  await requireProductType(ctx, storeId, def.product_type.id);

  if (input.dataType && input.dataType !== def.attribute_definition.dataType) {
    throw new AttributeTypeChangeError();
  }

  const [updated] = await db
    .update(attributeDefinition)
    .set({
      ...(input.label !== undefined ? { label: input.label.trim() } : {}),
      ...(input.required !== undefined ? { required: input.required } : {}),
      ...(input.visible !== undefined ? { visible: input.visible } : {}),
      ...(input.filterable !== undefined
        ? { filterable: input.filterable }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(attributeDefinition.id, attributeId))
    .returning();

  if (!updated) throw new NotFoundError('Attribute not found');
  return updated;
}

/** Archive (or unarchive) instead of deleting — historical meaning stays. */
export async function setAttributeArchived(
  ctx: MembershipContext,
  storeId: string,
  attributeId: string,
  archived: boolean,
) {
  const [def] = await db
    .select()
    .from(attributeDefinition)
    .innerJoin(productType, eq(attributeDefinition.productTypeId, productType.id))
    .where(eq(attributeDefinition.id, attributeId))
    .limit(1);

  if (!def) throw new NotFoundError('Attribute not found');
  await requireProductType(ctx, storeId, def.product_type.id);

  const [updated] = await db
    .update(attributeDefinition)
    .set({ archived, updatedAt: new Date() })
    .where(eq(attributeDefinition.id, attributeId))
    .returning();

  if (!updated) throw new NotFoundError('Attribute not found');
  return updated;
}

export async function addSelectOption(
  ctx: MembershipContext,
  storeId: string,
  attributeId: string,
  label: string,
) {
  const [def] = await db
    .select()
    .from(attributeDefinition)
    .innerJoin(productType, eq(attributeDefinition.productTypeId, productType.id))
    .where(eq(attributeDefinition.id, attributeId))
    .limit(1);

  if (!def) throw new NotFoundError('Attribute not found');
  await requireProductType(ctx, storeId, def.product_type.id);

  const current = await db
    .select()
    .from(selectOption)
    .where(eq(selectOption.attributeId, attributeId));

  try {
    const [created] = await db
      .insert(selectOption)
      .values({
        id: crypto.randomUUID(),
        attributeId,
        value: keyFromLabel(label, new Set(current.map((o) => o.value))),
        label: label.trim(),
        position: current.length,
      })
      .returning();
    if (!created) throw new Error('Failed to add option');
    return created;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError('That option already exists');
    }
    throw error;
  }
}

export async function setOptionArchived(
  ctx: MembershipContext,
  storeId: string,
  optionId: string,
  archived: boolean,
) {
  const [option] = await db
    .select()
    .from(selectOption)
    .innerJoin(
      attributeDefinition,
      eq(selectOption.attributeId, attributeDefinition.id),
    )
    .innerJoin(productType, eq(attributeDefinition.productTypeId, productType.id))
    .where(eq(selectOption.id, optionId))
    .limit(1);

  if (!option) throw new NotFoundError('Option not found');
  await requireProductType(ctx, storeId, option.product_type.id);

  const [updated] = await db
    .update(selectOption)
    .set({ archived })
    .where(eq(selectOption.id, optionId))
    .returning();

  if (!updated) throw new NotFoundError('Option not found');
  return updated;
}

export { ATTRIBUTE_DATA_TYPES };
