import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

/**
 * Private Supabase Storage access for student assignment submissions (EDU-ASSIGNMENT-UPLOAD-URL-FIX-001).
 *
 * Uses the Storage REST API with the service-role key, which stays on the server. The browser only ever receives a
 * signed, single-object upload URL or a short-lived signed download URL. No file passes through this process on the
 * way in, and no URL or token is ever logged.
 *
 * Environment (read when used, so tests can point it at a local stand-in):
 *   SUPABASE_URL                     https://<project>.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY        server only, never exposed to the web app
 *   SUBMISSION_STORAGE_BUCKET        default "student-assignment-submissions" (must be a private bucket)
 *   SUPABASE_STORAGE_URL             optional override of `${SUPABASE_URL}/storage/v1` (local stand-in)
 */
export const SUBMISSION_BUCKET_DEFAULT = 'student-assignment-submissions';

export interface InspectedObject {
  sizeBytes: number;
  contentType: string;
  /** The first bytes of the object, for content-signature checks. */
  head: Buffer;
}

@Injectable()
export class SupabaseObjectStorage {
  private readonly logger = new Logger(SupabaseObjectStorage.name);

  get bucket(): string {
    return process.env.SUBMISSION_STORAGE_BUCKET || SUBMISSION_BUCKET_DEFAULT;
  }

  private get baseUrl(): string {
    const override = process.env.SUPABASE_STORAGE_URL;
    if (override) return override.replace(/\/+$/, '');
    const root = (process.env.SUPABASE_URL ?? '').replace(/\/+$/, '');
    return root ? `${root}/storage/v1` : '';
  }

  private get serviceKey(): string {
    return process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  }

  isConfigured(): boolean {
    return Boolean(this.baseUrl && this.serviceKey);
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) {
      // Never falls back to the local disk: that does not persist on serverless hosting.
      throw new ServiceUnavailableException('File storage is not available right now. Please try again later.');
    }
  }

  private objectPath(storageKey: string): string {
    return storageKey.split('/').map(encodeURIComponent).join('/');
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return { Authorization: `Bearer ${this.serviceKey}`, apikey: this.serviceKey, ...extra };
  }

  private async call(label: string, url: string, init: RequestInit): Promise<Response> {
    try {
      return await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(15_000) });
    } catch {
      // The URL carries tokens, so only the operation name is logged.
      this.logger.error(`Storage request failed: ${label}`);
      throw new ServiceUnavailableException('File storage is not available right now. Please try again later.');
    }
  }

  private fail(label: string, status: number): never {
    this.logger.error(`Storage request refused: ${label} (HTTP ${status})`);
    throw new ServiceUnavailableException('File storage is not available right now. Please try again later.');
  }

  /** A signed URL the browser can PUT one file to. Supabase fixes its lifetime, so the API enforces its own window. */
  async createSignedUpload(storageKey: string): Promise<{ uploadUrl: string }> {
    this.assertConfigured();
    const res = await this.call(
      'create-signed-upload',
      `${this.baseUrl}/object/upload/sign/${this.bucket}/${this.objectPath(storageKey)}`,
      { method: 'POST', headers: this.headers({ 'content-type': 'application/json' }), body: '{}' },
    );
    if (!res.ok) this.fail('create-signed-upload', res.status);
    const body = (await res.json().catch(() => null)) as { url?: string } | null;
    if (!body?.url || typeof body.url !== 'string') this.fail('create-signed-upload (no url)', res.status);
    return { uploadUrl: this.absolute(body.url) };
  }

  /**
   * Whether the object exists, its true size and content type as stored, and its first bytes. One ranged request;
   * only the first 16 bytes are read.
   */
  async inspectObject(storageKey: string): Promise<InspectedObject | null> {
    this.assertConfigured();
    const res = await this.call(
      'inspect-object',
      `${this.baseUrl}/object/authenticated/${this.bucket}/${this.objectPath(storageKey)}`,
      { method: 'GET', headers: this.headers({ Range: 'bytes=0-15' }) },
    );
    if (res.status === 404 || res.status === 400) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      this.fail('inspect-object', res.status);
    }
    const range = /\/(\d+)\s*$/.exec(res.headers.get('content-range') ?? '');
    const length = Number(res.headers.get('content-length'));
    const sizeBytes = range ? Number(range[1]) : res.status === 200 ? length : NaN;
    const head = await readFirstBytes(res, 16);
    if (!Number.isFinite(sizeBytes)) this.fail('inspect-object (no size)', res.status);
    return { sizeBytes, contentType: (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), head };
  }

  async createSignedDownload(storageKey: string, fileName: string, ttlSeconds: number): Promise<{ downloadUrl: string; expiresAt: string }> {
    this.assertConfigured();
    const res = await this.call(
      'create-signed-download',
      `${this.baseUrl}/object/sign/${this.bucket}/${this.objectPath(storageKey)}`,
      { method: 'POST', headers: this.headers({ 'content-type': 'application/json' }), body: JSON.stringify({ expiresIn: ttlSeconds }) },
    );
    if (!res.ok) this.fail('create-signed-download', res.status);
    const body = (await res.json().catch(() => null)) as { signedURL?: string } | null;
    if (!body?.signedURL || typeof body.signedURL !== 'string') this.fail('create-signed-download (no url)', res.status);
    const url = new URL(this.absolute(body.signedURL));
    url.searchParams.set('download', fileName);
    return { downloadUrl: url.toString(), expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString() };
  }

  async deleteObject(storageKey: string): Promise<void> {
    this.assertConfigured();
    const res = await this.call('delete-object', `${this.baseUrl}/object/${this.bucket}/${this.objectPath(storageKey)}`, {
      method: 'DELETE',
      headers: this.headers(),
    });
    await res.body?.cancel().catch(() => undefined);
    if (!res.ok && res.status !== 404) this.fail('delete-object', res.status);
  }

  /** Creates the private bucket if it is missing. Used by `npm run storage:ensure-bucket`, never at request time. */
  async ensureBucket(options: { fileSizeLimit: number; allowedMimeTypes: string[] }): Promise<'exists' | 'created'> {
    this.assertConfigured();
    const found = await this.call('get-bucket', `${this.baseUrl}/bucket/${this.bucket}`, { method: 'GET', headers: this.headers() });
    await found.body?.cancel().catch(() => undefined);
    if (found.ok) return 'exists';
    const res = await this.call('create-bucket', `${this.baseUrl}/bucket`, {
      method: 'POST',
      headers: this.headers({ 'content-type': 'application/json' }),
      body: JSON.stringify({
        id: this.bucket,
        name: this.bucket,
        public: false,
        file_size_limit: options.fileSizeLimit,
        allowed_mime_types: options.allowedMimeTypes,
      }),
    });
    await res.body?.cancel().catch(() => undefined);
    if (!res.ok) this.fail('create-bucket', res.status);
    return 'created';
  }

  /** Storage returns paths relative to its own base; anything else is refused so a URL cannot point elsewhere. */
  private absolute(returned: string): string {
    if (/^https?:\/\//i.test(returned)) {
      const base = new URL(this.baseUrl);
      if (new URL(returned).origin !== base.origin) this.fail('unexpected-origin', 0);
      return returned;
    }
    return `${this.baseUrl}${returned.startsWith('/') ? '' : '/'}${returned}`;
  }
}

async function readFirstBytes(res: Response, count: number): Promise<Buffer> {
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (total < count) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(Buffer.from(value));
      total += value.length;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return Buffer.concat(chunks).subarray(0, count);
}
