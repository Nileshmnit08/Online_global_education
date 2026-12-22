# 03 — Frontend Architecture

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Framework, Libraries & Build Configuration

- **Application:** `apps/web` (`@edu/web`, v0.1.0)
- **Framework:** Next.js `^16.5.1` (App Router under `src/app/`), React `^19.3.1`, TypeScript `5.9` (`strict: true`).
- **Styling:** Tailwind CSS `^4.3.5` (`@tailwindcss/postcss`), CSS variables in `src/app/globals.css` (`--accent` / `--accent-soft` scoped by `[data-portal='student'|'tutor'|'parent'|'admin']`), `@source` directives scanning `../public-web/src` and `../admin-web/src`.
- **Icons:** `lucide-react` `^1.90.0`.
- **Server State & Caching:** `@tanstack/react-query` `^5.108.7` (`QueryClient` with `staleTime: 30_000`, `retry` once except on `TIMEOUT` or `4xx` `ApiError`).
- **Forms & Validation:** `react-hook-form` `^7.93.0`, `@hookform/resolvers` `^7.0.13`, `zod` `^4.6.7` (`src/lib/validation.ts` for auth; controlled `useState` + `useMutation` for portal wizards).
- **Next.js Config (`apps/web/next.config.ts`):**
  - `reactStrictMode: true`, `experimental: { externalDir: true }`, `turbopack.root: '../..'`.
  - **API Proxy Rewrite:** `/api/v1/:path*` → `${API_URL}/api/v1/:path*` (ensures first-party cookie origin for HttpOnly refresh tokens).
  - **Security Headers:** `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.

---

## 2. Layout, Authentication & API Client Architecture

```mermaid
flowchart LR
    Layout["RootLayout (src/app/layout.tsx)"] --> I18n["I18nProvider (locale + dir)"]
    I18n --> Providers["Providers (QueryClient + SessionProvider + LocaleSync)"]
    Providers --> Public["(public)/* — PublicLayout"]
    Providers --> Portal["student/tutor/parent/admin layout.tsx"]
    Portal --> Guard["PortalGuard (role check via src/lib/access.ts)"]
    Guard --> Shell["PortalShell (sidebar, mobile drawer, NotificationBell, AdminBreadcrumbs)"]
```

- **Auth & Token Lifecycle (`src/lib/session.tsx` & `src/lib/api.ts`):**
  - Access token is stored **in memory only** (`accessToken` variable in `api.ts`).
  - `localStorage` stores only a `edu.session` boolean hint so anonymous visitors do not trigger `/identity/refresh` on load.
  - Proactive refresh scheduled via `setTimeout` (`expiresInSeconds - 60`s); reactive refresh on `401` serialized via `navigator.locks.request('edu-token-refresh', ...)`.
  - Profile fetched once per user via React Query key `[userId, '/users/me/profile']`.
- **API Client (`src/lib/api.ts`):**
  - `api<T>(path, init)`: prefixes `/api/v1`, injects `Bearer` token, sets `credentials: 'same-origin'`, combines caller `signal` with a 25s timeout (`AbortSignal.any`), tracks `clockOffsetMs` from response `Date` header (`serverNow()`), unwraps `{ data }`, throws `ApiError(message, status, code)`.
  - `apiUploadBinary(uploadUrl, file, onProgress, signal)`: XHR `PUT` with progress and abort support.
  - `apiFile(path)`: fetches `Blob` (used for certificate PDFs).
- **Shared Query & UI Primitives:**
  - `src/components/query.tsx`: `useApi<T>(path, options)` (`queryKey: [user?.id, path]`, `enabled: status === 'authenticated' && !!path`), `Query` / `figure` wrappers for standardized loading/error/empty states.
  - `src/components/ui.tsx`: `Brand`, `Button`, `Field`, `Card`, `CardLink`, `StatCard`, `Progress`, `EmptyState`, `Unavailable`, `ComingSoon`, `ErrorState`, `LoadingState`, `Table`.
  - `src/components/portal-shell.tsx`: `PortalGuard`, `PortalShell`, `NotificationBell`, `AdminBreadcrumbs`, plus admin permission enforcement (`src/lib/admin-rbac.ts` + `/authorization/me`).

---

## 3. Companion Apps & Packages

| Directory | Role | Integration Status |
|---|---|---|
| `apps/public-web` | 29 TSX components (`@public/*`) for landing, about, contact, courses, tutors | Imported directly into `apps/web`; no standalone build |
| `apps/admin-web` | 9 TSX components (`@admin/*`); `AdminAnalyticsDashboard.tsx` used in `admin/[section]/page.tsx` | Imported into `apps/web`; 6 tutor queue files deleted in working tree |
| `apps/academic-cms` | 5 TSX prototype files | **Legacy / Unlinked** |
| `apps/student-mobile`, `parent-mobile`, `tutor-mobile` | 20 Dart files total (`MobileIdentitySessionManager`, UI stubs) | **Stub** (no `pubspec.yaml` or `main.dart`) |
| `packages/api-client` | `IdentityApiClient` (`src/identity-client.ts`) | **Legacy / Reference** (superseded by `apps/web/src/lib/api.ts`) |
