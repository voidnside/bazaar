import type { Category } from '@/db/schema';

/**
 * Depth-ordered category tree walk. Lives outside any 'use client' file so
 * both server pages and client forms can use it.
 */
export function flattenCategories(
  categories: Category[],
): { category: Category; depth: number }[] {
  const byParent = new Map<string | null, Category[]>();
  for (const entry of categories) {
    const list = byParent.get(entry.parentId) ?? [];
    list.push(entry);
    byParent.set(entry.parentId, list);
  }

  const out: { category: Category; depth: number }[] = [];
  const walk = (parentId: string | null, depth: number) => {
    for (const entry of byParent.get(parentId) ?? []) {
      out.push({ category: entry, depth });
      walk(entry.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}
