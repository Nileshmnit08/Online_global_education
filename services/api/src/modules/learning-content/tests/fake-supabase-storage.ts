/**
 * A LOCAL STAND-IN for the parts of the Supabase Storage REST API the submission flow uses. It is not Supabase:
 * it lets the lifecycle be tested end to end without a project, credentials or network. Behaviour mirrored:
 * service-key auth on admin calls, single-use signed upload tokens, no overwrite, ranged reads with Content-Range,
 * signed downloads that expire, bucket creation, and CORS for browser uploads.
 */
import { createServer, IncomingMessage, Server, ServerResponse } from 'http';
import { AddressInfo } from 'net';
import { randomBytes } from 'crypto';

export const FAKE_SERVICE_KEY = 'fake-service-role-key-for-tests-only';

interface StoredObject {
  body: Buffer;
  contentType: string;
}

export class FakeSupabaseStorage {
  readonly objects = new Map<string, StoredObject>(); // "bucket/path"
  readonly buckets = new Map<string, { public: boolean; fileSizeLimit?: number; allowedMimeTypes?: string[] }>();
  private readonly uploadTokens = new Map<string, string>(); // token -> "bucket/path"
  private readonly downloadTokens = new Map<string, { target: string; expires: number }>();
  /** Set to make the next admin call answer with this status, to test storage failure handling. */
  failNextWith: number | null = null;
  /** Every request, for assertions about what reached storage (never contains the service key). */
  readonly requests: { method: string; path: string }[] = [];
  private server!: Server;
  url = '';

  async start(port = 0): Promise<void> {
    this.server = createServer((req, res) => void this.handle(req, res).catch(() => this.send(res, 500, { message: 'stand-in error' })));
    await new Promise<void>((resolve) => this.server.listen(port, '127.0.0.1', resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/storage/v1`;
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  /** Makes every issued upload token unusable, as if its lifetime had ended. */
  expireUploadTokens(): void {
    this.uploadTokens.clear();
  }

  private send(res: ServerResponse, status: number, body?: unknown, headers: Record<string, string> = {}): void {
    res.writeHead(status, { 'access-control-allow-origin': '*', 'content-type': 'application/json', ...headers });
    res.end(body === undefined ? undefined : JSON.stringify(body));
  }

  private authorised(req: IncomingMessage): boolean {
    return req.headers.authorization === `Bearer ${FAKE_SERVICE_KEY}`;
  }

  private async readBody(req: IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
    return Buffer.concat(chunks);
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://stand-in');
    const path = decodeURIComponent(url.pathname.replace(/^\/storage\/v1/, ''));
    const method = req.method ?? 'GET';
    this.requests.push({ method, path });

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET,PUT,POST,DELETE,OPTIONS',
        'access-control-allow-headers': '*',
      });
      return void res.end();
    }

    // Signed upload: the token is the credential, as with Supabase.
    let m = /^\/object\/upload\/sign\/([^/]+)\/(.+)$/.exec(path);
    if (m && method === 'PUT') {
      const target = `${m[1]}/${m[2]}`;
      const token = url.searchParams.get('token') ?? '';
      if (this.uploadTokens.get(token) !== target) return this.send(res, 403, { message: 'Invalid or expired token' });
      const body = await this.readBody(req);
      if (this.objects.has(target)) return this.send(res, 409, { message: 'The resource already exists' });
      this.objects.set(target, { body, contentType: String(req.headers['content-type'] ?? 'application/octet-stream').split(';')[0] });
      this.uploadTokens.delete(token);
      return this.send(res, 200, { Key: target });
    }

    // Signed download.
    m = /^\/object\/sign\/([^/]+)\/(.+)$/.exec(path);
    if (m && method === 'GET') {
      const t = this.downloadTokens.get(url.searchParams.get('token') ?? '');
      const target = `${m[1]}/${m[2]}`;
      if (!t || t.target !== target || t.expires < Date.now()) return this.send(res, 400, { message: 'Invalid or expired token' });
      const obj = this.objects.get(target);
      if (!obj) return this.send(res, 404, { message: 'Object not found' });
      res.writeHead(200, { 'content-type': obj.contentType, 'content-length': obj.body.length, 'access-control-allow-origin': '*' });
      return void res.end(obj.body);
    }

    // Everything below needs the service key.
    if (!this.authorised(req)) return this.send(res, 401, { message: 'Unauthorized' });
    if (this.failNextWith) {
      const status = this.failNextWith;
      this.failNextWith = null;
      return this.send(res, status, { message: 'forced failure' });
    }

    m = /^\/object\/upload\/sign\/([^/]+)\/(.+)$/.exec(path);
    if (m && method === 'POST') {
      if (!this.buckets.has(m[1])) return this.send(res, 404, { message: 'Bucket not found' });
      const token = randomBytes(16).toString('hex');
      this.uploadTokens.set(token, `${m[1]}/${m[2]}`);
      return this.send(res, 200, { url: `/object/upload/sign/${m[1]}/${m[2].split('/').map(encodeURIComponent).join('/')}?token=${token}` });
    }

    m = /^\/object\/authenticated\/([^/]+)\/(.+)$/.exec(path);
    if (m && method === 'GET') {
      const obj = this.objects.get(`${m[1]}/${m[2]}`);
      if (!obj) return this.send(res, 404, { message: 'Object not found' });
      const range = /^bytes=(\d+)-(\d+)$/.exec(String(req.headers.range ?? ''));
      if (range) {
        const start = Number(range[1]);
        const end = Math.min(Number(range[2]), obj.body.length - 1);
        const slice = obj.body.subarray(start, end + 1);
        res.writeHead(206, { 'content-type': obj.contentType, 'content-range': `bytes ${start}-${end}/${obj.body.length}`, 'content-length': slice.length });
        return void res.end(slice);
      }
      res.writeHead(200, { 'content-type': obj.contentType, 'content-length': obj.body.length });
      return void res.end(obj.body);
    }

    m = /^\/object\/sign\/([^/]+)\/(.+)$/.exec(path);
    if (m && method === 'POST') {
      if (!this.objects.has(`${m[1]}/${m[2]}`)) return this.send(res, 400, { message: 'Object not found' });
      const { expiresIn } = JSON.parse((await this.readBody(req)).toString() || '{}') as { expiresIn?: number };
      const token = randomBytes(16).toString('hex');
      this.downloadTokens.set(token, { target: `${m[1]}/${m[2]}`, expires: Date.now() + (expiresIn ?? 60) * 1000 });
      return this.send(res, 200, { signedURL: `/object/sign/${m[1]}/${m[2].split('/').map(encodeURIComponent).join('/')}?token=${token}` });
    }

    m = /^\/object\/([^/]+)\/(.+)$/.exec(path);
    if (m && method === 'DELETE') {
      this.objects.delete(`${m[1]}/${m[2]}`);
      return this.send(res, 200, { message: 'Successfully deleted' });
    }

    m = /^\/bucket\/([^/]+)$/.exec(path);
    if (m && method === 'GET') {
      const b = this.buckets.get(m[1]);
      return b ? this.send(res, 200, { id: m[1], name: m[1], public: b.public }) : this.send(res, 404, { message: 'Bucket not found' });
    }
    if (path === '/bucket' && method === 'POST') {
      const b = JSON.parse((await this.readBody(req)).toString()) as { id: string; public: boolean; file_size_limit?: number; allowed_mime_types?: string[] };
      this.buckets.set(b.id, { public: b.public, fileSizeLimit: b.file_size_limit, allowedMimeTypes: b.allowed_mime_types });
      return this.send(res, 200, { name: b.id });
    }

    this.send(res, 404, { message: 'Not found' });
  }
}
