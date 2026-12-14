# Essentials for Android: a standalone React Native app on Turso

Design for a sideloadable APK that needs no Essentials server. Not built
yet: the work is tracked in [`TASKS.md`](./TASKS.md) (section 41).

> **No server needed**: the phone talks to Turso (hosted) directly, runs
> Jarvis against the LLM API itself and schedules its own reminders, so
> nothing has to run the Essentials web app. Internet is still needed to
> write to Turso and for Jarvis / transcription; reads work offline from
> the cache.

## Context

Today Essentials is a TanStack Start web app: the browser talks to a Node
server, which talks to SQLite (local file or Turso). The goal is a
sideloadable **Android APK that works with no Essentials server at all**:
the phone talks straight to the user's **Turso** database(s), runs Jarvis
against the LLM API itself, and schedules its own reminders. The web app
stays as it is and keeps working on the same Turso data (same schema, same
migrations table), so both can be used side by side, but neither needs the
other.

There is no Java / Android SDK on this PC, so the APK is built by
**GitHub Actions** and attached to a GitHub Release.

## Approach

**Expo (React Native, latest SDK) in `mobile/`, reusing the web app's
data layer as-is.** Nearly all of `src/server/*.server.ts` only needs `db`
from `@/db`, Drizzle and pure `src/lib/**` helpers, so the phone runs the
same queries, validation, Undo recording, Jarvis tool loop and finance
logic, instead of a second copy. Only the UI is rewritten (native screens).

### Stack (mobile)

| Concern       | Choice                                                         |
| ------------- | -------------------------------------------------------------- |
| App           | Expo + `expo-router` (tabs = the apps), dev builds, no Expo Go |
| DB            | `@libsql/client/web` (HTTP to Turso) + `drizzle-orm/libsql/web` |
| Shared code   | `../src/db/schema.ts`, `../src/lib/**`, `../src/server/*.server.ts` via Metro alias |
| Data / state  | TanStack Query (persisted to MMKV for offline reading), zustand |
| Forms         | TanStack Form + the same Zod schemas (`src/lib/<app>/schemas.ts`) |
| UI            | React Native Reusables (shadcn for RN) + NativeWind, `lucide-react-native` |
| Secrets       | `expo-secure-store` (Turso tokens, LLM / transcribe keys, vault never) |
| Reminders     | `expo-notifications` (local, scheduled) + `expo-background-task` |
| Voice         | `expo-audio` (record m4a → existing transcriber), `expo-speech` (read aloud) |
| Share target  | `expo-share-intent` → the same `parseShare` (`src/lib/share.ts`) |
| Markdown      | `react-native-markdown-display` (+ GFM checkboxes, `@` chips)   |
| Charts        | `react-native-gifted-charts` (Finances donut)                  |
| Crypto        | `@noble/*` as today + `react-native-get-random-values`          |

### How the shared server code runs on the phone

- `mobile/metro.config.js` `resolveRequest`: `@/db` → `mobile/src/db/index.ts`
  (shim), every other `@/…` → `../src/…`; `node:crypto` → a shim over
  `expo-crypto` (`randomUUID`), `node:net` / `node:dns/promises` → a shim
  so `web-page.server.ts` refuses literal private IPs / `localhost` only.
- **`mobile/src/db/index.ts`** exports the same names the server files use
  (`db` Proxy, `Db`, `Profile`, `listProfiles`, `profileHandle`,
  `withDatabase`, `activeDatabase`, `connectRemote`, `forgetIdle`):
  profiles = the Turso databases saved on the device (SecureStore) instead
  of the `databases` table; `withDatabase` a simple scoped swap instead of
  `AsyncLocalStorage`. `localDb` is not used on the phone.
- **Settings** (`settings.server.ts` `readSettings`) gets a mobile
  replacement reading SecureStore / MMKV with the same `SETTINGS` keys
  (`src/lib/settings.ts`), so `llm.server.ts` / `transcribe.server.ts`
  work unchanged. LLM calls use `expo/fetch` (streaming); the Anthropic
  SDK is given it via its `fetch` option.
- **Migrations**: `scripts/bundle-migrations.ts` turns `drizzle/*.sql` +
  `meta/_journal.json` into `mobile/src/db/migrations.gen.ts`; a small
  migrator applies them to Turso writing the same `__drizzle_migrations`
  rows (sha256 hash + `when`) as `drizzle-orm/libsql/migrator`, so the web
  server and the phone agree on what's applied. Run in CI and on connect.
- The `*.functions.ts` files (TanStack server fns) are **not** used: the
  mobile hooks call the `*.server.ts` functions directly inside
  `useQuery` / `useMutation`, with the same query keys (`['<app>','tree']`…).

### Things that change without a server

- **Reminders**: instead of the ntfy tick, the phone schedules local
  notifications (tasks' `dueAt − remindMinutes` + a few 10-min nags,
  birthdays at 09:00, strips the day before, time blocks, pending
  payments / budget alerts after `queueDue`) whenever data loads, and a
  background task (~every 15–30 min) refreshes from Turso so changes made
  elsewhere are scheduled too. Tapping one deep-links into the app.
  `remindedAt` etc. are still written so the web server (if it ever runs)
  doesn't push the same thing again.
- **Offline**: reads come from the persisted query cache; writes need the
  network (a toast says so). True offline sync (libSQL embedded replicas
  via `op-sqlite`) is a later, optional task.
- **Desktop-only features are dropped** on the phone: keyboard
  shortcuts / vim keys, the Jarvis side panel, tree drag-and-drop (Edit or
  move… instead, like the web's folder grid), PDF/print of notes (share
  `.md` instead).

### UI (follows the web app's phone layout)

Bottom tab bar = `APPS` (`src/lib/apps.ts`, respecting `HIDDEN_APPS`),
Jarvis field docked above it with the big mic, as on the web's
`MobileDock`. Each tree app = the **folder grid** (`ExplorerPath` style
breadcrumb, folder tiles tinted by `FOLDER_COLORS`, item tiles), search,
long-press menus with the same items and wording, bottom-sheet
dialogs/forms with autosave (`AUTOSAVE_DELAY_MS`) and "Done", red
destructive actions, same toasts ("Deleted “X”", "Couldn't …").
Light/dark follows the system. App name from config (never hardcoded).

### Phases (each ends with an installable APK)

0. **Foundation** — `mobile/` Expo app in the pnpm workspace (excluded from
   the web's tsc/eslint/Docker); Metro aliases + shims; Turso connect screen
   (name, `libsql://` URL, token) with profile switcher; bundled
   migrations; Settings screen (LLM provider/key/model, transcriber,
   reminders on/off); tab shell; **`.github/workflows/android.yml`**:
   on `android-v*` tags or manual run → pnpm install, JDK 17,
   `expo prebuild -p android`, `gradlew assembleRelease`, signed with a
   keystore from secrets (`ANDROID_KEYSTORE_BASE64`, passwords), APK
   attached to a GitHub Release.
1. **Tasks, Notes, Bookmarks** — grid + search, CRUD forms with autosave,
   Tasks' views/Up next/due chips/complete, Notes' markdown preview with
   tickable checkboxes and editor toolbar, Bookmarks' favourites/open
   link, bins, global search (`search.server.ts`), `@` references
   (chips + autocomplete), share target.
2. **Contacts, Passwords, Calendar** — contacts with tel:/mailto:/maps;
   vault unlock (same `vault.ts`, idle lock); month grid with strips
   (`layoutWeeks`), tasks on it, day planner with blocks (`layoutDay`),
   tap/long-press to add/edit (drag later).
3. **Finances, Jarvis, Chat** — amount pad, month report + donut,
   Recurring/Budgets/Savings, To accept, close month, Advice; Jarvis field
   + Chat running `runAgent` on the device with streaming, Undo, voice
   messages (record → transcribe → send), read aloud via `expo-speech`.
4. **Reminders + polish** — local notification scheduler + background
   refresh, deep links, offline cache indicator, app icon/splash from the
   existing `public/icon-*.png`.

### Docs / bookkeeping

- `TASKS.md`: new section "13. Android app" with the phases above as
  tasks; tick each as it lands.
- `CLAUDE.md`: a short "Android app (`mobile/`)" section (shared-code rule:
  no node-only imports in `src/lib`, keep `*.server.ts` free of Node APIs
  beyond the shimmed ones; mobile conventions).
- `README.md`: installing the APK (enable unknown sources, connect a Turso
  DB, API keys); `DEVELOPMENT.md`: building, keystore, release tag.

### One-time thing the user must do

Create the signing keystore once (needs `keytool`: e.g. `winget install
Microsoft.OpenJDK.17`, or `docker run eclipse-temurin:17 keytool …`) and
add it + passwords as GitHub secrets. Keep a backup: losing it means the
next APK can't install over the old one.

## Critical files

- New: `mobile/` (app, `metro.config.js`, `app.config.ts`,
  `src/db/index.ts`, `src/db/migrate.ts`, `src/settings.ts`, shims,
  `app/(tabs)/<app>.tsx`, `components/`, `hooks/<app>/`),
  `scripts/bundle-migrations.ts`, `.github/workflows/android.yml`
- Edited: `pnpm-workspace.yaml`, `tsconfig.json` / `eslint.config.js`
  (exclude `mobile/`), `.dockerignore`, `TASKS.md`, `CLAUDE.md`,
  `README.md`, `DEVELOPMENT.md`
- Possibly small, behaviour-neutral refactors in `src/server/`: inject
  `readSettings` / `fetch` where they're currently hard-wired, so the
  mobile build can swap them without forking files.

## Verification

- Web unaffected: `pnpm typecheck && pnpm lint && pnpm build` at the root.
- Mobile: `pnpm --filter mobile typecheck && lint`; a Node test script
  that runs the bundled migrator against a scratch Turso / local libSQL
  file and compares `__drizzle_migrations` with the web migrator's.
- CI: push an `android-v0.1.0` tag → workflow green → APK on the Release.
- On the phone: install the APK, connect the Turso DB, check the data
  matches the web app, create/edit/delete in each phase's apps and see it
  in the web app (and vice versa), a task reminder fires with the app
  closed, share a link from Chrome into Bookmarks.
