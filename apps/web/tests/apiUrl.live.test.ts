import { describe, expect, it } from 'vitest';
import { DEPLOYED_API_URL } from '@/lib/apiUrl';

// Read-only requests to the real API, so off unless asked for: CHECK_DEPLOYED_API=1 npx vitest run apiUrl.live
describe.skipIf(!process.env.CHECK_DEPLOYED_API)('the fallback API address', () => {
  it.each(['/health', '/courses/catalogue?status=PUBLISHED&page=1&limit=12'])('answers %s with the API envelope', async (path) => {
    const res = await fetch(`${DEPLOYED_API_URL}/api/v1${path}`);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toBeTruthy();
  }, 30_000);
});
