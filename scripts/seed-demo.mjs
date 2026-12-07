import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import pg from 'pg';

/**
 * Seeds the three MVP demonstration scenarios (docs/MVP.md) under one
 * merchant account:
 *
 *   1. Apparel store   — Size × Color variants with distinct SKU/price/stock
 *   2. Specialty store — merchant-defined numeric/select/boolean filterable
 *                        attributes exposed as storefront filters
 *   3. Digital store   — a paid product whose private file unlocks after
 *                        payment confirmation
 *
 * Requires a running app (SEED_BASE_URL, default http://localhost:3001) for
 * account creation; catalog data is written directly to the database
 * (DATABASE_URL, default the dev server).
 *
 * Usage: pnpm seed   (aborts if the demo account already exists)
 */

const BASE_URL = process.env.SEED_BASE_URL ?? 'http://localhost:3001';
const connectionString =
  process.env.DATABASE_URL ?? 'postgresql://ecom:ecom@127.0.0.1:5433/ecom';
const UPLOAD_DIR =
  process.env.ECOM_UPLOAD_DIR ?? path.join(process.cwd(), '.data', 'uploads');

const DEMO_EMAIL = 'demo@ecom.test';
const DEMO_PASSWORD = 'demo-pass-123';

const client = new pg.Client({ connectionString });
await client.connect();

const id = () => randomUUID();

function fail(message) {
  console.error(`[seed] ${message}`);
  process.exit(1);
}

async function one(sql, params) {
  const { rows } = await client.query(sql, params);
  return rows[0];
}

// --- 1. Account (via the running app's signup endpoint) ---------------------

async function createAccount() {
  const response = await fetch(`${BASE_URL}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: BASE_URL,
    },
    body: JSON.stringify({
      name: 'Demo Merchant',
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
    }),
  });

  if (response.ok) {
    // Seed convenience: mark verified so login works without the inbox.
    await client.query('UPDATE "user" SET email_verified = true WHERE email = $1', [
      DEMO_EMAIL,
    ]);
    return;
  }

  const body = await response.text();
  if (/already exists/i.test(body)) {
    fail(`demo account already exists — delete it first or edit ${DEMO_EMAIL}`);
  }
  fail(
    `signup failed (${response.status}): ${body}. Is the app running on ${BASE_URL}?`,
  );
}

// --- 2. Helpers ---------------------------------------------------------------

async function createMerchant() {
  const user = await one('SELECT id FROM "user" WHERE email = $1', [DEMO_EMAIL]);
  if (!user) fail('demo user not found after signup');

  const accountId = id();
  await client.query('INSERT INTO merchant_account (id, name) VALUES ($1, $2)', [
    accountId,
    'Demo Goods LLC',
  ]);
  await client.query(
    'INSERT INTO merchant_membership (id, user_id, account_id, role) VALUES ($1, $2, $3, $4)',
    [id(), user.id, accountId, 'owner'],
  );
  return accountId;
}

async function createStore(
  accountId,
  { name, slug, currency = 'USD', shipping = 0, primary, accent },
) {
  const storeId = id();
  await client.query(
    `INSERT INTO store (id, account_id, name, slug, currency, status)
     VALUES ($1, $2, $3, $4, $5, 'active')`,
    [storeId, accountId, name, slug, currency],
  );
  await client.query(
    `INSERT INTO store_settings (store_id, color_primary, color_accent, shipping_amount)
     VALUES ($1, $2, $3, $4)`,
    [storeId, primary, accent, shipping],
  );
  return storeId;
}

async function createType(storeId, name) {
  const typeId = id();
  await client.query(
    'INSERT INTO product_type (id, store_id, name) VALUES ($1, $2, $3)',
    [typeId, storeId, name],
  );
  return typeId;
}

async function createAttribute(
  typeId,
  { key, label, dataType, unit = null, required = false, filterable = false, options = [] },
) {
  const attributeId = id();
  await client.query(
    `INSERT INTO attribute_definition
       (id, product_type_id, key, label, data_type, unit, required, visible, filterable, position)
     VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8, 0)`,
    [attributeId, typeId, key, label, dataType, unit, required, filterable],
  );
  for (const [position, option] of options.entries()) {
    await client.query(
      `INSERT INTO select_option (id, attribute_id, value, label, position)
       VALUES ($1, $2, $3, $4, $5)`,
      [id(), attributeId, option.toLowerCase(), option, position],
    );
  }
  return attributeId;
}

async function createProduct(storeId, typeId, { name, slug, description = null, values = {} }) {
  const productId = id();
  await client.query(
    `INSERT INTO product (id, store_id, product_type_id, name, slug, description, publication_state, "values")
     VALUES ($1, $2, $3, $4, $5, $6, 'published', $7::jsonb)`,
    [productId, storeId, typeId, name, slug, description, JSON.stringify(values)],
  );
  return productId;
}

async function createVariant(
  storeId,
  productId,
  { sku, combination = {}, price, stock = null, mode = 'physical' },
) {
  const variantId = id();
  await client.query(
    `INSERT INTO variant (id, product_id, store_id, sku, combination, price_amount, fulfillment_mode, stock, active, source)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, true, 'generated')`,
    [variantId, productId, storeId, sku, JSON.stringify(combination), price, mode, stock],
  );
  return variantId;
}

// --- Minimal PNG generation (no image dependencies) ---------------------------

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = [];
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of buf) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([length, typeBuf, data, crc]);
}

/** Two-tone diagonal pattern so product images are visibly distinct. */
function makePng(width, height, [r, g, b]) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB

  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 3);
    raw[rowStart] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const i = rowStart + 1 + x * 3;
      const light = ((x + y) >> 4) % 2 === 0;
      raw[i] = light ? r : Math.min(255, r + 45);
      raw[i + 1] = light ? g : Math.min(255, g + 45);
      raw[i + 2] = light ? b : Math.min(255, b + 45);
    }
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

async function attachImage(storeId, productId, png, position = 0) {
  const assetId = id();
  const key = `public/${storeId}/${assetId}.png`;
  const absolute = path.join(UPLOAD_DIR, key);
  mkdirSync(path.dirname(absolute), { recursive: true });
  if (!existsSync(absolute)) writeFileSync(absolute, png);

  await client.query(
    `INSERT INTO media_asset (id, store_id, kind, storage_key, mime_type, byte_size, original_name)
     VALUES ($1, $2, 'image', $3, 'image/png', $4, 'product.png')`,
    [assetId, storeId, key, png.byteLength],
  );
  await client.query(
    'INSERT INTO product_image (id, product_id, asset_id, position) VALUES ($1, $2, $3, $4)',
    [id(), productId, assetId, position],
  );
}

// --- 3. Scenarios --------------------------------------------------------------

async function seedApparel(accountId) {
  const storeId = await createStore(accountId, {
    name: 'Northwind Apparel',
    slug: 'demo-apparel',
    shipping: 499,
    primary: '#1f2937',
    accent: '#dc2626',
  });
  const typeId = await createType(storeId, 'T-Shirt');
  const material = await createAttribute(typeId, {
    key: 'material',
    label: 'Material',
    dataType: 'select',
    options: ['Cotton', 'Polyester'],
  });
  await createAttribute(typeId, {
    key: 'care',
    label: 'Care instructions',
    dataType: 'text',
  });

  const productId = await createProduct(storeId, typeId, {
    name: 'Classic Tee',
    slug: 'classic-tee',
    description: 'A soft everyday t-shirt with per-variant stock.',
    values: { [material]: 'cotton', care: 'Machine wash cold' },
  });
  await attachImage(storeId, productId, makePng(320, 320, [214, 69, 69]));

  await client.query(
    `INSERT INTO variant_axis (id, product_id, name, "values", position)
     VALUES ($1, $2, $3, $4::jsonb, 0), ($5, $2, $6, $7::jsonb, 1)`,
    [id(), productId, 'Size', JSON.stringify(['S', 'M', 'L']), id(), 'Color', JSON.stringify(['Red', 'Blue'])],
  );

  const sizes = ['S', 'M', 'L'];
  const colors = ['Red', 'Blue'];
  for (const size of sizes) {
    for (const [ci, color] of colors.entries()) {
      await createVariant(storeId, productId, {
        sku: `tee-${size.toLowerCase()}-${color.toLowerCase()}`,
        combination: { Size: size, Color: color },
        price: 1999 + ci * 100, // distinct price per color
        stock: size === 'M' ? 3 : 5,
      });
    }
  }

  console.log('[seed] apparel store: /stores/demo-apparel (6 variants)');
}

async function seedSpecialty(accountId) {
  const storeId = await createStore(accountId, {
    name: 'Highland Specialty Goods',
    slug: 'demo-specialty',
    shipping: 0,
    primary: '#3f2d1f',
    accent: '#d97706',
  });
  const typeId = await createType(storeId, 'Coffee Beans');

  const origin = await createAttribute(typeId, {
    key: 'origin',
    label: 'Origin',
    dataType: 'select',
    filterable: true,
    options: ['Ethiopia', 'Colombia', 'Brazil'],
  });
  const roast = await createAttribute(typeId, {
    key: 'roast_level',
    label: 'Roast level',
    dataType: 'select',
    filterable: true,
    options: ['Light', 'Medium', 'Dark'],
  });
  const organic = await createAttribute(typeId, {
    key: 'organic',
    label: 'Organic',
    dataType: 'boolean',
    filterable: true,
  });
  const altitude = await createAttribute(typeId, {
    key: 'altitude',
    label: 'Altitude',
    dataType: 'number',
    unit: 'm',
    filterable: true,
  });

  const beans = [
    { name: 'Yirgacheffe', slug: 'yirgacheffe', origin: 'ethiopia', roast: 'light', organic: true, altitude: 1950, price: 1850 },
    { name: 'Huila', slug: 'huila', origin: 'colombia', roast: 'medium', organic: true, altitude: 1700, price: 1650 },
    { name: 'Cerrado', slug: 'cerrado', origin: 'brazil', roast: 'dark', organic: false, altitude: 1100, price: 1450 },
  ];

  for (const bean of beans) {
    const productId = await createProduct(storeId, typeId, {
      name: bean.name,
      slug: bean.slug,
      description: 'Single-origin specialty coffee.',
      values: {
        [origin]: bean.origin,
        [roast]: bean.roast,
        [organic]: bean.organic,
        [altitude]: bean.altitude,
      },
    });
    await createVariant(storeId, productId, {
      sku: `${bean.slug}-250g`,
      price: bean.price,
      stock: 8,
    });
    await attachImage(storeId, productId, makePng(320, 320, [140, 90, 50]));
  }

  console.log(
    '[seed] specialty store: /stores/demo-specialty (4 filterable attributes, 3 products)',
  );
}

async function seedDigital(accountId) {
  const storeId = await createStore(accountId, {
    name: 'Pixel Press Digital',
    slug: 'demo-digital',
    shipping: 0,
    primary: '#111827',
    accent: '#7c3aed',
  });
  const typeId = await createType(storeId, 'Digital Goods');
  const format = await createAttribute(typeId, {
    key: 'format',
    label: 'Format',
    dataType: 'select',
    options: ['Standard'],
  });

  const productId = await createProduct(storeId, typeId, {
    name: 'Starter Pack',
    slug: 'starter-pack',
    description: 'A paid download that unlocks right after payment.',
    values: { [format]: 'standard' },
  });

  const variantId = await createVariant(storeId, productId, {
    sku: 'starter-pack-standard',
    price: 999,
    mode: 'digital',
  });
  await attachImage(storeId, productId, makePng(320, 320, [124, 58, 237]));

  // Private file on disk + metadata rows (same layout as LocalDiskStorage).
  const assetId = id();
  const key = `private/${storeId}/${assetId}.zip`;
  const absolute = path.join(UPLOAD_DIR, key);
  mkdirSync(path.dirname(absolute), { recursive: true });
  const content = Buffer.from('PK demo starter pack contents');
  if (!existsSync(absolute)) writeFileSync(absolute, content);

  await client.query(
    `INSERT INTO media_asset (id, store_id, kind, storage_key, mime_type, byte_size, original_name)
     VALUES ($1, $2, 'digital_file', $3, 'application/zip', $4, 'starter-pack.zip')`,
    [assetId, storeId, key, content.byteLength],
  );
  await client.query(
    'INSERT INTO variant_file (variant_id, asset_id) VALUES ($1, $2)',
    [variantId, assetId],
  );

  console.log('[seed] digital store: /stores/demo-digital (file-backed starter pack)');
}

// --- Run -----------------------------------------------------------------------

const existing = await one('SELECT id FROM "user" WHERE email = $1', [DEMO_EMAIL]);
if (existing) {
  fail('demo account already exists — nothing to do');
}

console.log(`[seed] creating demo account via ${BASE_URL}…`);
await createAccount();

const accountId = await createMerchant();
await seedApparel(accountId);
await seedSpecialty(accountId);
await seedDigital(accountId);

console.log('');
console.log('[seed] done. Sign in at', BASE_URL);
console.log('[seed]   email:   ', DEMO_EMAIL);
console.log('[seed]   password:', DEMO_PASSWORD);

await client.end();
