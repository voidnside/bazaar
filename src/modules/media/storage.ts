import { createReadStream } from 'node:fs';
import { mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { S3StorageAdapter, s3ConfigFromEnv } from './s3-storage';

/**
 * Storage port (ADR 0018): domain code depends on this interface only;
 * the local-disk adapter is the v1 implementation, R2 can replace it.
 */

export type Visibility = 'public' | 'private';

export type StoredObject = {
  key: string;
  mimeType: string;
  byteSize: number;
};

export type StoredFile = {
  name: string;
  type: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
};

export interface StorageAdapter {
  put(
    storeId: string,
    visibility: Visibility,
    file: StoredFile,
  ): Promise<StoredObject>;
  read(
    key: string,
  ): Promise<{ stream: ReadableStream; mimeType: string; byteSize: number }>;
  remove(key: string): Promise<void>;
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']);
const IMAGE_MIME_PREFIX = 'image/';
const SAFE_MIME = /^[\w.+-]+\/[\w.+-]+$/;

function extensionFor(name: string, mimeType: string): string {
  const fromName = path.extname(name).toLowerCase().replace('.', '');
  if (fromName && IMAGE_EXTENSIONS.has(fromName)) return fromName;
  const fromMime = mimeType.split('/')[1]?.replace('jpeg', 'jpg');
  if (fromMime && /^[a-z0-9]+$/.test(fromMime)) return fromMime;
  return 'bin';
}

/** Shared key layout: `{visibility}/{storeId}/{uuid}.{ext}`. */
export function buildStorageKey(
  storeId: string,
  visibility: Visibility,
  name: string,
  mimeType: string,
): string {
  return `${visibility}/${storeId}/${randomUUID()}.${extensionFor(name, mimeType)}`;
}

/** Shared upload validation for every adapter. */
export function assertValidFile(visibility: Visibility, file: StoredFile): void {
  if (!SAFE_MIME.test(file.type)) {
    throw new Error('Unsupported file type');
  }
  if (visibility === 'public' && !file.type.startsWith(IMAGE_MIME_PREFIX)) {
    throw new Error('Public assets must be images');
  }
}

export class LocalDiskStorage implements StorageAdapter {
  readonly baseDir: string;

  constructor(baseDir?: string) {
    this.baseDir =
      baseDir ?? process.env.ECOM_UPLOAD_DIR ?? path.join(process.cwd(), '.data', 'uploads');
  }

  private resolve(key: string): string {
    const full = path.resolve(this.baseDir, key);
    const base = path.resolve(this.baseDir);
    if (full !== base && !full.startsWith(base + path.sep)) {
      throw new Error('Invalid storage key');
    }
    return full;
  }

  async put(
    storeId: string,
    visibility: Visibility,
    file: StoredFile,
  ): Promise<StoredObject> {
    assertValidFile(visibility, file);

    const key = buildStorageKey(storeId, visibility, file.name, file.type);
    const target = this.resolve(key);
    await mkdir(path.dirname(target), { recursive: true });
    const buffer = Buffer.from(await file.arrayBuffer());
    const { writeFile } = await import('node:fs/promises');
    await writeFile(target, buffer);

    return { key, mimeType: file.type, byteSize: buffer.byteLength };
  }

  async read(key: string) {
    const target = this.resolve(key);
    const info = await stat(target);
    const extension = path.extname(target).slice(1).toLowerCase();
    const mimeType =
      extension === 'png'
        ? 'image/png'
        : extension === 'webp'
          ? 'image/webp'
          : extension === 'gif'
            ? 'image/gif'
            : extension === 'avif'
              ? 'image/avif'
              : extension === 'jpg'
                ? 'image/jpeg'
                : 'application/octet-stream';

    return {
      stream: Readable.toWeb(createReadStream(target)) as unknown as ReadableStream,
      mimeType,
      byteSize: info.size,
    };
  }

  async remove(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }
}

/**
 * Adapter selection: S3-compatible (R2/MinIO/AWS) when S3_* env vars are
 * present, otherwise the local-disk default for development.
 */
let cached: StorageAdapter | null = null;

export function getStorage(): StorageAdapter {
  if (!cached) {
    const s3 = s3ConfigFromEnv();
    cached = s3 ? new S3StorageAdapter(s3) : new LocalDiskStorage();
  }
  return cached;
}
