import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type {
  StorageAdapter,
  StoredFile,
  StoredObject,
  Visibility,
} from './storage';
import { buildStorageKey, assertValidFile } from './storage';

/**
 * S3-compatible storage adapter (ADR 0018): works with Cloudflare R2,
 * AWS S3, MinIO, or any S3-compatible endpoint. Selected when S3_* env vars
 * are present; the local-disk adapter remains the dev default.
 *
 * Files are never exposed through permanent bucket URLs — all reads flow
 * through the authorization-checked routes (/api/media, /api/files).
 */

export type S3Config = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** MinIO and some gateways require path-style addressing. */
  forcePathStyle?: boolean;
};

export function s3ConfigFromEnv(): S3Config | null {
  const endpoint = process.env.S3_ENDPOINT;
  const bucket = process.env.S3_BUCKET;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;

  return {
    endpoint,
    region: process.env.S3_REGION ?? 'auto',
    bucket,
    accessKeyId,
    secretAccessKey,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
  };
}

export class S3StorageAdapter implements StorageAdapter {
  readonly name = 's3' as const;
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: S3Config) {
    this.bucket = config.bucket;
    this.client = new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: config.forcePathStyle ?? false,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
  }

  async put(
    storeId: string,
    visibility: Visibility,
    file: StoredFile,
  ): Promise<StoredObject> {
    assertValidFile(visibility, file);

    const key = buildStorageKey(storeId, visibility, file.name, file.type);
    const body = new Uint8Array(await file.arrayBuffer());

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentLength: body.byteLength,
        ContentType: file.type,
      }),
    );

    return { key, mimeType: file.type, byteSize: body.byteLength };
  }

  async read(key: string): Promise<{
    stream: ReadableStream;
    mimeType: string;
    byteSize: number;
  }> {
    const response = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    if (!response.Body) {
      throw new Error('S3 object has no body');
    }

    return {
      stream: response.Body.transformToWebStream() as ReadableStream,
      mimeType: response.ContentType ?? 'application/octet-stream',
      byteSize: response.ContentLength ?? 0,
    };
  }

  async remove(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }
}
