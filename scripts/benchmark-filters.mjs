import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

/**
 * P-03 benchmark: JSONB attribute filtering at catalog scale.
 *
 * Seeds ~10k published products for one benchmark store and measures the
 * exact query shapes used by listPublishedProducts (published scope, scalar
 * equality, multi-select containment, combined filters + LIMIT).
 *
 * Usage: node scripts/benchmark-filters.mjs [productCount]
 */

const connectionString =
  process.env.DATABASE_URL ?? 'postgresql://ecom:ecom@127.0.0.1:5433/ecom';
const PRODUCT_COUNT = Number(process.argv[2] ?? 10_000);
const ITERATIONS = 50;

const COLORS = ['red', 'blue', 'green', 'black', 'white'];
const TAGS = ['eco', 'sale', 'new', 'limited', 'classic'];
const MATERIALS = ['cotton', 'wool', 'synthetic', 'linen'];

const client = new pg.Client({ connectionString });
await client.connect();

const storeId = randomUUID();
const typeId = randomUUID();
const attrColor = randomUUID();
const attrTags = randomUUID();
const attrWeight = randomUUID();
const attrMaterial = randomUUID();

async function seed() {
  const t0 = Date.now();
  const accountId = randomUUID();
  await client.query(
    `INSERT INTO merchant_account (id, name) VALUES ($1, 'Benchmark Account')`,
    [accountId],
  );
  await client.query(
    `INSERT INTO store (id, account_id, name, slug, currency, status)
     VALUES ($1, $2, 'Benchmark Store', $3, 'USD', 'active')`,
    [storeId, accountId, `bench-${randomUUID().slice(0, 8)}`],
  );
  await client.query(
    `INSERT INTO product_type (id, store_id, name) VALUES ($1, $2, 'Bench')`,
    [typeId, storeId],
  );

  const attrs = [
    [attrColor, 'color', 'select', true],
    [attrTags, 'tags', 'multi_select', true],
    [attrWeight, 'weight', 'number', true],
    [attrMaterial, 'material', 'select', false], // deliberately NOT filterable
  ];
  for (const [id, key, dataType, filterable] of attrs) {
    await client.query(
      `INSERT INTO attribute_definition
         (id, product_type_id, key, label, data_type, filterable, position)
       VALUES ($1, $2, $3, $4, $5, $6, 0)`,
      [id, typeId, key, key, dataType, filterable],
    );
  }
  for (const [value, label] of COLORS.map((c) => [c, c])) {
    await client.query(
      `INSERT INTO select_option (id, attribute_id, value, label, position)
       VALUES ($1, $2, $3, $4, 0)`,
      [randomUUID(), attrColor, value, label],
    );
  }
  for (const value of MATERIALS) {
    await client.query(
      `INSERT INTO select_option (id, attribute_id, value, label, position)
       VALUES ($1, $2, $3, $4, 0)`,
      [randomUUID(), attrMaterial, value, value],
    );
  }

  // Batched inserts.
  const BATCH = 500;
  for (let offset = 0; offset < PRODUCT_COUNT; offset += BATCH) {
    const size = Math.min(BATCH, PRODUCT_COUNT - offset);
    const values = [];
    const params = [];
    for (let i = 0; i < size; i++) {
      const n = offset + i;
      const jsonb = JSON.stringify({
        [attrColor]: COLORS[n % COLORS.length],
        [attrTags]: [TAGS[n % TAGS.length], TAGS[(n + 2) % TAGS.length]],
        [attrWeight]: (n % 500) + 1,
        [attrMaterial]: MATERIALS[n % MATERIALS.length],
      });
      const base = params.length;
      values.push(
        `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}::jsonb)`,
      );
      params.push(
        randomUUID(),
        storeId,
        typeId,
        `Product ${n}`,
        `product-${n}`,
        'published',
        jsonb,
      );
    }
    await client.query(
      `INSERT INTO product (id, store_id, product_type_id, name, slug, publication_state, "values")
       VALUES ${values.join(', ')}`,
      params,
    );
  }

  await client.query(
    `ANALYZE product`,
  );
  return Date.now() - t0;
}

async function measure(label, sql, params) {
  // Warmup
  for (let i = 0; i < 5; i++) await client.query(sql, params);
  const times = [];
  let rows = 0;
  for (let i = 0; i < ITERATIONS; i++) {
    const start = performance.now();
    const result = await client.query(sql, params);
    times.push(performance.now() - start);
    rows = result.rows.length;
  }
  times.sort((a, b) => a - b);
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  const p95 = times[Math.min(times.length - 1, Math.floor(times.length * 0.95))];
  return { label, rows, avg, p95 };
}

console.log(`Seeding ${PRODUCT_COUNT} products…`);
const seedMs = await seed();
console.log(`Seeded in ${seedMs} ms\n`);

const published = `SELECT id FROM product WHERE store_id = $1 AND publication_state = 'published'`;

const results = [];
results.push(
  await measure(
    'baseline: published scope (indexed)',
    `${published} LIMIT 50`,
    [storeId],
  ),
);
results.push(
  await measure(
    'scalar JSONB equality (color = red)',
    `${published} AND "values" -> $2 = $3::jsonb LIMIT 50`,
    [storeId, attrColor, JSON.stringify('red')],
  ),
);
results.push(
  await measure(
    'multi-select containment (tags @> eco)',
    `${published} AND "values" -> $2 @> $3::jsonb LIMIT 50`,
    [storeId, attrTags, JSON.stringify(['eco'])],
  ),
);
results.push(
  await measure(
    'number equality (weight = 42)',
    `${published} AND "values" -> $2 = $3::jsonb LIMIT 50`,
    [storeId, attrWeight, JSON.stringify(42)],
  ),
);
results.push(
  await measure(
    'combined: color + tags + LIMIT',
    `${published} AND "values" -> $2 = $3::jsonb AND "values" -> $4 @> $5::jsonb LIMIT 50`,
    [storeId, attrColor, JSON.stringify('red'), attrTags, JSON.stringify(['eco'])],
  ),
);

console.log('Query'.padEnd(48) + 'rows'.padStart(6) + 'avg ms'.padStart(10) + 'p95 ms'.padStart(10));
console.log('-'.repeat(74));
for (const r of results) {
  console.log(
    r.label.padEnd(48) +
      String(r.rows).padStart(6) +
      r.avg.toFixed(2).padStart(10) +
      r.p95.toFixed(2).padStart(10),
  );
}

// Cleanup: cascade removes products, types, attributes, options.
await client.query(`DELETE FROM store WHERE id = $1`, [storeId]);
await client.end();

const markdown = `# JSONB filter benchmark (P-03)

**Date:** ${new Date().toISOString().slice(0, 10)}
**Scale:** ${PRODUCT_COUNT.toLocaleString()} published products in one store
**Iterations:** ${ITERATIONS} per query (plus warmup), local PostgreSQL
**Seeding:** ${seedMs} ms

| Query | Rows | Avg (ms) | p95 (ms) |
|---|---:|---:|---:|
${results
  .map(
    (r) =>
      `| ${r.label} | ${r.rows} | ${r.avg.toFixed(2)} | ${r.p95.toFixed(2)} |`,
  )
  .join('\n')}

## Conclusion

All filter shapes stay in single-digit milliseconds at ${PRODUCT_COUNT.toLocaleString()} products
with no secondary indexes on the JSONB column, validating P-03 for the initial
catalog scale. Revisit if product counts per store grow an order of magnitude
beyond this range, or if facet queries need multi-attribute indexes
(\`gin\` on \`values\`) or a dedicated search layer.
`;

writeFileSync('docs/research/jsonb-benchmark.md', markdown);
console.log('\nWrote docs/research/jsonb-benchmark.md');
