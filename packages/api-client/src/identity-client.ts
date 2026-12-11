/**
 * Shared Identity API Client for Next.js Web Applications.
 * Security rule: Access tokens are held ONLY in memory (never localStorage).
 * Refresh tokens are managed via HttpOnly Secure cookies on the browser.
 */
export class IdentityApiClient {
  private accessToken: string | null = null;
  private refreshPromise: Promise<string | null> | null = null;

  constructor(private readonly baseUrl: string) {}

  setAccessToken(token: string | null): void {
    this.accessToken = token;
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  private async refreshAccessToken(): Promise<string | null> {
    if (!this.refreshPromise) {
      this.refreshPromise = (async () => {
        const res = await fetch(`${this.baseUrl}/api/v1/identity/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        if (!res.ok) {
          this.accessToken = null;
          return null;
        }
        const json = await res.json();
        this.accessToken = json.data?.accessToken ?? null;
        return this.accessToken;
      })().finally(() => {
        this.refreshPromise = null;
      });
    }
    return this.refreshPromise;
  }

  async request<T>(
    path: string,
    init: RequestInit = {},
    activeRole?: string,
  ): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set('Content-Type', 'application/json');
    if (this.accessToken) {
      headers.set('Authorization', `Bearer ${this.accessToken}`);
    }
    if (activeRole) {
      headers.set('x-active-role', activeRole);
    }

    let res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      credentials: 'include',
      headers,
    });

    if (res.status === 401 && this.accessToken) {
      const nextToken = await this.refreshAccessToken();
      if (nextToken) {
        headers.set('Authorization', `Bearer ${nextToken}`);
        res = await fetch(`${this.baseUrl}${path}`, {
          ...init,
          credentials: 'include',
          headers,
        });
      }
    }

    const body = await res.json();
    if (!res.ok) {
      throw new Error(body?.error?.message ?? `Request failed (${res.status})`);
    }
    return body.data as T;
  }
}
