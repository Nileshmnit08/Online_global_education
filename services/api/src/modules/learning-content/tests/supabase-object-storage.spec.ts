import { ServiceUnavailableException } from '@nestjs/common';
import { SupabaseObjectStorage } from '../storage/supabase-object-storage';
import { FAKE_SERVICE_KEY, FakeSupabaseStorage } from './fake-supabase-storage';

/** The storage service against a local stand-in for Supabase Storage (not Supabase itself). */
describe('SupabaseObjectStorage', () => {
  const fake = new FakeSupabaseStorage();
  const storage = new SupabaseObjectStorage();
  const saved = { ...process.env };
  const KEY = 'submissions/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/cccccccc-cccc-4ccc-8ccc-cccccccccccc-a b.pdf';

  beforeAll(async () => {
    await fake.start();
    process.env.SUPABASE_STORAGE_URL = fake.url;
    process.env.SUPABASE_SERVICE_ROLE_KEY = FAKE_SERVICE_KEY;
    delete process.env.SUBMISSION_STORAGE_BUCKET;
  });
  afterAll(async () => {
    await fake.stop();
    for (const k of ['SUPABASE_STORAGE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUBMISSION_STORAGE_BUCKET']) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it('creates the bucket private, with size and type limits, and is a no-op the second time', async () => {
    const options = { fileSizeLimit: 50 * 1024 * 1024, allowedMimeTypes: ['application/pdf'] };
    expect(await storage.ensureBucket(options)).toBe('created');
    expect(fake.buckets.get('student-assignment-submissions')).toEqual({ public: false, fileSizeLimit: 50 * 1024 * 1024, allowedMimeTypes: ['application/pdf'] });
    expect(await storage.ensureBucket(options)).toBe('exists');
  });

  it('refuses to work (503) when it is not configured, so nothing falls back to local disk', async () => {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      expect(storage.isConfigured()).toBe(false);
      await expect(storage.createSignedUpload(KEY)).rejects.toBeInstanceOf(ServiceUnavailableException);
    } finally {
      process.env.SUPABASE_SERVICE_ROLE_KEY = key;
    }
  });

  it('gives an upload address for exactly one object, with the path encoded', async () => {
    const { uploadUrl } = await storage.createSignedUpload(KEY);
    expect(uploadUrl).toContain('/object/upload/sign/student-assignment-submissions/submissions/');
    expect(uploadUrl).toContain('a%20b.pdf');
    expect(uploadUrl).toMatch(/token=[0-9a-f]{32}$/);
  });

  it('inspects a large object with a ranged read: size from the total, only 16 bytes read', async () => {
    const big = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(5 * 1024 * 1024, 7)]);
    fake.objects.set(`student-assignment-submissions/${KEY}`, { body: big, contentType: 'application/pdf' });
    const found = await storage.inspectObject(KEY);
    expect(found).toMatchObject({ sizeBytes: big.length, contentType: 'application/pdf' });
    expect(found!.head).toHaveLength(16);
    expect(found!.head.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('reports a missing object as null, and a storage failure as 503 without leaking details', async () => {
    expect(await storage.inspectObject(`${KEY}.missing`)).toBeNull();
    fake.failNextWith = 500;
    await expect(storage.inspectObject(KEY)).rejects.toThrow(/not available/i);
  });

  it('signs a download for five minutes with the file name, and deletes idempotently', async () => {
    const { downloadUrl, expiresAt } = await storage.createSignedDownload(KEY, 'essay.pdf', 300);
    expect(downloadUrl).toContain('download=essay.pdf');
    expect(new Date(expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(300_000);
    expect((await fetch(downloadUrl)).status).toBe(200);
    await storage.deleteObject(KEY);
    await storage.deleteObject(KEY); // already gone: not an error
    expect(fake.objects.has(`student-assignment-submissions/${KEY}`)).toBe(false);
  });

  it('refuses an address from storage that points at another host', async () => {
    const evil = new SupabaseObjectStorage();
    const spy = jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ url: 'https://evil.example/upload?token=x' }), { status: 200, headers: { 'content-type': 'application/json' } }),
    );
    await expect(evil.createSignedUpload(KEY)).rejects.toBeInstanceOf(ServiceUnavailableException);
    spy.mockRestore();
  });
});
