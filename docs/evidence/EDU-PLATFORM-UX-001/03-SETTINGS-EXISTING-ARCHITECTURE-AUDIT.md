# 03 – Existing settings and theme architecture (read-only audit)
## Routes
- Student: `/student/settings` (+ `notifications`, `preferences`, `security`) → `components/account/settings.tsx`.
- Tutor: `/tutor/settings` (+ `notifications`, `security`) → `components/tutor/account/settings.tsx` (a second, separate implementation).
- Admin: `/admin/settings` is **system administration** (academic, administrators, audit logs, roles, security) in `app/admin/settings/*`, not a personal-preferences page.
- Parent: no `app/parent/settings` folder. The shell links every portal to `/${portal}/settings` (`portal-shell.tsx:214`), so for parent that link needs checking: it may be served by the catch-all `app/parent/[section]` or may 404. NOT verified in a browser.
So today there are already two parallel settings implementations (student, tutor), which is what the brief asks not to multiply.
## Preferences stored today
- Table `user_preferences` (migration `0007_edu011_user_profiles.sql`): `user_id` UNIQUE, `language`, `timezone`, `date_format`, `notification_email`, `notification_push`, `notification_sms`, timestamps.
- API: `GET/PUT /api/v1/users/me/preferences` (`users.controller.ts`, `UpdatePreferencesDto` with `IsIn`/`IsString` validation); `GET/PUT /students/me/notification-preferences`; `/students/me/learning-preferences`.
- Web hooks: `hooks/account.ts` (`useUserPreferences`, `useSaveUserPreferences`, …), all "me" endpoints, so the user comes from the token.
- Columns that do **not** exist: theme, font size, density, reduced motion, high contrast, time format. Language, time zone, date format and email/in-app notifications already exist.
## Theme and tokens
- Tailwind v4 with an `@theme` block in `apps/web/src/app/globals.css` (navy palette tokens). No `dark:` variant used anywhere in `apps/web/src` (0 files), no theme provider, no `prefers-color-scheme` handling; the only `html` rule is `scrollbar-gutter`.
- Components use fixed utility colours (`bg-white`, `text-slate-*`, `bg-blue-*`, plus hex in CSS modules and SVG illustrations), so dark mode is **not a toggle**: every portal component needs token-based colours. This is the main size driver of the sprint.
- `<html lang dir>` is set on the server from the locale (`app/layout.tsx:24`); this is the existing no-flash mechanism for language and the natural place for a `data-theme` / font-scale attribute read from a cookie.
## State
TanStack Query for server state, `SessionProvider` (`lib/session.tsx`) for auth, `I18nProvider` for language. No settings/theme provider exists. Language is the only preference applied client-side immediately (`setLocale`).
## Reusable pieces found
`Pick`, `useWrite`, `useUserPreferences`, language catalogue (`i18n/catalogue`), notification-preference matrix. None of `SettingsProvider`, `ThemeProvider`, `UserPreferencesService`, `AppearanceSettings` exist under those names.
## Languages
`LANGUAGE_CATALOGUE` lists the catalogue; message files exist for ar, bn, de, en, es, fr, hi, ja, pt, ta, ur, zh-Hans, zh-Hant. The brief says not to present unsupported languages as translated; the existing selector lists the full catalogue, so which entries actually have translations needs a decision (not changed).