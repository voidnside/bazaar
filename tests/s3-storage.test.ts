import { createServer, type Server } from 'node:http';
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { S3StorageAdapter, s3ConfigFromEnv } from '@/modules/media/s3-storage';
import type { StoredFile } from '@/modules/media/storage';

/**
 * The S3 adapter is exercised against a minimal in-process S3-compatible
 * stub (path-style PUT/GET/DELETE). Signature verification is the real S3
 * server's job; here we verify request shape, key layout, and stream
 * handling — the parts our code owns.
 */

type Stored = { body: Buffer; contentType: string };

function fakeFile(
  name: string,
  type: string,
  content: string,
): StoredFile & { size: number } {
  const buffer = Buffer.from(content);
  return {
    name,
    type,
    size: buffer.byteLength,
    arrayBuffer: async () =>
      buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
  };
}

let server: Server;
let baseUrl: string;
const objects = new Map<string, Stored>();

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      // Path-style: /<bucket>/<key...>
      const [, bucket, ...rest] = url.pathname.split('/');
      const key = decodeURIComponent(rest.join('/'));

      if (req.method === 'PUT' && bucket === 'test-bucket') {
        objects.set(key, {
          body: Buffer.concat(chunks),
          contentType: String(req.headers['content-type'] ?? 'application/octet-stream'),
        });
        res.writeHead(200, { etag: '"stub"' }).end();
        return;
      }

      if (req.method === 'GET' && bucket === 'test-bucket') {
        const object = objects.get(key);
        if (!object) {
          res
            .writeHead(404, { 'content-type': 'application/xml' })
            .end(
              '<?xml version="1.0"?><Error><Code>NoSuchKey</Code></Error>',
            );
          return;
        }
        res
          .writeHead(200, {
            'content-type': object.contentType,
            'content-length': object.body.byteLength,
          })
          .end(object.body);
        return;
      }

      if (req.method === 'DELETE' && bucket === 'test-bucket') {
        objects.delete(key);
        res.writeHead(204).end();
        return;
      }

      res.writeHead(404).end();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function makeAdapter(): S3StorageAdapter {
  return new S3StorageAdapter({
    endpoint: baseUrl,
    region: 'auto',
    bucket: 'test-bucket',
    accessKeyId: 'test-key',
    secretAccessKey: 'test-secret',
    forcePathStyle: true,
  });
}

describe('S3StorageAdapter', () => {
  it('round-trips a public image', async () => {
    const adapter = makeAdapter();
    const stored = await adapter.put('store-1', 'public', fakeFile('logo.png', 'image/png', 'png-bytes'));

    expect(stored.key).toMatch(/^public\/store-1\/[0-9a-f-]+\.png$/);
    expect(stored.byteSize).toBe(9);
    expect(stored.mimeType).toBe('image/png');

    const read = await adapter.read(stored.key);
    expect(read.mimeType).toBe('image/png');
    expect(read.byteSize).toBe(9);
    const bytes = Buffer.from(await new Response(read.stream).arrayBuffer());
    expect(bytes.toString()).toBe('png-bytes');
  });

  it('round-trips a private digital file', async () => {
    const adapter = makeAdapter();
    const stored = await adapter.put('store-2', 'private', fakeFile('pack.zip', 'application/zip', 'zip-bytes'));

    expect(stored.key).toMatch(/^private\/store-2\//);

    const read = await adapter.read(stored.key);
    const bytes = Buffer.from(await new Response(read.stream).arrayBuffer());
    expect(bytes.toString()).toBe('zip-bytes');
  });

  it('removes objects', async () => {
    const adapter = makeAdapter();
    const stored = await adapter.put('store-3', 'private', fakeFile('gone.txt', 'text/plain', 'bye'));

    await adapter.remove(stored.key);
    await expect(adapter.read(stored.key)).rejects.toThrow();
  });

  it('applies shared upload validation', async () => {
    const adapter = makeAdapter();
    await expect(
      adapter.put('store-1', 'public', fakeFile('evil.exe', 'application/x-msdownload', 'x')),
    ).rejects.toThrow(/images/i);
    await expect(
      adapter.put('store-1', 'public', fakeFile('bad', 'not a mime', 'x')),
    ).rejects.toThrow(/file type/i);
  });

  it('rejects reads for keys the stub does not have', async () => {
    const adapter = makeAdapter();
    await expect(adapter.read('public/store-1/missing-object')).rejects.toThrow();
  });
});

describe('s3ConfigFromEnv', () => {
  it('returns null when unconfigured and a config when S3_* is set', () => {
    const saved = { ...process.env };
    try {
      delete process.env.S3_ENDPOINT;
      delete process.env.S3_BUCKET;
      delete process.env.S3_ACCESS_KEY_ID;
      delete process.env.S3_SECRET_ACCESS_KEY;
      expect(s3ConfigFromEnv()).toBeNull();

      process.env.S3_ENDPOINT = 'https://account.r2.cloudflarestorage.com';
      process.env.S3_BUCKET = 'ecom-media';
      process.env.S3_ACCESS_KEY_ID = 'kid';
      process.env.S3_SECRET_ACCESS_KEY = 'secret';
      process.env.S3_REGION = 'auto';

      const config = s3ConfigFromEnv();
      expect(config).not.toBeNull();
      expect(config?.bucket).toBe('ecom-media');
      expect(config?.region).toBe('auto');
      expect(config?.forcePathStyle).toBe(false);
    } finally {
      process.env = saved;
    }
  });
});
