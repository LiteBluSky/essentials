# Essentials

A personal, local-only set of small apps in one: **Bookmarks** (links),
**Notes** (markdown), **Tasks** (to-dos), **Contacts** (people) and **Passwords** (logins, encrypted), each organised into folders and subfolders and shown as
a file tree, plus a **Calendar** (coloured strips over days, and the tasks
due), **Finances** (money in and out, per category, month by month) and an optional **Chat** (ask an LLM about all of it), with a
navbar to switch between them. The display name is
configurable (`VITE_APP_NAME`, default "Essentials", read via `APP_NAME` in
`src/lib/config.ts`) — never hardcode the product name in UI, titles or
storage keys (app names like "Bookmarks"/"Notes" are fine). It runs on the
owner's machine or home server (Windows natively, or Docker on any OS /
NixOS) and serves on `http://localhost:8008`. Notes used to be a separate
project (`../notes`, port 8009); it was merged in here.

Keep it **clean, minimal and to the point**. Each app does one thing with as
little friction as possible. No accounts, no sync, no tags, no
automatic previews / favicon scraping (a link's picture is the user's own or
fetched by pressing Get preview: see Images), no analytics, no rich-text editor. The only
outside calls are opt-in and off until configured (Settings…, or env): the
assistant's LLM (`LLM_API_KEY`), phone reminders via ntfy
(`NTFY_TOPIC`) and a remote database (Turso, Settings → Database; the local
file is the default); apart from those, only what the user asks for leaves the
machine (Get preview, a web picture in a note they open). The app must work exactly as before without them. A new app must
be just as small: something to store, organise and open.

Work is tracked in [`TASKS.md`](./TASKS.md) — read it first, pick the next
unchecked task, and tick it off (`- [x]`) in the same change that completes
it. Add new tasks there rather than doing unplanned work.

## Stack

| Concern       | Choice                                                            |
| ------------- | ----------------------------------------------------------------- |
| Framework     | TanStack Start (React 19, file-based routing, server functions)   |
| Server output | Nitro (node) → `.output/server/index.mjs`                         |
| DB            | SQLite (one file) via `@libsql/client`                            |
| ORM           | Drizzle (`drizzle-orm/libsql`, `drizzle-kit`)                     |
| Data fetching | TanStack Query (SSR-integrated via `router-ssr-query`)            |
| Client state  | zustand (`src/stores/`): UI state that must outlive a route       |
| Forms         | TanStack Form + Zod                                               |
| UI            | shadcn/ui (`base-nova`, **Base UI** engine) + Tailwind v4, lucide |
| Markdown      | `react-markdown` + `remark-gfm` + `remark-breaks`, typography     |
| LLM (opt-in)  | `@anthropic-ai/sdk` (Anthropic) or `fetch` (OpenAI-compatible)    |
| Tooling       | pnpm, ESLint (`@tanstack/eslint-config`), Prettier, TypeScript    |

### UI: always use shadcn components

**Use a shadcn component whenever one fits** — never hand-roll a styled
`div`/`span`/`button` for something shadcn provides. Follow the shadcn skill
(`.claude/skills/shadcn/`) and its rules; the ones that bite most here:

- It's the **Base UI** flavour: custom triggers use `render={<Button />}`
  (not `asChild`); a `Button` rendering an `<a>` needs `nativeButton={false}`;
  `Select` takes an `items` prop and a `{ value: null }` item for "none".
- Check `src/components/ui/` before adding; add with
  `pnpm dlx shadcn@latest add <name>`; read `pnpm dlx shadcn@latest docs <name>`
  when unsure of an API.
- Forms: `FieldGroup` + `Field` + `FieldLabel` + `FieldError`, with
  `data-invalid` on `Field` and `aria-invalid` on the control.
- Icons inside `Button` get `data-icon="inline-start|inline-end"`, no size
  classes. Semantic colour tokens only (`text-muted-foreground`, …), `gap-*`
  not `space-*`, `className` for layout only.
- Tooltips: `Hint` (`components/hint.tsx`: shadcn `Tooltip`, the element
  itself as the trigger, no wrapper; no label = no tooltip; one
  `TooltipProvider` in `__root.tsx`), never a native `title` attribute.
  **Only for what can't be seen**: an icon-only control's name (+ key),
  or the full text of something truncated / not shown (a path, an
  error). Never on a button or chip whose text already says it, and never
  as a preview on content rows (tree items, cards, quick lists).
  An icon-only control still needs its `aria-label` (no hover on touch).
  For a trigger rendered through `render={…}` (a menu / popover trigger),
  wrap the outer trigger.
- Toasts: `toast.add({ title, type })` from `@/components/ui/toast` (Base UI
  toast manager; `<Toaster>` wraps the app in `__root.tsx`).
- `src/components/ui/**` is vendored shadcn source — excluded from ESLint and
  Prettier. Don't edit it for app-specific styling; compose around it.
- **Build pages from the shared parts**, so every app looks and behaves
  alike (don't hand-roll another copy): `AppHeader` + `NewFolderButton` /
  `NewItemButton` / `HeaderButton` (`components/app-header.tsx`),
  `TreeSearch` / `EmptyTree` / `NoMatches` (`components/tree-page.tsx`),
  `MonthSwitcher` (Calendar, Finances), `DeleteConfirm` for things without
  a bin (`components/delete-confirm.tsx`), `AutosaveFooter` for autosaving
  forms, `MenuShortcut` for a menu item's key, `EditPrompt` ("Press e to…"
  / "Tap Edit to…").
- **Two feels, one app.** Desktop (`lg` up) is keyboard-first: key hints
  (`ShortcutKey`, `MenuShortcut`), tooltips, the keyboard-help button.
  Phones (below `lg`) are touch-first: no key hints anywhere (give each
  `ShortcutKey` / `Kbd` `className="max-lg:hidden"`), finger-sized
  targets (the "Touch sizes" block in `styles.css` makes every shadcn
  button, field, menu row and tab big enough below `lg`, and fields 16px so
  iOS doesn't zoom: don't size them one by one), the app's name as a large
  title,
  dialogs as shadcn **drawers** at most 75% of the screen high, so a tap
  above one closes it (import `Dialog` / `DialogContent` & co. from
  `components/responsive-dialog.tsx`, never `ui/dialog`: a `Drawer`
  below `lg`, the usual dialog above), confirmations as bottom sheets
  capped the same (`styles.css`, every `AlertDialogContent`); the app /
  profile switchers keep `ui/dialog`, at the top; the global search is a
  drawer too, a fixed 75% high; a drawer rises above the phone's keyboard
  while it's up, `useKeyboardInset`, and its footer (Done) stays in view
  while the form scrolls; a form that edits something existing doesn't open
  the keyboard: `autoFocus={useFocusFirst(editing)}`; **writing a note is the exception**,
  the whole screen: `DialogContent`'s `full`, see Notes), pressed states (`active:`) since there's no hover, and
  hover-only controls shown on touch (`pointer-coarse:opacity-100`). Controls a
  thumb must reach go to the bottom: `DockActions` (`mobile-dock.tsx`)
  portals them into the dock's first row (above the Jarvis field), e.g.
  `MonthSwitcher`'s ‹ Today › in Calendar and Finances (the header keeps
  the title, `shortLabel` on phones), with Calendar's
  month / day planner toggle next to it (`after`); `NewItemButton` puts
  itself next to the field (`DockNew`). A page that fills the
  screen without scrolling (Calendar) marks its `<main>` `data-fit`: only
  a small gap above the dock (no fade there). A menu or dialog opened from
  a touch by our own code (a hold's timer, a `pointerup`) calls
  `dropTouchClick(target)` (`lib/touch-click.ts`) first, or the click made
  up when the finger lifts closes it again. While the keyboard is up
  `<html>` has `data-keyboard`, `--keyboard` and `--visible-top`
  (`useKeyboardVars`): the dock and the toasts sit right above it.
- Wording, the same in every app: dialog titles "New X" / "Edit X";
  items that open a dialog end with "…"; delete confirms `Delete “X”?`
  with "This can’t be undone." where there's no bin; done toasts name the
  item (`Deleted “X”`, `Moved “X” to the bin`); errors "Couldn't …".
- **Anything that deletes is red**: every button that deletes stored data
  or starts a delete (Delete in a details view, a row's trash, Clear
  history, Stop it, Delete forever, removing a database) is
  `variant="destructive"`, like the confirm's action and the menus'
  `variant="destructive"` Delete items. A ✕ that only clears a field or
  drops an attachment / a form row isn't.

## Apps

Each app is self-contained and namespaced; only the shell is shared.

- **Registry**: `src/lib/apps.ts` (`APPS`: path, name, lucide icon) drives
  the navbar (`src/components/app-nav.tsx`) and app switching
  (`src/hooks/use-app-switch.ts`). `/` redirects to the first app.
- **Per app** (`<app>` = `bookmarks`, `notes`, `tasks`, `contacts`, `passwords`; Chat,
  Calendar and Finances are the exceptions: no folders or tree, see their sections): route `src/routes/<app>.tsx`,
  UI in `src/components/<app>/`, hooks in `src/hooks/<app>/`, pure helpers
  and Zod schemas in `src/lib/<app>/`, server code in
  `src/server/<app>.functions.ts` + `<app>.server.ts`, its own tables, its
  own query key (`['<app>', 'tree']`, `<app>TreeQueryOptions`) and its own
  localStorage keys (`<app>:…`, e.g. `useExpandedFolders('<app>')`).
- **Shared**: `lib/config.ts`, `lib/theme.ts`, `lib/shortcuts.ts`
  (every changeable shortcut: see Keyboard), `components/shortcuts-dialog.tsx`,
  `components/shortcut-key.tsx`, `hooks/use-expanded-folders.ts`,
  `hooks/use-install-app.ts`, `hooks/use-hydrated.ts`,
  `components/swipe-apps.tsx`, `hooks/use-keyboard-inset.ts`,
  `components/theme-toggle.tsx`, the global
  search (`components/global-search.tsx`, `hooks/use-global-search.ts`,
  `lib/global-search.ts`, `server/search.*.ts`), the assistant
  (`components/assistant-box.tsx`, `lib/assistant.ts`,
  `server/assistant*.ts`, `server/agent*.ts`, `server/changes.server.ts`,
  `server/prompts.server.ts`, `server/llm.server.ts`, `hooks/use-undo-run.ts`,
  `hooks/use-dictation.ts`, `components/dictate-button.tsx`,
  `hooks/use-voice-message.ts`, `lib/voice.ts`, `server/transcribe.*.ts`,
  `lib/attachments.ts`, `hooks/use-attachments.ts`,
  `components/attachments.tsx`), the phone grid and folder colours
  (`components/folder-explorer.tsx`, `lib/explorer.ts`,
  `hooks/use-explorer.ts`, `lib/folder-colors.ts`,
  `components/folder-color-picker.tsx`),
  settings
  (`components/settings-dialog.tsx`,
  `lib/settings.ts`, `server/settings.*.ts`), the database switch
  (`components/database-settings.tsx`, `lib/databases.ts`,
  `server/databases.*.ts`, `server/database-copy.server.ts`,
  `components/profile-switcher.tsx`), `ui/`.
- Apps don't import from each other (one exception: Calendar opens a
  task in Tasks' own dialogs, `components/calendar/task-dialog.tsx`, and
  uses Tasks' `useCompleteTask`, `useSetDue`, `DueSubmenu` and
  `dueOn` / `taskTone` for its task strips). The tree code (keyboard hook, DnD,
  folder form/select) is duplicated per app on purpose for now (see
  TASKS.md); keep the copies behaving alike.
- **Adding an app**: route + `APPS` entry + its namespaced files + tables
  prefixed with the app name; render `<AppHeader>` (the navbar, its search
  button, help, theme and profile; Alt+H / Alt+L reach it on their own)
  with its own actions and ⋮ menu; call `useGlobalSearch`,
  render `<GlobalSearch>`, and add its folders
  and items to `search.server.ts`; render `<AssistantBox>` under the header
  and prefetch `assistantEnabledQueryOptions` and `databasesQueryOptions`
  (the footer's; without it the page hydrates wrong) in its loader; add its page to
  `PAGES` in `public/sw.js` (bump the cache name).

## One app, not pages

Switching apps must feel like moving within one app: nothing resets, nothing
waits on the server. **State that should outlive a page lives in a zustand
store in `src/stores/`**, never only in a route component's `useState`:

- `stores/jarvis.ts` (`useJarvis`): the panel (open, conversation), each
  Jarvis box's draft (`useDraft(key)`: `field`, `panel`, `chat:<id|new>`;
  text, files via `useAttachments(key)`, web search) and the requests on
  their way. `sendChat({ slot, … })` runs a chat message outside React and
  streams it into `runs[slot].pending`, so leaving the page doesn't drop it;
  a failed / stopped one goes back into its draft. The Ask field's request
  is `ask`. Panel state + draft text persist (localStorage `jarvis`).
- `stores/ui.ts` (`useUi`): each tree's search (`useTreeQuery(app)`), the
  folder each phone grid shows (`explorerFolders`), the Calendar's month, its profile scope (persisted, localStorage `ui`).
- Both persist with `skipHydration` and are rehydrated in `AppShell`
  (`__root.tsx`), so the first client render matches the server's.
- The Jarvis panel (`AssistantSidebar`, `xl` up) and the phones' floating
  Ask field (`PhoneAssistant`, below `lg`) are mounted **once in
  `__root.tsx`** (not on Chat), never per page, so switching apps doesn't
  redraw them (no flicker); pages render `AssistantBox`, which is only the
  in-page field from `lg` to `xl`.
- `useAppTransitions` (`hooks/use-app-switch.ts`, in `AppShell`) preloads
  every app's route + data once the page is idle. No animations besides
  the existing Alt+H / Alt+L / swipe slide (see Keyboard).

## Data model (`src/db/schema.ts`)

One SQLite file holds every app. Bookmark tables keep their original names.

- `folders` (bookmark folders) / `note_folders` — `id`, `name`, `parentId`
  (self-reference, `null` = root), `color` (a key of `FOLDER_COLORS` in
  `src/lib/folder-colors.ts`, null = none), `position`, timestamps. Deleting a folder
  cascades to its subfolders and items. Same shape, so one `Folder` type.
- `links` — `id`, `title`, `url`, `description?`, `folderId` (`null` =
  root), `position`, `favoritePosition?` (set = favourite; orders the
  favourites), `image?` (its picture: an id in `images`; `links_bin` too),
  timestamps.
- `images` — pictures in notes and on links: `id` (SHA-256 of `data`, so the
  same picture is one row and keeps its address in every database), `type`,
  `size`, `data` (BLOB), `createdAt`. See Images. Never selected with the
  trees; copied apart by Copy (`copyImages`), not in `TABLES`.
- `notes` — `id`, `title` (`''` = untitled: lists show a snippet of the
  body via `noteLabel`), `body` (markdown), `folderId`, `position`,
  `viewCount` + `openedAt` (bumped by `viewNote` when a note's preview
  opens; drive "Recent" / "Most viewed"), timestamps. Recording a view or
  reordering keeps `updatedAt` (it means "edited").
- `task_folders` (same shape) / `tasks` — `id`, `title`, `description` (plain
  text, `''` = none), `folderId`, `position`, `completedAt?` (set = done),
  `dueAt?` (due date + time; drives the colour, the calendar and the
  reminder), `remindMinutes?` (minutes before `dueAt` to remind; 0 = at
  the due time, the default; null = no reminder), `remindedAt?` (set once
  the reminder was pushed; cleared when `dueAt` or `remindMinutes`
  changes), timestamps. Without `dueAt`, `createdAt` drives the
  colour and calendar day. A completed task is deleted for good
  `COMPLETED_TTL_DAYS` (7) after its `completedAt` (`purgeCompleted`,
  lazily whenever the tree loads); open tasks are never removed.
- `assistant_changes` — every change the assistant made, grouped by
  `runId` (one Tell me request / chat turn): `app`, `target` (`item` |
  `folder`), `op` (`create` | `update` | `delete`), `itemId`, `label`,
  `before` (JSON: the row before an update; every row a delete removed,
  folders parents-first), `binIds` (Bin rows a delete made), `undoneAt`.
  `assistant_log.runId` and `chat_messages.runId` point at it.
- `contact_folders` (same shape) / `contacts` — `id`, `name`, `phone`,
  `email`, `address`, `knownFrom` (where the owner knows them from),
  `birthday` (`MM-DD`, or `YYYY-MM-DD` with the year; helpers in
  `src/lib/contacts/birthday.ts`), `description` (free-text context; every
  optional field is `''` when unset), `birthdayRemindedYear` (the year its
  birthday was last pushed; cleared when the birthday changes),
  `folderId`, `position`, timestamps.
- `chat_conversations` (`title` = start of the first message, `pinnedAt`
  (set = pinned: listed first, never expires), timestamps) /
  `chat_messages` — `conversationId`, `role` (`user` | `assistant`),
  `content` (markdown; `''` for a user's files-only message), `attachments`
  (JSON names + kinds of the files sent with a user's message; the files
  aren't kept), `actions` (JSON: what the turn created / found),
  `error` (a failed turn; content is the error), `createdAt`. Deleting a
  conversation deletes its messages explicitly. A conversation idle for
  `CHAT_TTL_DAYS` (7; by `updatedAt`, i.e. its last turn) is deleted with
  its messages (`purgeOldConversations`, lazily whenever the list loads),
  unless pinned. Pinning keeps `updatedAt`.
- `password_folders` (same shape) / `passwords` — `name`, `username`, `url`
  (plain text: the tree and the search show them), `secret` (the password
  and notes as JSON, **sealed in the browser**: base64 of nonce +
  AES-256-GCM ciphertext; the server never sees them in clear),
  `folderId`, `position`, timestamps. `password_vault` — one row (id 1)
  once a master password is set: `salt`, `kdf` (scrypt parameters, JSON),
  `check` (a known text sealed with the key, to tell a wrong master
  password). In `TABLES` (Copy), so the key check travels with them.
- `calendar_events` — the Calendar's strips: `title` (`''` = none),
  `color` (a key of `CALENDAR_COLORS` in `src/lib/calendar/colors.ts`),
  `startDay` / `endDay` (inclusive local days as `YYYY-MM-DD` text: no
  times, no timezone), `remindedDay` (the `startDay` its day-before
  reminder was pushed for; moving the strip re-arms it), timestamps. No
  folders, no bin.
- `calendar_blocks` — the day planner's **time blocks** (time set aside
  on one day: "Deep work 09:00–11:00"; nothing to tick off): `title`,
  `color` (as strips), `day` (local `YYYY-MM-DD`), `startMinute` /
  `endMinute` (minutes from local midnight, 0–1440, start < end; no
  timezone), `remindMinutes` (push this long before it starts; 0 = when
  it starts, the default; null = none), `remindedFor` (`remindKey`: the
  day + start + reminder it was pushed for, so moving it or changing the
  reminder re-arms it), timestamps. In `TABLES`. This profile's
  only (not in the "every profile" view).
- `finance_entries` — money in / out (`kind` `expense` | `income`),
  `cents` (whole cents, > 0), `currency` (`CURRENCIES`, default `EUR`; never
  converted), `title` (`''` = none), `category` (a key of `CATEGORIES` in
  `src/lib/finances/categories.ts`; `uncategorized` by default), `day`
  (local `YYYY-MM-DD`), `subscriptionId` (set on a subscription's charge),
  `savingId` (set on money put into / taken out of a savings account:
  editing or deleting the entry moves the account's balance to match),
  timestamps. Only rows of months not closed yet exist: see `finance_months`.
- `finance_categories` — the user's **own categories** (`kind`, `name`,
  timestamps), next to the fixed `CATEGORIES`. Stored on rows as `c<id>`
  (`customKey`); colour from the id (`customCategories`). Every helper in
  `lib/finances/categories.ts` (`category`, `categoriesFor`,
  `pickableCategories`, `budgetCategories`, `fitsKind`) takes them as a
  `custom` argument (browser: `useCategories()`, from the Finances data;
  server: `listCustomCategories()`), never global state (profiles switch
  per request). Schemas take any `categoryKey`; the server keeps only one
  that exists for the kind (`knownCategory`, else uncategorized). A name
  already taken (any case, per kind) reuses that one (`insertCategory`).
  Deleting one (Budgets tab → Your categories, `removeCategory`; not
  Jarvis) makes what used it uncategorized (closed months' totals merged
  into their uncategorized line) and drops its budget. In `TABLES`.
- `finance_months` — a closed month's report: `month` (`YYYY-MM`), `kind`,
  `category`, `currency` (the primary key together), `cents`, `count`.
  The user closes each past month (`closeMonth`,
  `finances-months.server.ts`): its entries are folded in and deleted.
- `finance_subscriptions` — **recurring** expenses and income ("Recurring"
  in the UI): `kind` (`expense` | `income`), `name`, `cents`, `currency`,
  `category` (default `subscriptions`), and a schedule like Actual
  Budget's (`src/lib/finances/schedule.ts`, pure): `every` (`day` |
  `week` | `month` | `year`) × `interval`, from `startDay`; `patterns`
  (JSON, monthly only: `day` 1–31 / -1 last, `weekday` nth, `workday` nth;
  none = the start's day), `weekend` (`before` / `after` moves a weekend
  day to Friday / Monday), `endDay` or `endAfter` (times);
  `chargedDay` (the last one queued), timestamps. Never added on its own:
  each day that falls due is queued in `finance_pending` (`queueDue`, by
  `loadFinances` and the reminder tick) for the user to accept. Switching
  an existing one's kind also fixes the entries / pending charges it
  made. Deleting one keeps its entries and drops what still waits.
- `finance_pending` — a recurring charge that fell due, waiting: a copy of
  it that day (`subscriptionId`, `kind`, `cents`, `currency`, `title`,
  `category`, `day`; unique per subscription + day), `notifiedAt` (pushed),
  timestamps. Accept = an entry on its day, Skip = deleted
  (`finances-due.server.ts`). Not counted anywhere until accepted.
- `finance_budgets` — optional monthly budget per expense `category`
  (primary key), `cents` in euros, `alertedMonth` / `alertedLevel` (the
  last budget alert pushed: month + 80 / 100).
- `finance_savings` — **savings accounts** (money kept apart from the
  wallet; no month, never reset): `name`, `cents` (an optional goal to
  reach; null = none), `savedCents` (what's in it now), `currency`,
  timestamps. Money moves through entries (`moveSaving` in
  `finances.server.ts`): putting it in is an expense in `TO_SAVINGS`
  ("Savings"), taking it out income in `FROM_SAVINGS` ("From savings"),
  both with `savingId`, so it counts in the month (Left drops). The
  balance typed in the form (starting amount, a correction) isn't an
  entry. Deleting an account leaves its money spent and its entries'
  `savingId` (ids aren't reused, so Undo relinks them).
- `assistant_log` — one row per "Tell me…" request or chat turn (`source`
  `tell` | `chat`; `finances` for Finances' own AI calls): `text`, `provider`,
  `model`, `ok`, `result` (one line per item done, or the error),
  `inputTokens` / `outputTokens`, `costUsd` (null when unknown),
  `durationMs`, `createdAt`. Kept until cleared from the history dialog.
- `settings` — `key` (primary key, one of `SETTINGS` in
  `src/lib/settings.ts`), `value`, `updatedAt`. Edited in the Settings
  dialog; read on the server with `readSettings()` (`settings.server.ts`),
  where a missing row falls back to the env var of the same name. Also
  holds `ACTIVE_DATABASE` (not in `SETTINGS`): the remote database in use.
- `databases` — remote libSQL databases (Turso / sqld) the data can be
  switched to: `name`, `url`, `authToken` (`''` = none; write-only, the
  browser sees its last 4 characters), timestamps. Like `settings`, only
  ever read from the local file (migrations create both everywhere).
- `links_bin` / `notes_bin` — the **bin**: a copy of each deleted link /
  note (also those inside a deleted folder; folders themselves aren't
  kept) with its `folderId`, `folderPath` (display only) and `deletedAt`.
  Kept for a day (`BIN_TTL_MS` in `src/lib/bin.ts`), purged lazily when a
  bin is read or added to. Restoring re-inserts it at the end of its folder
  (top level if that's gone), keeping its dates (and note views); a link
  comes back without its favourite. The ⋮ menu's "Bin" opens it
  (`src/components/<app>/bin.tsx` → shared `components/bin-dialog.tsx`;
  query key `['<app>', 'bin']`). Tasks and Contacts have no bin.
- `position` orders siblings within the same parent (folders and items are
  ordered separately; folders render before items, like a file explorer).
- `notes.server.ts` imports `noteFolders as folders`, so its queries read
  like the bookmark ones.

The dataset is small (one person's data), so each app loads **all its
folders and items (note bodies included) in one server function** and
builds the tree client-side. Don't add pagination or per-folder lazy loading
unless it's actually slow.

## Architecture conventions

- **Server functions**: `src/server/<app>.functions.ts` holds the
  `createServerFn` RPCs + `<app>TreeQueryOptions` (safe to import
  anywhere); `src/server/<app>.server.ts` holds the Drizzle queries
  (server-only — import it only from `*.functions.ts`). Never import `@/db` from a component.
- Moving a folder is guarded server-side against cycles (into itself or a
  descendant); the folder picker also hides those options.
- Use `.validator(zodSchema)` on server functions — **not** the deprecated
  `.inputValidator()` (verified deprecated in the installed version).
- **Zod schemas are shared**: define them once in `src/lib/<app>/schemas.ts` and
  use the same schema for the TanStack Form validator and the server-function
  validator.
- **Query keys / options** live next to the server functions as
  `queryOptions(...)` factories (e.g. `bookmarksTreeQueryOptions`). Routes prefetch
  with `context.queryClient.ensureQueryData(...)` in `loader`; components
  read with `useSuspenseQuery`. Mutations invalidate the tree query.
- A route's `loader` must come **before** `component`/`head` in the options
  object or `Route.useLoaderData()` types collapse.
- Tree helpers (`buildTree`, `filterTree`, `flattenFolders`) are pure
  functions in `src/lib/<app>/tree.ts` (notes adds `quickNotes`,
  `noteSnippet`, `noteLabel`). Note textarea editing helpers (list
  continuation, wrap, indent, task toggling) are pure functions in
  `src/lib/notes/markdown-edit.ts`, applied with `execCommand` so native
  undo keeps working.
- In `beforeLoad`/loaders, always `throw redirect(...)`, never call it bare.
- Imports: `@/…` alias for `src/` (tsconfig `paths`, resolved by Vite via
  `tsconfigPaths`). Files run outside Vite (e.g.
  `drizzle.config.ts`) must use relative imports.
- SQLite: `src/db/index.ts` opens `DATABASE_PATH` (default
  `data/essentials.db`, created if missing) and runs the `drizzle/`
  migrations on startup — no manual DB step on deploy. Schema change: edit
  `schema.ts`, `pnpm db:generate`, commit the migration.
- **Two handles**: `localDb` is always the local file and holds only
  `settings` + `databases` (use it for those, and nothing else). `db` is the
  data, in the database in use: a `Proxy` forwarding to the current
  connection, so Settings → Database can switch it at runtime
  (`setActive`; `connectRemote` checks a remote answers and migrates it
  first). On start the saved choice (`ACTIVE_DATABASE`) is reconnected; if
  it's unreachable the server falls back to the local file and Settings
  shows why (`startupError`). Never keep a builder or prepared statement
  from `db` across requests.
- The running server locks `.output`'s native libsql binary, so
  `pnpm build` fails with `EPERM` while it's up: run `scripts/stop.ps1`
  first, then `install-startup.ps1` after.
- Don't rely on foreign-key cascades: SQLite needs a per-connection pragma
  that libsql doesn't keep, so each `removeFolder` deletes descendants itself.
  Keep deletes of anything with children explicit like that.
- Name/title tie-breaks sort `collate nocase` (case-insensitive).
- No auth. The server listens on all interfaces, so it's reachable from the
  LAN. This is deliberate (the owner accepted it); don't change it
  unasked.

## UI

Each app is one page laid out the same way: header (`AppHeader`: the **app navbar** on
the left — an icon per app, its name in a tooltip, the current one
highlighted — then New
folder, New <item>, and a `ButtonGroup` of global search, the ⋮
import/export menu, shortcuts help, theme menu and the profile switcher
(user icon, `ProfileButton`); on phones (below `lg` (1024px; phones, a Z Fold opened, tablets upright), every app) the
header is one row: the app's name as a large `h1` on the left (Calendar:
the month, short) and the buttons on the right (every page has the same
space above it: `pt-8`, Calendar and Chat included; no app select: the apps
are in the bottom dock, see Navbar). New folder (and Chat's New chat) are icon-only
(`ICON_ON_PHONES`, label in `aria-label`)); New <item> (Finances' Add too) is
a + icon at every width, its name and key in a `Hint`; on phones it's in
the dock, right of the Jarvis field, and the keyboard-help button is
hidden), the app's quick list, search box, then the tree. Folders are
`Collapsible` rows (expanded state persisted in localStorage per app), each
row has a hover `DropdownMenu`, and the same actions on **right click /
long press** (on touch, in the trees: hold still and let go; see Drag and drop): `RowContextMenu`
(`components/row-context-menu.tsx`, shadcn `context-menu`) wraps the row
element and reuses the hover menu's items (`NoteMenuItems`,
`LinkMenuItems`, `TaskMenuItems`, `ContactMenuItems`; the dropdown and the
context menu share Base UI's menu parts), in the trees and the quick
lists. Every item menu has the same groups: Open (Bookmarks: Open link)
and Edit or move… | its own actions (copy, favourite, complete) | Move up /
down | Delete, each with its key on desktop (`MenuShortcut`); the hover ⋮
button shows on touch screens. Create/edit happens in a `Dialog`, delete
confirms in an `AlertDialog`. **Forms save as you type** (no Save
button): `useAutosave` (`hooks/use-autosave.ts`) saves the values once
typing pauses (`AUTOSAVE_DELAY_MS`, 500 ms), creating a new item on its
first valid save and updating it after, one save at a time; anything
still waiting is saved when the dialog closes (Esc, outside click).
`AutosaveFooter` (`components/autosave-status.tsx`): `AutosaveStatus` at the footer's left
says so ("Saving…" with a spinner, "Saved" with a check, or why it can't
save yet: "Needs a …"), next to a **Done** button (= save now and close; Enter /
Ctrl+Enter too, its hint on desktop), in one row at every width. Item and folder forms in every tree app and Calendar's
strip dialog work this way; Finances and Settings keep their buttons. Theme: Light/Dark/System dropdown
(`src/lib/theme.ts`, shared by all apps; an inline head script applies it
before first paint, and sets `theme-color` to match, so a phone's status
bar follows the theme). Page titles are `<App> · ${APP_NAME}`.

**Folder grid** (the default at every width; Bookmarks, Notes, Tasks'
folders view, Contacts, Passwords): instead of the tree, one folder at a
time as a grid of tiles. On desktop a Grid / Tree toggle by the search box
(`FolderLayoutToggle`, `folderLayout` in `stores/ui.ts`, persisted; `v`,
`folders.layout`, its own scope since Tasks' `v` is folders / one list:
there it's `keys={false}`) brings the tree back; phones always grid. `useFolderGrid()` gives the wrapper
classes, `usesGrid()` replaces "is a phone" (`restoreFolder`, `newIn`,
`reveal`); the trees' `a` creates in the folder shown, like a phone's file manager (`components/folder-explorer.tsx`:
`ExplorerPath`, `FolderTile`, `ItemTile`; each app's
`components/<app>/<x>-explorer.tsx` fills it with its own tiles and its
tree's menus, `FolderMenuItems` / `<Item>MenuItems`, on a long press /
right click; Tasks keeps its cards (`TaskList`) under the folder tiles).
Folder tiles are tinted with the folder's **colour** (`folderTileClass`;
the tree's folder icon uses `folderIconClass`; picked in every folder form
with `FolderColorPicker`, and set by Jarvis through `update_folder`). The folder shown is in the URL, `?folder=<id>`
(`folderSearch` in each route's `validateSearch`; a missing / gone one =
top level): a tap opens it as a new history entry, so the phone's back
button goes up, and the path above the grid (back button + `Breadcrumb`)
goes up too, back in history when that's where the page came from
(`explorerFrom` in the history state), else in its place (`useExplorer`).
Going into a folder focuses its first tile, going back up the folder just left (`useTileFocus`). It's remembered per app (`explorerFolders`, this visit) and reopened when
the app is entered again on a phone (`restoreFolder` in `beforeLoad`, only
for `cause: 'enter'`). The header's New folder / New <item> create in the
folder shown (`newIn()`, phones only); the quick lists (Favourites,
Recent, Up next) hide inside a folder. Searching (and Tasks' day filter) shows the **tree**
instead, filtered, at every width (`treeClass` / `showGrid` in
`useFolderGrid`): the matching folders and everything inside them, from
the top level, whatever folder the grid was in; clearing it (`q`, Esc)
brings the grid back; the global search's folder pick opens it in the
grid (`revealFolder`). Both the tree and the grid are rendered and CSS
picks one (`max-lg:hidden` / `lg:hidden`), so the server render is right
at every width. No drag and drop or cut / paste in the grid: Edit or move.

**Footer** (`components/app-footer.tsx`, every app but Calendar, last in
its `<main>`): the database in use on the left (Local, or the remote's
name; its URL / the local path as a tooltip; `databasesQueryOptions`,
prefetched by each app's loader) and the running version on the right
(`APP_VERSION` in `lib/config.ts`: package.json's version, injected by
Vite's `define` as `__APP_VERSION__`).

**Apps per profile** (Settings → Apps, `components/apps-settings.tsx`):
each profile can hide apps (`HIDDEN_APPS` in `profile_settings`, a
key/value table in the profile's own database, unlike `settings`; in
`TABLES`, so Copy carries it). `useVisibleApps()`
(`hooks/use-visible-apps.ts`, `hiddenAppsQueryOptions` prefetched by the
root route's loader) feeds the navbar, `PhoneNav`, the app switcher,
Alt+H / Alt+L, the swipe and the global search's groups; `/` redirects
to the first shown app. A hidden app's URL still opens. At least one app
stays shown.

**Recents** (`stores/recents.ts`, localStorage `recents`, per profile):
an item's details opening (`useRecordView` in each `editor-dialogs.tsx`),
a link opened (`useRecordLink`) or any global search pick is recorded with
its name and path; the global search lists the latest `RECENT_LIMIT` (8)
as "Recent" first while its box is empty. `mt-auto` keeps it at the bottom,
so the page's `<main>` is `min-h-dvh` (Chat: `h-dvh`). On phones it's
at the very bottom of the `MobileDock` instead (under the field and the apps)
(`AppFooter inDock`; styles.css hides the page's own), so it's always in
view (Calendar too).

**Installable app (PWA)**: the manifest is a server route
(`src/routes/manifest[.]webmanifest.ts`, so the name follows
`VITE_APP_NAME`); icons are in `public/` (`icon-192/512.png`,
`icon-maskable-512.png`, `apple-touch-icon.png`, generated from the same
bookmark glyph as `favicon.svg` — keep it; all **inverted**: a light glyph on
black, and the manifest's `background_color` / `theme_color` are the dark
theme's `#0a0a0a`, so the launch screen is always dark). `public/sw.js` is cache-first for
hashed `/assets/*` and network-first (falling back to cache) for everything
else, precaching each app's page (`PAGES`) and never caching redirects, so
the last-loaded pages open offline, read-only. It's registered in
production builds only (`registerServiceWorker` in
`src/hooks/use-install-app.ts`). The ⋮ menu's "Install app…" uses
`beforeinstallprompt` where offered, else shows how (iOS: Share → Add to
Home Screen). Install and the SW need a secure origin (https or localhost) —
plain http on the LAN works as a website only. Bump the cache name in
`sw.js` if its strategy or `PAGES` change. **Share target** (Android):
the manifest's `share_target` (GET) opens `/share?title=&text=&url=`
(`routes/share.tsx`, no page), which `parseShare` (`lib/share.ts`) turns
into a link (a `url`, else the first URL in `text`, as Chrome sends it)
or a note, then redirects to `/bookmarks?share=…` / `/notes?share=…`.
That page opens New link / New note with it as the editor state's
`draft` (filled in, `useAutosave`'s `unsaved`, so it's created without
typing; in the folder shown, `newIn()`) and drops `share` from the URL.

**Drag and drop** (`src/components/<app>/tree-dnd.tsx`) is native HTML5
DnD, no library. Folders and items are ordered separately (folders always
first), so a folder drops before/after a folder or inside a folder; an item
drops before/after an item or inside a folder; a dashed zone at the bottom
moves to the top level. `resolveMove` turns a drop into
`{ kind, id, parentId, index }` (or null for invalid/no-op); the move server
fn rewrites sibling positions in a transaction and `useMoveBookmark` /
`useMoveItem` applies it optimistically. Disabled while searching.
**Touch screens** (no native drag and drop; rows are `draggable` only
for a mouse press): **hold and drag**, no grip. Holding a row still
`HOLD_MS` (400 ms; `useHoldToDrag` in `hooks/use-hold-to-drag.ts`, its
props spread into `rowProps`) grabs it (a short vibration, the row
dimmed); moving first scrolls as usual. Then the finger drags it; letting
go without moving (`HOLD_SLOP`) opens the row's menu instead
(`openRowMenu`: the hook replaces Base UI's own long press via
`preventBaseUIHandler` and ignores the browser's long-press
`contextmenu`). While grabbed the page doesn't scroll (non-passive
`touchmove`) and the app swipe waits (`isHoldDragging`). It drags
over pointer events: the row under it is found with `elementFromPoint`
via its `data-dnd-key` (targets registered by key), then the same zones,
`resolveMove` and move as the mouse (`hoverAt` / `dropAt`, shared); a
`Badge` with the item's name follows the finger and the page scrolls
near its top / bottom (`SCROLL_EDGE`).

**Global search** (`z`, or the search button first in the header's button
group, on every app): a `Command` dialog listing every app's folders and
items, grouped by app (`src/components/global-search.tsx`). It doesn't load
the trees: each (debounced) search calls `globalSearch`
(`src/server/search.functions.ts` / `search.server.ts`, shared by all apps),
which returns at most `SEARCH_LIMIT` (20) folders and 20 items per app, with
their folder paths (no note bodies). Every search word must appear in the
name or the item's other text (URL + description, note body, task
description), typos forgiven; fewest typos rank first, then name
matches, then the latest edited — which is also what an empty search
lists. It loads each app's rows and ranks them in JS (`best` in
`search.server.ts`; SQL can't forgive a typo, and the data is small).
**Every search box is fuzzy and ignores case and accents** ("cancion"
finds "Canción", "dentst" "Dentist", "bokmarks" "Bookmarks"): split the
query with `searchWords` and match with `matchesAll` / `matchWords`
(`src/lib/fold.ts`: a word matches text containing it, or a word in it
starting a typo or two away — swapped letters count as one; none under 4
letters, one up to 6, two from 7), and give a self-filtering `Command`
`filter={foldFilter}` (cmdk's own fuzzy score, then typo matches below). **Ctrl+Enter** on an item (or its
row's @ button; with Jarvis on, not folders / passwords) mentions it in
Jarvis instead: its `@reference` goes into the prompt on screen
(`mentionInJarvis` in `lib/jarvis-mention.ts`: the field / Chat's box via
`useMentionTarget`, the closed panel opens itself via `useMentionOpener`),
else a new chat in Chat takes it on mount. Picking a link opens it
in a new tab; anything else is stored with `requestOpen`
(`src/lib/global-search.ts`) once the dialog has closed, then the app is
navigated to and its page's `useGlobalSearch` takes it: an item opens (note
preview / task details), a folder is revealed (search cleared, folder +
ancestors expanded, row focused; Tasks also switches to the folders view).
The app's own search box (`Ctrl+K`, `/`) still filters just its tree.

### Images (notes and links)

Pictures live **in the database**, compressed (`lib/images.ts`,
`server/images.server.ts`). The browser shrinks them (1600 px, WebP from
quality 0.8 down until ≤ 300 KB; JPEG where a canvas can't write WebP
(Safari); a GIF ≤ 1 MB as is), which also drops EXIF, and posts the bytes
to `/api/images` (type sniffed, never SVG; 2 MB cap), which answers with
the id. The original is never kept. `/api/images/<id>` serves it (immutable;
cache-first in `sw.js`). `useImageUpload` runs uploads for a form;
`settled()` makes Done wait for them.

- **Notes**: the toolbar's Image button (last in Ctrl+M's formats), a paste
  or a drop puts `![name](/api/images/<id>)` at the caret. Pasting a picture's
  web address puts `![](address)`: shown from the site, not stored.
  `NoteImage` renders both (a click = full size). Searching skips the ids
  (`withoutImageUrls`). Downloads carry the pictures: `.md` as `data:`
  addresses, PDF as JPEG (pdfmake has no WebP); Print waits for them.
- **Jarvis**: `fetch_link_previews` (see Assistant) does Get preview for
  saved links. No browser there to compress: the site's picture is stored
  as it is, at most `MAX_STORED_BYTES` (2 MB).
- **Links**: `LinkImageField` in the form (choose, paste, drop, ✕) and **Get
  preview** (`fetchLinkPreview` → `readLinkPreview` in
  `web-page.server.ts`: the page's title / description into empty fields and
  its `og:image`; public addresses only). Never fetched unless pressed. Shown
  on the grid tile and in the link's preview (`LinkView`; menu → Preview…,
  `i`, on a hovered / focused tile too).
- **Unused ones** are deleted by `purgeImages` (after an upload, and with the
  bins' purges) once a day old and in no note, link, bin or undoable assistant
  change of the last 7 days. Anything new that can show a stored picture must
  be added there, or its pictures get deleted.
- **Across profiles**: `insertNote` / `editNote` / `insertLink` / `editLink`
  call `ensureImages`, which fetches a missing picture from the profile that
  has it. Exports carry an optional `images` map (id → `data:` address),
  uploaded again on import.

### Bookmarks (`/bookmarks`)

Links open in a new tab; the row menu has new link/subfolder here,
preview, edit/move, copy URL, favourite, move up/down, delete.

**Favourites**: at most 9 (`MAX_FAVORITES`, enforced server-side in
`setFavorite`). Listed above the search (`favorites-list.tsx`), each row
with the same hover menu as in the tree (`LinkMenu`); toggled from the link's row menu or `F`
(`src/hooks/bookmarks/use-favorite.ts`, optimistic). On phones they're a
grid of buttons (2 columns, 3 from `sm`), names only, the menu on a long
press.

**Import/export** (`src/components/bookmarks/import-export-menu.tsx`): JSON
file `{ format: 1, folders: [{ name, folders, links }], links: [{ title, url,
description?, favorite?, image? }], images? }` — nested, no ids; `favorite` is the 1–9 rank. Export is built client-side
(`toBookmarksFile` in `src/lib/bookmarks/tree.ts`); import is validated by
`bookmarksFile` (client and server) and **appended** after the existing
top-level items in one transaction — it never replaces or dedupes.
Imported favourites go after the existing ones; any past the 9th are
imported as plain links.

### Notes (`/notes`)

Markdown notes. The row menu has new note/subfolder here, open, edit/move,
copy text, move up/down, delete.

**Notes open in a dialog** (`editor-dialogs.tsx`; `EditorState` in
`editor.ts`), never a separate page:

- `mode: 'view'` — the preview: folder path + edited date, the title large,
  a gap, then the rendered markdown (the only part that scrolls,
  `data-note-scroll`: the header and buttons stay put; a code block
  scrolls inside its own box, `.markdown pre`, both ways, with a copy
  button at its top right: `CodeBlock`, shown on hover / focus, always on
  touch, not printed) (`markdown.tsx`, `.markdown` styles in
  `styles.css`). Task boxes are clickable: `toggleTaskAt` flips `[ ]`/`[x]`
  at the list item's source offset and saves optimistically. Reads the note
  live from the tree query by id. `j`/`k` scroll, `e` edits, `d` deletes. The Download
  menu saves it as `.md` (title as a `# ` heading, then the body) or `.pdf`,
  named after the note (`src/lib/notes/note-file.ts`). The PDF is built in
  the browser with pdfmake (lazy-loaded on first use by
  `components/notes/note-download.ts`): the markdown is parsed to mdast
  (same GFM + line breaks as the preview) and mapped to a pdfmake document —
  real text, Roboto + Courier for code, A4, light. Images become links.
  Its "Print…" / Ctrl+P prints just the note via the browser
  (`note-print.tsx`: a print-only portal, always light, page titled after
  the note so it's the default file name).
- `mode: 'edit'` **on phones** (`usePhone` in `note-form.tsx`) fills the
  screen, down to the keyboard (`full` on the responsive `DialogContent`:
  top / bottom from the visual viewport, no swipe to close, no 75% cap): a
  top bar (back = save and close, the folder, the saved icon, Done = the
  preview), title and text without boxes, and the toolbar as one
  sideways-scrolling row right above the keyboard, lists first. Only the
  textarea scrolls; the bars never move. When the keyboard shrinks it, the
  caret's line is kept in view (`revealCaret`, `lib/caret.ts`). The
  phone's back button saves and closes (`useBlocker`). A new note focuses
  the title; an existing one opens without the keyboard.
- `mode: 'edit'` on desktop — `note-form.tsx`, the bookmarks link form scaled up
  (`sm:max-w-3xl`): Title (optional, focused first; Enter moves to the note) + Folder, a formatting toolbar and a
  monospace textarea. Enter continues lists/checklists (Enter on an empty
  item ends the list), Tab/Shift+Tab indent, Ctrl+B/I/K bold/italic/link,
  Ctrl+Enter or Ctrl+S (or Done) shows the preview. **Ctrl+M** is a format
  mode over the toolbar (`FORMATS`): `h`/`l` (←/→) move the highlight
  (wrapping), `0`/`$` first/last, Enter/Space applies it to the caret's line
  (inline styles wrap the line's text after any list/quote/heading marker,
  via `lineContent`; a selection is used as is), Esc/Ctrl+M cancels without
  closing the dialog. Other keys are swallowed while it's on; it reopens on
  the last format used. It's
  saved as it's typed (`useAutosave`); **Esc / clicking outside** saves
  what's left and closes. A blank new note is simply not created (one
  emptied again after it was created is deleted on Done).

**Recent / Most viewed** (`quick-notes.tsx`, `quickNotes` in `src/lib/notes/tree.ts`):
4 most recently opened notes (keys `1`–`4`), then the 4 most opened ones not
already in Recent (`5`–`8`). Each row shows the title or a snippet, with the
same hover menu as the tree (`NoteMenu`). Below `sm` they're two tabs, one
list at a time (`quickNotes` in `stores/ui.ts`). Opening a preview anywhere goes
through `openEditor` in `routes/notes.tsx`, which records the view; a new note
starts with one view.

**Import/export** (`src/components/notes/import-export-menu.tsx`, the ⋮ menu): JSON file
`{ format: 1, folders: [{ name, folders, notes }], notes: [{ title?, body }], images? }`
— nested, no ids, no view counts. Export is built client-side
(`toNotesFile` in `src/lib/notes/tree.ts`); import is validated by `notesFile`
(client and server) and **appended** after the existing top-level items in
one transaction — it never replaces or dedupes.

### Tasks (`/tasks`)

A to-do list. The row menu has open, complete/reopen, edit/move, move up/down
(folders view only), delete; folder rows as in Notes.

- **No dated folders**: a task with no folder picked goes to the top level;
  folders need a name. A task's calendar day is `taskDay` = `dueAt ??
createdAt`.
- **Colours** (`taskTone` in `src/lib/tasks/tree.ts`, tokens `--warning` /
  `--success` in `styles.css` next to `--destructive`): green when done.
  With a due date: red once past it, yellow on its day. Without: red after
  3 days open, yellow after 1 (calendar days in the browser's timezone, so
  yesterday's task is "1 day"). Shown on the checkbox and the label next to
  the title (`TaskAge`: `dueLabel` ("tomorrow 09:00", "Fri 15:00") for open
  due tasks, else the age). The server can't know the timezone, so open
  tasks' labels render only after hydration (`useHydrated`); they update on
  the next re-render (e.g. a refetch), with no timer.
- **Views** (`useTaskView`, stored in `tasks:view`): open / completed
  (`t`) × folders / one flat list (`v`), with matching button groups next
  to the search for touch screens. The open view hides folders whose tasks
  are all done (but keeps never-used empty ones); the done view shows only
  folders with completed tasks (`filterStatus`) — at most a week's worth,
  since older completed tasks are purged. A task ticked off (or reopened)
  stays in the view `LEAVE_MS` (1.3 s), struck through, then fades out
  (the `leaving` set in `routes/tasks.tsx`, `LEAVING` classes keyed
  on the wrapper's `data-view` and the row's `data-done`); its box pops
  (`task-pop` in `styles.css`). The flat list is in the
  order to do them (`byDue`; completed: latest first), **grouped by day**
  after hydration (`groupTasks`: No due date first, then Overdue, Today,
  Tomorrow, the weekdays, Later; done: by the day completed), each group a heading
  and a grid of cards
  (`TaskCard` in `task-tree.tsx`; 1 / 2 / 3 columns), all the same size:
  box, folder path, due / age and menu on top (an open task with no due
  date, just something to do, also gets a dashed edge and a
  `CalendarOffIcon`; its age still colours it), then the title (2 lines)
  and the description (3 lines, references as `@Name`), each cut short
  with an ellipsis (`line-clamp`). The title button stretches over the
  card (a click anywhere opens it) and is the tree keys' item; in the
  grid (`data-grid`, one per group) `h`/`j`/`k`/`l` and the arrows move left / down /
  up / right between the cards, on into the next / previous group at
  its edge (`gridStep` in `use-tree-keyboard.ts`,
  columns read from the grid's CSS). Drag and drop only in open + folders.
  Move up/down steps past hidden (completed) siblings (`shown` in
  `tree-dnd.tsx`).
- **Due** (`date-picker.tsx`, shadcn `Calendar` in a `Popover`, plus an
  `Input type="time"` and a clear button): optional, for new and edited
  tasks; a day without a time is due at `DEFAULT_DUE_HOUR` (09:00).
  `createdAt` is always the creation time. In the calendar `h`/`l` day,
  `j`/`k` week, `m`/`M` month and `y`/`Y` year forward/back move the
  selection (handled in capture, before the calendar's own keys); Enter
  picks. The keys live in `useCalendarKeys`
  (`src/hooks/tasks/use-calendar-keys.ts`), shared with the calendar dialog.
  The picker shows no key hints (the calendar dialog does).
- **Reminders** (`src/server/reminders.server.ts`): once an open task's
  reminder time (`dueAt − remindMinutes`, compared in SQL in seconds)
  passes, it's pushed to `NTFY_URL`/`NTFY_TOPIC` (ntfy app on the phone)
  and `remindedAt` set (the last push); early reminders more than a day
  late are skipped. It's pushed again when it falls due, then every
  `NAG_MINUTES` (10) while it's overdue and still open — dismissing the
  notification doesn't stop it, completing the task does (no reminder =
  no nagging). The body reads "Due in 15 min · <folder>" ("Due now",
  "Overdue by 40 min"), then the description. The form's **Remind** select (shown once a due day is
  picked; `REMIND_OPTIONS` in `src/lib/tasks/tree.ts`): at the due time,
  5/15/30 min, 1/2 hours or 1 day before, or no reminder.
  The Nitro plugin `src/server/reminders.plugin.ts` (registered in
  `vite.config.ts`) runs it every minute from server start by calling the
  `/api/reminders` route through `nitroApp.fetch`. **Don't import the DB
  from the plugin**: it's bundled apart and would open (and migrate) a
  second connection, so it runs every minute regardless and the route does
  nothing until an ntfy topic is set. Settings has "Send test reminder"
  (`testReminder` in `settings.functions.ts`).
- **Calendar** (`calendar-dialog.tsx`, `i` or the header's calendar button):
  a bigger month calendar with a dot per task on its `taskDay` (up to 4,
  coloured by `taskTone`), the selected day's task count, and the same
  keys (a click only selects). No per-day task list: Enter shows them. Enter (or
  "Show") closes it and filters the list to that day's tasks (`filterDay`,
  applied before the search; a chip next to the search shows the day and
  clears it, as does `q`); `a` (or the button) closes it and opens the
  new-task form due that day (`EditorState.date`). It opens on the filtered day, else today. Like the
  global search, it acts once fully closed and doesn't return focus then
  (`returnFocus`, reset when it next opens), so the form keeps focus.
- **Rescheduling**: every task menu has **Due ›** (`DueSubmenu` in
  `task-tree.tsx`: `duePresets` Today / Tomorrow / This weekend / Next
  week, keeping the time via `dueOn`, or No due date), and the form has
  the same days as chips under Due. Both go through `setTaskDue`
  (`useSetDue`: optimistic in the tree and the Calendar, a toast naming
  the day with Undo; re-arms the reminder). A dated task's details have
  "Show in Calendar" (`/calendar?day=…&task=…`, which focuses its strip),
  Tasks' calendar dialog "Open in Calendar".
- **Up next** (`up-next.tsx`, `upNext`; the only list above the search):
  one day's open tasks, earliest first, titled with the day ("Up next ·
  today"). Today's, including anything still open from earlier days
  (overdue, or undated and left over); if none, the next day that has any
  (tomorrow, Friday…) — never several future days mixed. The first 9 have
  keys `1`–`9`. Today's shows its progress once something is done ("2 of
  5 done" + a `Progress` bar) and lists what was ticked off today after
  the open ones. After hydration only (the browser's day).
- Clicking a task / `o` / Enter opens its details (`TaskView` in
  `editor-dialogs.tsx`): path, title, description, due/created/completed dates;
  `c` completes, `e` edits, `d` deletes. The form is Task (focused),
  Folder (top level by default), Due (optional) + Remind, Description (plain
  `Textarea`); saved as it's typed; Enter (Done) closes; a new task closes
  the dialog and reveals the task in the tree.
- **Import/export**: `{ format: 1, folders: [{ name, folders, tasks }],
tasks: [{ title, description?, createdAt?, completedAt?, dueAt?,
remindMinutes? }] }` (ISO
  dates, kept so ages survive; past due dates aren't reminded again),
  appended like the other apps.

### References (`@`, every app)

Any text can point at an item: `@bookmark(Name#12)`, `@note(…)`,
`@task(…)`, `@contact(…)` (`src/lib/references.ts`: `REFERENCE_TYPES`,
`splitReferences`, `formatReference`, `plainReferences`). The number is the
item id; without it (typed by hand) the name is looked up. **Typing**:
`ReferenceAutocomplete` (`components/reference-autocomplete.tsx`), rendered
next to a field and given its ref, is on every free-text field (note text,
task / bookmark descriptions, contact context, Tell me, the chat box):
`@` lists the types (filtered as you type; not after a word character, so
emails don't trigger it), picking one inserts `@contact(` and then searches
that app as you type with the global search (same `['search', q]` query),
and picking an item inserts `@contact(Name#id) ` (inserted with
`execCommand`, so undo works). Its keys (↑/↓ or Ctrl+J / Ctrl+K, like
the global search; Enter / Tab; Esc) are native
listeners on the field, so they win over the field's own `onKeyDown` and a
dialog's Esc while the list is open; Esc keeps that `@` closed. The list
is a Base UI `Popover` (primitives, since the shadcn wrapper has no
`anchor`) in a portal, anchored to the caret (measured with a hidden mirror;
flips / shifts to fit), with `initialFocus`/`finalFocus` off so the field
keeps focus. Being a nested popup, it never stretches a dialog's scroll
area and picking from it isn't an outside press for the dialog. **Showing**: a clickable chip (`ReferenceChip` /
`ReferenceText` in `components/reference.tsx`; markdown via the
`remarkReferences` plugin in the notes preview and chat answers (a
reference alone in backticks counts too); plain text
in task descriptions, contact context, the user's chat messages and Tell me
answer toasts). Labels, snippets and the PDF show `@Name`. **Clicking**
(`useOpenReference`): `resolveReference` (`search.functions.ts` →
`findReference`) looks in the reference's profile if it names one
(`#12@local`, see Profiles), else the one in use, for its id when that
item still has its name, or its exact name; failing that in every other
profile the same way (it says where: `profile`); only then loosely where
it looked first (the id alone, then the best name match). It opens like
a global search pick, switching to the profile it was found in first; a bookmark opens its site (the tab is
opened during the click, then pointed at the URL). Gone: a toast. The
**assistant** is told the syntax (`APP_PROMPT`) and to relate items with
references; `search`, `read_item` and every create return a ready `ref`
string to copy.

### Assistant: tools, edits and Undo (Tell me and Chat)

Both run the same **tool loop** (`runAgent` in `agent.server.ts`, at most
`MAX_STEPS` = 12 model calls per request) with every tool
(`agent-tools.server.ts`): **look-ups** `search` (the global search),
`read_item` (a bookmark / note / task in full, note text capped at 20k
chars), `fetch_link_previews` (Get preview for saved bookmarks: ids, a
folder or all; fills in what's empty, `replace` to overwrite; 24 per call,
6 at a time, `next_after_id` to go on; recorded, so Undo works), `read_url` (a web page: a URL the user pasted or a bookmark's,
`web-page.server.ts`: fetched once on request, no cookies, HTML turned
into title / description / text (20k chars) / 40 links; only public
addresses: localhost and private / LAN IPs refused, each redirect
re-checked; the prompt says page text is untrusted), `list_tasks` (status
+ local due-day range), `list_folders`;
**create / open** (`ACTION_TOOLS`: `create_task`, `create_note`,
`open_item`), `create_bookmark`, `create_contact` (each create takes an
optional `folder_id`, checked against that app's folders by `badFolder`;
none = Unsorted);
**edits** `update_item` (only the fields given: tasks title / description
/ due / remind / done, notes title / text (all of it) / `replace` (exact
find / with pieces, each found once, else nothing changes) / `append`,
bookmarks title / url /
description / favourite, any `folder_id` to move), `delete_item`,
`create_folder` (a `color` only when asked), `update_folder` (rename / move /
recolour; `list_folders` shows each colour), `delete_folder` (with
everything in it). Edits go through each app's own server functions
(validation, cycle guard, Bin for deleted notes / links). The shared prompt
(`APP_PROMPT` in `prompts.server.ts`) says to look things up first, never
invent ids, only delete what was clearly asked for, and that bulk edits are
fine. **Every change is recorded** (`changes.server.ts`: `recordCreate`,
`recordUpdate` with the row before, `deleteItemRecorded` /
`deleteFolderRecorded` with every removed row + the Bin rows made) under
the run's id, returned as `result.runId` with `result.changed`
(`ChangeSummary`). **Undo** (`undoAssistantRun` → `undoRun`) walks a run's
changes newest first: a create is deleted (a created folder only if still
empty), an update's row put back (dates revived), a delete re-inserted with
its original ids and its Bin copies removed; each change is undone once
(`undoneAt`), and what can't be is reported.
**Profiles**: with any remote database set up, `runAgent` adds the
`use_database { database }` tool and a prompt line naming the profiles
(nothing otherwise, so no extra context). Switching makes the run's next
tool calls go to that profile: `withDatabase` (`src/db/index.ts`, an
`AsyncLocalStorage` the `db` Proxy reads first) runs the usual tools
there over `profileHandle` (idle connections kept, shared with
reminders). That's how it looks elsewhere when something isn't found here
and copies / moves items between profiles (read, switch, create; delete
the original to move). References keep pointing at the item they meant
across profiles: one to another profile's item names it after the id
(`@note(Plan#12@local)`, `#12@3` = remote database 3); `rebaseReferences`
turns what a tool returns from another profile into the in-use profile's
terms, and what the model writes there into that profile's. A
reference the model writes without its profile to something the run
made, changed or found elsewhere (same app + name, + id if any; none in
use matching) is pinned there (`pinReferences`, on its answer and on
every tool's arguments), so a click opens that item. Changes
are recorded in the profile they happened in; Undo runs in every profile
(`undoRunEverywhere`). What it did elsewhere carries `database` +
`databaseId` (created, found, changed): shown as "in Work", and its Open
(like a chip of such a reference) switches to that profile first
(`useOpenInProfile`: `switchDatabase`, the target kept in sessionStorage
over the reload, `requestOpenAfterReload`, then a "Switched to Work"
toast); it's never opened there on its own. `useUndoRun` refreshes every
app after. Undo buttons: the Tell me toast for edits, each chat answer that
changed something ("Undo changes", or "Changes undone"), and each history
row with a run.

### Assistant ("Tell me…", every app)

The assistant is called **Jarvis** (`ASSISTANT_NAME` in
`src/lib/assistant.ts`): the field's placeholder is "Ask Jarvis anything… (@ links to an item)", Chat's
box, empty state, history and Settings use the name, and `APP_PROMPT`
tells the model it is Jarvis and that "Jarvis, …" is the user addressing
it (never part of what to create or search). Use the constant, never the
literal name. ("Tell me" stays the internal name of the field's flow:
`tellPrompt`, `source: 'tell'`.)

**Recall** (`useRequestHistory`): in the field, ↑ with the caret on the
first line steps back through past requests (the history dialog's entries,
Ask Jarvis and Chat, each text once, newest first) and ↓ on the last line
forward, then back to the draft, like a terminal. Loaded on the first ↑
(`fetchQuery`, refetched only after a request invalidated it); a send
resets it. While the `@` list is open it keeps ↑/↓.

**On desktop** (`xl` and up, `useDesktopAssistant`) Jarvis is a chat
panel floating on the right instead (`AssistantSidebar`,
`components/assistant-sidebar.tsx`): rounded, translucent with a blur,
`z-30`; header with New conversation, Open in Chat and Hide (collapsed: a
round button in the corner; **Ctrl+`** (the key left of 1, matched on
`e.code`) toggles it: opens it and focuses the box, or closes it, even
while typing; not with a dialog open). It's a real
Chat conversation (`streamChatMessage`; Chat's `ChatThread` and
`ChatComposer`, so markers with Open / Undo), carried on across requests
and pages until New; the id is in `assistant:conversation`, open/closed in
`assistant:sidebar`. Empty, it says in a line what it can do. While open
the page re-centres left of it (`body` padding-right in `styles.css`) and
toasts move left of it. The panel and the phones' field live in
`__root.tsx`; a page's `AssistantBox` is the field from `lg` to `xl` only
(CSS shows one Jarvis at a time, and only that one takes Ctrl+`). Finances
and Calendar render it with `phonesOnly`: nothing in the page (they keep
their room); their loaders prefetch `assistantEnabledQueryOptions`.

The field is laid out exactly like Chat's box (`ChatComposer`) at every
width: the textarea (same placeholder), then a bottom row with the Ctrl+`
hint (desktop), the mic (leftmost on phones), the paperclip and the web
search globe, and the filled ↑ send button on the right. Keep the two
alike. In the phones' dock it rests as **one line** and opens to that once
focused or holding something (text, files, a request; `inDock`), the
button row folding open / shut (a 0fr ↔ 1fr grid row, 200 ms). Sending
lets go of the focus, so it folds back once the answer is in.

**On phones** (below `lg`) the field is
floating at the bottom of the screen in a `MobileDock`
(`components/mobile-dock.tsx`, mounted once by `PhoneAssistant`; always
there on phones, with the field only when Jarvis is on and not on Chat, the page's New
button next to it (hidden while typing there; without the field it floats
above the dock), then the apps (`PhoneNav`) and the footer), like Chat's box: a solid band in the
page's colour (`bg-background`) with a short fade above it (a `before:`
gradient, taps pass through it) only while there's page behind it
(`data-covering`: it scrolls and isn't at its end), so the page goes
behind it, and the field
itself is opaque; `z-40`, so over the page but under
dialogs, menus and popovers (`z-50`). The dock puts its
height in `--dock-height` on `<html>`, which `styles.css` uses (phones
only) as the `<main>`'s bottom padding (`body:has([data-mobile-dock]) main`;
plus 2rem, the fade's height, so the page's end clears the fade),
inside its `min-h-dvh`: a short page fits the screen with no scroll, a
long one scrolls clear of it, and
to lift the toasts above it. On a phone on its side (under 30rem high) the
dock is a single row, without the footer.

`AssistantBox` (`src/components/assistant-box.tsx`) is a field right under
each app's header (not focused on load: Ctrl+` or a tap goes in): type or
dictate a sentence, Enter (Shift+Enter = newline).

**Voice messages** (here and in Chat's box, so the panel too; the mic,
`DictateButton` with `voice` from `useVoiceMessage`,
`hooks/use-voice-message.ts`): with voice messages on (`VOICE_MESSAGES` not `off`), a transcriber
set up (`voiceEnabledQueryOptions`, `['assistant', 'voice']`) and a browser that
can record (`MediaRecorder`, secure origin), the mic **records**: a tap
opens the **mic overlay** (`MicOverlay` in `dictate-button.tsx`: a portal
over the whole screen, `role="dialog"`, the page blurred under it (a
dialog's `backdrop-blur-xs`; no tint), a big round mic in the middle,
under it, while it listens, an outline `Bubble` with only a pulsing red
dot and the time (the overlay's own timer); nothing else) and
records until its mic is tapped (or Enter) to send; **a tap anywhere else**
(Cancel too) or Esc **cancels it all**: `voice.cancel()` drops a start
still asking for the mic, the recording, or its transcription on the way
(`session`), `dictation.cancel()` puts the field's text back as it was. Or **hold** the mic (`HOLD_MS` in `lib/mic.ts`), like WhatsApp: no
overlay, a pill with a lock over the mic (`MicLockHint`); letting go sends
it (a voice message let go before the mic was recording, e.g. still
asking for permission, is dropped), sliding up `LOCK_PX` (80 px) to the
lock locks it: hands free, the overlay as after a tap. The overlay only
counts clicks pressed on it (a tap's late click would cancel it). The elapsed time shows, then "Transcribing…" (the overlay closes
once it's done). On phones the big mic in the middle of the bottom bar
(`PhoneNav`) works the Jarvis mic on screen the same way (`tapMic` /
`pressMic` in `lib/mic.ts`: every `DictateButton` registers its `tap` and
`press`; the first visible one wins; `useMicPress` tells a tap, a hold
and a slide up to lock apart for both buttons, capturing the pointer). The recording
(any format the browser makes) becomes 16 kHz mono WAV in the browser
(`toWav` in `lib/voice.ts`, at most `MAX_AUDIO_SECONDS`, 10 min, where it
stops by itself) and goes to `transcribeAudio`
(`server/transcribe.functions.ts` → `transcribe.server.ts`): a
Whisper-style `/audio/transcriptions` API when `TRANSCRIBE_API_KEY` or
`TRANSCRIBE_BASE_URL` is set (OpenAI by default, Groq, a local server;
`TRANSCRIBE_MODEL`, default `gpt-4o-mini-transcribe`; the browser's
language as a hint), else the OpenRouter key (provider `openai` on
openrouter.ai) with an audio model (`input_audio`, default
`google/gemini-3.5-flash-lite`, its cost from `usage.cost`). Claude takes no
audio, hence the two steps. The text, after anything already typed, is
put in the box and **sent at once** (`send(said)`): Chat shows it as the
user's message. A transcript that comes back after the box is gone goes
into its draft. Each transcription is logged (`source: 'voice'`, with its
cost when known). Audio files (voice memos; `isAudioFile`, the paperclip
takes them then) dropped, pasted or picked are transcribed into the box's
text instead (`takeAudio`), not sent. Nothing about the audio is kept.
**Read aloud** (`lib/speech.ts`, browser only): an answer to a message
the user started **by voice** (a voice message's `onTranscript`, or text
put in by dictation and not cleared since: the `dictated` ref in
`AssistantBox` / `ChatComposer`) is read with the browser's own
`speechSynthesis`; typed messages never are. **English or Spanish**
(only those two): each sentence is read in the voice of its language
(`detectLanguage`: common words + Spanish letters; one too short to tell
keeps the last, starting from the language of what the user said, else
the browser's), the browser's region and natural voices first. Chat and the panel pass `speak` to
`sendChat`, whose `createSpeaker` reads each finished sentence of the
streamed text as it comes (code blocks, tables and URLs skipped,
references as their name, at most `MAX_SPOKEN_CHARS`); the field reads
its answer (or what was done, `spokenResult`) once it's in. The tap
that sends a voice message calls `unlockSpeech` (iOS only lets speech
start from a gesture). Esc (while it talks), Stop, a new recording,
dictation or message stops it (`stopSpeaking`). While it
talks, a pill at the bottom centre (above the phones' dock) shows a
bouncing EQ and **Stop** (`SpeakingIndicator`, mounted once in
`__root.tsx`; `useSpeaking` tracks the queued utterances). On by default, **per
browser** (localStorage `jarvis:speak`): Settings → Voice messages →
"Read answers aloud" (`SpeakAnswersField`, outside the saved settings,
applies at once), with a **Reading speed** `Slider` under it
(`speechRate`, localStorage `jarvis:speak-rate`, `SPEECH_RATE` 0.5–2×,
default 1; letting go plays a sample, `previewSpeech`).

Without a transcriber the mic falls back to dictation:

**Dictation** (the fallback): `useDictation` uses the browser's own Web Speech API
(`SpeechRecognition` / `webkitSpeechRecognition`; Chrome, Edge, Safari —
not rendered where missing, e.g. Firefox, or on the server). A tap opens
the same mic overlay and listens (pauses don't end it) until its mic is
tapped or Enter (a tap elsewhere / Esc cancels, the words taken out): words are appended to the field live (interim
results; the overlay doesn't show them) in `navigator.language`; sending
aborts it. Or **hold** it (≥ `HOLD_MS`, 350 ms) and
speak: pauses don't end it (it restarts after what was said), letting go
does. The press keeps the field's focus (a phone keeps its keyboard) and
opens no long-press menu. Nothing is sent anywhere by the app
itself (the browser may use its vendor's speech service). The mic needs
a secure origin (https or localhost); a blocked mic is an error toast.
Chromium forks without Google's speech service (Vivaldi, Brave, Opera)
have the API but always fail with `network`; that toast points to Chrome /
Edge / Safari or the OS dictation (Win+H). The
phone keyboard's own mic still works too. `askAssistant`
(`src/server/assistant.functions.ts`) sends it with the browser's time and
timezone to the provider picked in Settings (`LLM_PROVIDER`;
`llm.server.ts`, shared with Chat: neutral `Turn`s / `ToolDef`s converted
per provider, `callModel` returns tool calls, text, tokens and cost):
**OpenAI-compatible** chat completions (`fetch`,
OpenRouter by default, `LLM_BASE_URL`, default model
`anthropic/claude-haiku-5.5`; on OpenRouter `usage: { include: true }` makes
it report the cost) or **Anthropic** (the official `@anthropic-ai/sdk`,
`client.beta.messages.create`, default model `claude-opus-5-5`, effort
`low` on 5.x models, the server-side refusal fallback `fallbacks: "default"`
on the models that take it; cost worked out from `ANTHROPIC_PRICES`, per
model that ran). **Dates**: both prompts take `datePrompt(now, timeZone)`
(`llm.server.ts`): the browser's local time plus `dayTable`, the next 14
days with their weekdays, so the model looks a day up instead of working
it out (models get weekday maths wrong), and never guesses a due date that
wasn't said. `create_task` returns the stored `due` and `update_item`'s
detail names it (`localTime`), so the model checks it and quotes the real
day. **`tool_choice` stays `auto`** (the newest Claude models
reject a forced call, so the prompt asks for one) and **no `temperature`**
(Anthropic's current API version rejects it). The tools, in one neutral
shape (`ACTION_TOOLS` in `assistant.server.ts`; carried out by
`assistant-actions.server.ts`, also used by Chat),
`create_task { description?, title, due?, remind_minutes_before? }` (local `YYYY-MM-DD[THH:mm]`,
converted with `zonedTime`; **the description comes first**: what the user
said about it in full, and the title is a short fitting one made from that
description, so keep `description` ahead of `title` in the schema), `create_note { title?, body }` and
`open_item { query, app?, folder? }`. The prompt makes a **list** (shopping,
packing…) **one note** with a `- [ ] item` checklist, never several tasks;
separate unrelated actions stay separate tasks. **Filing** (`APP_PROMPT`):
before creating, the model calls `list_folders` for the app and thinks
about what the item is about and where the user would look for it: the
folder the user named (created if missing), else the best-fitting
existing folder (even roughly; the most specific subfolder), else a good
new folder it creates first (`create_folder`: a short, general category
more items will share, never the item's title, in the style and language
of the existing names, inside a broader folder when one fits). A broad
folder beats Unsorted: only when it genuinely can't tell what the item is
about does it leave `folder_id` out, and the item goes into the
top-level **Unsorted** folder of its app (`UNSORTED_FOLDER`, found
case-insensitively or created: `ensureTopFolder` in each app's server
file). The created item carries its `folder` path for the toast / chat
marker. It now runs the tool loop above
(`tellPrompt` in `assistant.server.ts`), so it can also edit, delete and
answer quick questions. Edits show one toast listing the changes with
**Undo**; an answer with nothing done shows as a toast (a **web search**
answer opens in Chat instead, where it was saved: it's long and its sources
are links). On success the field clears, the trees
are invalidated and a toast per item offers **Open** (`requestOpen`, like
the global search).

**Find / open** ("open my packing list", "find the dentist task", "go to
the GitHub link"): `open_item` runs the global search (`search()` from
`search.server.ts`) and `findOne` picks the best match: in the named app
if any, an item unless a folder was asked for, a name containing every
word first, then the search's order (latest edited). If nothing has
every word ("crm toool"), `partialMatch` searches word by word and takes
the name with the most of them (then items, then the shortest name). The result's `found`
list goes back with `created`; the first match opens at once (note/task via
`requestOpen` + navigate, a folder is revealed, a link opens in a new tab;
if the browser blocks that tab, since it's no longer right after the
click, a toast offers "Open link"), any others are toasts with **Open**,
and no match is a "Couldn't find" toast.

**Stop** (every Jarvis prompt: the field, Chat's box, the panel, Advice):
while a request runs the send button is a Stop button (Esc too) with a
`Spinner` before it (the field also says "Thinking…" / "Searching the
web…"; keep the spinner: it's how one sees Jarvis is working), which
calls it off so Jarvis doesn't do it. The browser gives each request a
`requestId` (`useCancelRequest`, `hooks/use-cancel-request.ts`);
`cancelAssistant` aborts it on the server (`cancel.server.ts`: an
in-memory map of abort controllers; `runAgent` / `callModel` take the
`signal`). The model call is dropped, no further tool runs, **what the
request had already changed is undone** (`undoRunEverywhere`) and nothing
is saved or logged (`CancelledError`). The text goes back into the box.
Only Stop cancels: a browser that just goes away still lets the turn end.

**Files** (`lib/attachments.ts`, `hooks/use-attachments.ts`,
`components/attachments.tsx`; Chat's box, the panel and the field alike):
the paperclip (`AttachButton`), files dragged anywhere onto the page
(`useFileDrop`: window listeners while the box is the one on screen, only
for drags carrying `Files`; a dashed `DropHint` over the box) or a paste
holding only files (`pastedFiles`) attach up to `MAX_ATTACHMENTS` (5),
shown as chips above the text. Read in the browser (`readAttachment`):
images re-encoded as JPEG at most 1568 px (small ones as is), PDFs ≤ 10
MB as base64, text files (by type or extension) as text, cut at 100k
chars; anything else is a toast. They go with that one message
(`attachments` on `chatInput` / `assistantInput`; the text may be empty
then, and the model gets `FILES_ONLY_TEXT`) as the user `Turn`'s
`attachments`: Anthropic image / `document` blocks (+ `cache_control` on
the last, since the tool loop resends them), OpenAI-compatible
`image_url` / `file` (OpenRouter) parts, text files as `<file>` text.
`ATTACHMENTS_PROMPT` (added by `runAgent` when a turn has files) says
they're context to put into the apps, never files to make, and their text
is data. Only names are saved (`AttachmentMeta`, shown as badges on the
message; later turns tell the model they're gone); the log's text gets
`[attached: …]` (stripped by the field's ↑ recall). A failed or stopped
send puts the files back.

**Saved as chats**: every Ask Jarvis request that reached the model is
also saved as a new Chat conversation (`saveTurn` in `chat.server.ts`,
shared with `sendMessage`; failures as an error answer), so it can be read
again and carried on in Chat; `AssistantResult.conversationId` gives the
answer toast an "Open in Chat" button. They expire like any chat
(`CHAT_TTL_DAYS`); the history keeps the log.

**History** (`AssistantHistoryDialog`, every app's ⋮ menu → "Assistant
history…"): every request, failed ones too, is logged in `assistant_log`
by `askAssistant` (`assistant-log.server.ts`; logging never breaks the
request). The dialog lists the latest `HISTORY_LIMIT` (200) with what was
said, the result, model, time taken, tokens and cost, and totals over all
of them; "Clear history" empties it (what was created stays).

**Web search** (`WebSearchToggle`, a globe next to the mic in Ask Jarvis
and Chat's box — so the panel too — and "Search the web" in Finances'
Advice): off by default and switched off again the moment a request is
sent, so it only ever applies to that one request (`webSearch` on
`assistantInput` / `chatInput` / `adviceInput`). Then `callModel` adds the
provider's own search: Anthropic's `web_search` server tool
(`web_search_20260209` on current models, `_20250305` on older ones, at
most 5 searches, $0.01 each added to the cost; a paused turn
(`pause_turn`) is resumed inside `callAnthropic`), or OpenRouter's `web`
plugin; other OpenAI-compatible servers answer with an error. The prompt
gets `WEB_SEARCH_PROMPT` (cite the sources).

Without an API key the field isn't rendered
(`assistantEnabledQueryOptions`, prefetched by each app's loader) and
nothing else changes.

### Contacts (`/contacts`)

People, kept as small as the other apps: name (required), phone, email,
address, **Known from**, **Birthday** and **Context** (plain text), in
folders like everything else. The birthday is a day + month `Select` and
an optional year (`birthday-input.tsx`); the details show it with the age
("· today!" on the day, after hydration). On the day, from
`BIRTHDAY_HOUR` (9:00, the server's local time — `TZ` in Docker) a push
goes out once a year (`sendBirthdays` in `reminders.server.ts`, run with
the task reminders for every profile; 29 Feb on the 28th in other years;
a day the server was off isn't sent late), tapping it opens Contacts.
Jarvis reads and sets it (`birthday` on `create_contact` / `update_item`;
`APP_PROMPT` says birthdays go on the contact, never a task or strip). Clicking a contact / `o` / Enter opens its details
(`ContactView` in `editor-dialogs.tsx`, read live from the tree query):
folder path, name, "Known from …", then the phone (`tel:`), email
(`mailto:`) and address (a Google Maps search, new tab) as tappable rows
with a copy button each, then the context; `e` edits, `d` deletes. The form
is Name (focused), Phone, Email, Known from, Folder, Address, Context;
saving an edit goes back to the details. The row shows the name with
"known from" (else phone / email) muted; its menu has open, edit/move,
copy phone / email, move up/down, delete. No favourites and no bin (a
delete is final). Import/export: `{ format: 1, folders: [{ name, folders,
contacts }], contacts: [{ name, phone?, email?, address?, knownFrom?,
birthday?, description? }] }`, appended like the other apps. The assistant can
search, read, create (`create_contact`, filed like the rest), edit and delete
contacts, with Undo.

### Passwords (`/passwords`)

Logins, kept like Contacts (folders, tree, DnD, cut / paste, vim keys) but
**encrypted**: `lib/passwords/vault.ts` (browser only) derives a key from
the master password (scrypt, `KDF`) and seals each entry's password +
notes (AES-256-GCM, `@noble/ciphers` / `@noble/hashes`: pure JS, so it
works over plain http on the LAN where `crypto.subtle` doesn't). The key
is only in memory (`useUnlocked`): a reload, `L` / ⋮ → Lock, or
`IDLE_LOCK_MS` (15 min) without a key press or click locks it. Locked, the
page shows only `LockScreen` (`vault-forms.tsx`: "Choose a master
password" the first time, else Unlock; the field isn't focused on load,
like the Jarvis field: `i` goes into it); the tree keys are off. No
recovery: a forgotten master password loses the passwords. ⋮ → Change
master password re-seals every secret in the browser and saves it all at
once (`rekeyVault`; refused if the passwords changed meanwhile). Import /
export: `{ format: 1, folders: [{ name, folders, passwords }], passwords:
[{ name, username?, url?, password?, notes? }] }`, **unencrypted** (for
moving elsewhere; a warning toast on export); import seals each entry
first (`sealImport`), appended like the other apps. The **Website** is
a URL or a bookmark: `@` in it suggests bookmarks only
(`ReferenceAutocomplete types={['bookmark']}`), storing
`@bookmark(Name#id)`; `siteBookmark` spots it, the row and details show
`@Name`, and opening / copying the site goes through the bookmark's
current URL (`useOpenSite` → `useOpenReference`, `copySite`). The form has a
show / hide eye and a generator (`generatePassword`, 20 chars, no
look-alikes). Details (`PasswordView`): username, the password hidden
until `v` / the eye, the website (a link), the notes; `c` / `u` copy
password / username, `O` opens the site, `e` edits, `d` deletes (no bin).
The tree takes `c`, `u`, `O` on the hovered (else focused) row too
(`actions.ts`). In the person's global search (`z`) by name, username
and website (`search(q, { withPasswords: true })`). **Jarvis can only
find one for the user**: `find_password { query }` (an `ACTION_TOOLS`
tool, `kind: 'open'` with `app: 'passwords'`) matches by name, username
and website, and the entry opens in Passwords like any found item (the
field opens it at once, Chat shows a "Show password" marker; locked, it
opens after unlocking). The model gets only the entry's name and id,
never a username, password or note: its `search`, `read_item` and
`open_item` never include passwords, it has no edit tools for them and
there are no `@` references (`JarvisApp` = every `SearchApp` but
`passwords`). A pick made while locked
opens once unlocked.

### Chat (`/chat`)

The last navbar app (`APPS`), for asking about anything stored.
**Pinned** conversations (the pin on a row's hover, the phone's pin
button, or `P`: `setConversationPinned`) are listed first and never
expire. One
conversation per `?c=<id>` (none = new). **Leaving Chat and coming back
reopens the conversation that was open** (`lastConversation` /
`rememberConversation` in `lib/chat.ts`, localStorage `chat:conversation`:
the route's `beforeLoad` redirects to it in the browser, `ChatPage` does on
a server-rendered load); "New chat" (and Ctrl+Shift+O) forgets it, so
always start one through `openConversation()` / `rememberConversation(null)`.
The list on the left (a dropdown
below `md`), latest first, with a hover delete (confirm, `d` `d`). The
thread uses shadcn's `message`, `bubble`, `marker` and `message-scroller`
(`components/chat/chat-thread.tsx`; no scroll anchors: it follows the
bottom, and a send, a new answer or another conversation scrolls to the
latest); answers render as markdown
(`chat-markdown.tsx`: `.markdown` + `prose-sm` + the calmer
`[data-chat-markdown]` styles in `styles.css`; the Advice dialog too;
tables are shadcn's `Table`, code blocks have a copy button:
`MARKDOWN_PARTS` in `components/markdown-parts.tsx`, shared with the
notes preview; the chat prompt asks for clean markdown: lists, bold key
figures, tables for rows of the same details, headings only when long). A turn
(`streamChatMessage` in `lib/chat-stream.ts` → the `/api/chat` route →
`sendMessage` in `chat.server.ts`) runs the tool loop
above with the last 30 messages as context, then saves the user's message
and the answer. **Streaming**: the route answers with one JSON
`ChatStreamEvent` per line (`lib/chat.ts`): the answer's text as the model
writes it (`callModel`'s `onText`: Anthropic's `messages.stream()`,
OpenAI-compatible `stream: true` SSE), `step` when that text was only a
lead-in to tool calls (dropped), each `tool` used (the waiting line says
what: `toolActivity`), then `done` (conversation id + apps to refresh) or
`error`. The pending bubble shows it live (`streamInto`); the saved
messages replace it at the end. The turn is saved even if the browser
leaves part-way. It can look up, create, edit and delete; each answer that
changed something shows what (markers) and an Undo button. Every answer
has **Save as note** (`saveAnswerAsNote` → `answerToNote`: a note in
Notes' Unsorted, titled by the answer's leading `# ` heading, taken out,
else its question; a toast with Open); asked for a report, Jarvis writes
one as a note itself (`APP_PROMPT`). Within the loop Anthropic's content
blocks go back unchanged (`Turn.raw`); saved earlier turns are plain text.
The answer (or the error, as an `error` message) is saved with its
`actions`, shown as markers with **Open** buttons (`requestOpen` +
navigate; links open directly), plus its `runId` (`undoable` comes back
with each message from `loadMessages`). Every turn is logged (`source: 'chat'`,
cost summed over its calls). Without an API key the page shows a
"Add an API key" empty state with a Settings button. Its ⋮ menu
(`chat-menu.tsx`) has Settings, Assistant history and Install. Keys (not
while typing / a dialog is open; help: `?` or the header keyboard button,
`components/chat/shortcuts-dialog.tsx`, keep it in sync): `j`/`k` (`↓`/`↑`)
step through the conversations (opening each; arrows scroll the thread
instead when it has focus), `gg`/`G` latest/oldest, `a` new chat, `d` /
`Delete` delete the open one (`d` again confirms), Ctrl+` focuses the message
box (Enter sends, Shift+Enter new line, Esc leaves it), `z` global search,
`Alt+H` / `Alt+L` switch apps.

### Calendar (`/calendar`)

A month view of coloured **strips**, each over one day or a range of days
— no times or durations: just "something's on then". Fills
the whole page (not centred like the other apps). The grid is shadcn's
`Calendar` (react-day-picker v10) stretched out (`month-grid.tsx`): weeks
start on Monday, always 6 weeks (`fixedWeeks`), the caption hidden (the
month and its prev / Today / next buttons are in the header). Custom
`Day` cells hold the strips and `DayButton` is the day number (DayPicker
keeps its keyboard focus handling; its focus ring is hidden and drawn as
an outline on the whole day cell instead). Today is the same square cell
(no rounding) with its colours inverted (`bg-primary`, the number in
`primary-foreground`), not a filled circle. Weekends are a touch greyer (`bg-muted`),
their weekday headings darker, and the line between Friday and Saturday
is a little bolder (2px). **Lanes** (`layoutWeeks` in
`src/lib/calendar/layout.ts`, pure): per week, strips sorted by start
(longer first, events before tasks) get the first free lane; every day of
the week gets as many lanes as that week needs, so a strip is drawn once
per week, in its first day there, `span × 100%` wide over the next cells
(grid lines are inset shadows so the cells stay exactly equal), and the
days it covers keep an empty lane. A strip cut by the week edge is squared
off on that side.

- **Adding**: by picking days on the grid (there is no "New" button); one
  day asks strip or task (Day menu below).
  Mouse: drag over days (pointer events on the cells; the day under the
  pointer is found with `elementFromPoint`) or click one day. Touch: tap
  the first day, then the last (the same day again = one day; a badge over
  the grid says so, with Cancel; the anchor survives changing month).
  Keyboard: Enter / Space on a day starts a range, moving extends it,
  Enter again adds it (Esc cancels); `a` adds on the focused day (or the
  range). Either way the dialog (`event-dialog.tsx`) opens: Name
  (optional) and Colour (15 swatches, shadcn `ToggleGroup`; a new strip
  starts with the colour last used, `calendar:color` in localStorage). It
  has **no day picker**: the days come from the grid and are shown in its
  description.
- **Day menu** (`day-menu.tsx`, Base UI `Menu` anchored at a point like
  the strip menu, shadcn items): the day's date, New strip…, New task…
  (Tasks' form in `CalendarTaskDialog`, due that day:
  `EditorState.date`) and That day's tasks (`/tasks?day=`). Opened by a
  right click on a day (`onDayContextMenu`; a strip's own menu wins; the
  menu key opens it under the day's number), a finger held on a day
  `DAY_HOLD_MS` (500 ms) without moving (the browser's own long-press
  `contextmenu` is ignored for touch), and by every **one-day pick** (a
  click, the same day tapped twice, Enter twice: `pick`), so the user
  chooses a strip or a task; several days go straight to the strip form.
  `a` still opens the strip form directly.
- **Moving and resizing** (`src/hooks/calendar/use-strip-edit.ts`, pointer
  events; tasks' strips don't move). Mouse: drag a strip to move it; a
  click selects it (ring + a handle at each end: `StripHandle`,
  `touch-none`, drag one to resize; a click on the selected strip, or
  Enter, edits it; `d` / Delete deletes it; Esc or a press elsewhere lets
  go). Touch: hold a strip `HOLD_MS` (300 ms) to grab it, then drag to
  move it; let go without dragging and it's selected (handles as above).
  While dragging the strip is laid out where it would land (`preview`
  overrides its days in the `strips` memo); letting go saves optimistically
  (`updateEvent`). The day under the pointer is the `td[data-day]` in
  `elementsFromPoint` (a strip overlaps other days' cells). A grabbed strip
  sets `busy`, which stops the page scrolling (non-passive `touchmove`) and
  the month swipe; strips are `data-no-swipe`. A finger is followed with **touch
  events** (`touchmove` / `touchend` on the window), not pointer events:
  on Android a held touch can lose its pointer (`pointercancel`) while
  its touch events keep coming, which left a grabbed strip unmovable. A
  pointercancel only ends a press not grabbed yet (a scroll). The touch
  listeners go on **the element pressed** (`begin` → `detachTouch`), not
  the window: once a dragged strip is drawn in another day's cell, the
  element pressed is gone from the page and its touch events (still sent
  to it) no longer bubble. The drag itself stays client-side (`preview`);
  the server is only called on drop. The day planner's blocks (same
  element throughout) listen on the window.
- **Strip menu** (`strip-menu.tsx`): right click, or on touch holding
  `MENU_MS` (900 ms, longer than the grab) without dragging: Edit…, Colour
  (the swatches) and Delete. Base UI's `Menu` primitives anchored at the
  point (opened from code, so not shadcn's `ContextMenu`), shadcn's items.
- **Reminders**: with ntfy set up, every strip is pushed the day before
  it starts ("Tomorrow", or "Tomorrow, until Sun 16 Nov (3 days)"; a tap
  opens `/calendar`), from `STRIP_REMIND_HOUR` (09:00) in the server's
  local time (Docker: `TZ` in `compose.yaml`), once per start day
  (`sendStripReminders` in `reminders.server.ts`, run by the same
  `/api/reminders` tick). A missed day is skipped.
- **Tasks** with a due date show as outlined strips on their due
  day (open: ○, done: ✓ struck through; filled yellow on its day,
  red once overdue: `Strip.tone`), only after hydration (the
  browser's day). An open one is **dragged to another day** like a strip
  (`onTaskPointerDown` in `use-strip-edit.ts`; touch: hold, then drag; its
  time kept, `useSetDue`); its ○ ticks it off; right click / a long hold
  opens `TaskStripMenu` (Open, Complete, Due ›); a click opens it here, in Tasks' own dialogs
  (`CalendarTaskDialog`: details, complete, edit, delete; the tasks tree
  is loaded first, and any change refreshes the calendar query). Undated tasks aren't shown. The server reads them straight
  from the `tasks` table (`calendar.server.ts`), like the global search.
- One query (`calendarQueryOptions`, key `['calendar', 'data']`): every
  strip plus the dated tasks. The whole grid renders after hydration.
- **Every profile in one calendar**: with remote databases set up, the
  other profiles' strips and dated tasks show too
  (`otherCalendarsQueryOptions`, `['calendar', 'others']`,
  `loadOtherCalendars`: each profile via `inProfile` / `withDatabase`; an
  unreachable one comes back empty with its error), dashed and marked with
  the profile's initial (`Strip.profile`; its name in the hint). `P` or the
  header's layers button switches between all profiles and this one
  (`calendarScope`, `stores/ui.ts`). Another profile's strip isn't dragged:
  a click (or right click) opens its dialog, which saves / deletes it in
  its profile (`profile` on `updateEvent` / `deleteEvent`); its task opens
  in Tasks in that profile (`useOpenInProfile`). Invalidate `['calendar']`
  to refresh both.
- **Strip list** (`i`, `strips-dialog.tsx`): every strip in a `Command`
  dialog, earliest first (past ones dimmed), opening on the first not
  over yet. The list has focus, not the filter: `j`/`k` (↓/↑), `gg`/`G`,
  Enter / `o` / click goes to it (the month, its first day focused), `e`
  edits, `d` deletes (`DeleteStripDialog`, `d` `d`), `/` filters by name
  or date (Esc back to the list). Each pick runs once the list has fully
  closed (no focus fight); editing / deleting reopens the list after.
- **Day planner** (`v` or the header's clock button; `calendarView`,
  `calendarDay`, `calendarStep` in `stores/ui.ts`; the day menu's "Plan
  the day" opens it on that day): one day as a column of times like
  Outlook's day view (`components/calendar/day-planner.tsx`), the
  header's switcher stepping days (`MonthSwitcher unit="day"`). Steps of
  15 min by default, a `Select` for 5 / 10 / 15 / 30 / 60 (`STEPS`,
  `hourHeight`: every step ≥ 20 px). Time blocks and the tasks due that
  day (one step long at their time; ○ ticks off, a click opens them in
  Tasks' dialog) sit at their times, side by side where they overlap
  (`layoutDay` in `lib/calendar/blocks.ts`, pure); the strips over the day
  are chips above. Blocks also show on the **month grid**, on their
  day (a `Strip` of `kind: 'block'`, start time first, a touch lighter,
  after the day's strips, by time): a click / Enter opens its dialog,
  right click its `BlockMenu`; moved only in the planner. **Adding**: a mouse drags over the times (a click: one
  step); a finger holds a time still `HOLD_MS` (a short buzz), then may
  drag to stretch it: a tap, a scroll or a sideways swipe (the app swipe)
  adds nothing. **A block**, like a strip: a click / tap selects it (a
  ring, a handle at its top and bottom: drag one to resize, snapped to
  the step), again opens it; a mouse drags any block to move it, a finger
  holds one `GRAB_MS` (300 ms) to pick it up (a selected one drags at
  once); right click / a hold of `MENU_MS` (900 ms) opens `BlockMenu`
  (`strip-menu.tsx`: Edit…, Colour, Delete); `Enter` edits the selected
  one, `d` / Delete deletes it, Esc lets go. While a finger drags, the
  page doesn't scroll (non-passive `touchmove`) and the app swipe waits
  (`setHoldDragging`). Moves and resizes save optimistically
  (`patchBlock` in the route). The dialog (`block-dialog.tsx`: name, From / To `type="time"` stepping
  by the step, Remind (`BLOCK_REMIND_OPTIONS`: when it starts, 5 / 10 /
  15 / 30 min, 1 / 2 hours, 1 day before, none), colour; autosaved like strips, Delete with `d` `d`); a
  A red line marks now (today). Keys there: `h`/`l`
  day, `j`/`k` scroll an hour, `t` today, `a` a new hour-long block at
  the next free step, `v` back to the month (on the planner's day). The
  month grid stays mounted (hidden) under it, so its listeners keep their
  element.
- **Block reminders** (`sendBlockReminders` in `reminders.server.ts`, the
  same `/api/reminders` tick, every profile): with ntfy set up, a block
  is pushed at its start − `remindMinutes` in the server's local time
  (like strips: `TZ` in Docker), once per `remindedFor`: "Now until
  11:00", "In 15 min · 09:00–11:00", "Tomorrow 09:00–11:00"; a tap
  opens `/calendar`. More than `BLOCK_LATE_MS` (15 min) late, or once the
  block is over, it's skipped.
- **The assistant** has Calendar tools (`agent-calendar.server.ts`,
  `CALENDAR_TOOLS` in `ALL_TOOLS`, run first by `runTool`):
  `list_calendar` (strips overlapping a local day range; default today +
  90 days), `create_calendar_strip` (title, start / end day, a colour
  only if named; default `DEFAULT_COLOR`), `update_calendar_strip`,
  `delete_calendar_strip`. Changes are recorded as `app: 'calendar'`
  items (`changes.server.ts` maps it to `calendar_events`), so Undo works;
  strips have no `@` references. `APP_PROMPT` says strips are for things
  going on over days with nothing to do (else a task, never both).
  **Time blocks** too: `list_time_blocks` (a local day range; default
  today), `create_time_block` (title, day, `HH:mm` start / end,
  `remind_minutes_before` (default 0, when it starts), a colour only if
  named), `update_time_block`, `delete_time_block`, recorded as
  `app: 'blocks'` (`changes.server.ts` → `calendar_blocks`; `refreshKey`
  maps it to the Calendar's query). The prompt tells the three apart: to
  do / be reminded = task, whole days = strip, time reserved on a day
  ("block", "set aside", "plan my day" with times) = time block; never
  two for one thing.
- Not (yet) in the global search or `@` references. `AssistantBox`
  `phonesOnly` (the field on phones only; the grid gets the room). A
  finger only taps days (no range drag), so a sideways swipe switches app. Its ⋮ menu
  (`calendar-menu.tsx`) has Settings, Assistant history and Install.

### Finances (`/finances`)

Money in and out, kept as small as the rest: **Add** (the header's +
button, or `a`) opens the money pop-up (`amount-dialog.tsx`): a −/+
button in front of a big amount typed like a till (digits come in from
the right: 6 → 0.06, 60000 → 600.00; − = expense, the default, + =
income), a small "what was it", then **Auto-categorize** (✨, only with
an API key; remembered in `finances:auto`) next to an optional category
select; after the amount, a currency button the size of the −/+ (a
menu of `CURRENCIES`, euros by default). Saved today (`useAddEntry`,
`src/hooks/finances/use-add-entry.ts`); a click on the entry edits the
day. An entry saved without a category but with a
description is then sent to the AI for one (`categorizeFinanceEntries`,
one plain call, after saving, so saving never waits). The ⋮ menu's
"Categorize N with Jarvis" does the month's uncategorized entries in one
call. **The AI is never called otherwise.**

- **Month view**: In / Out / Left, then a shadcn chart donut
  (`month-report.tsx`, recharts `Pie`, colours from `CATEGORIES`) of
  spending per category with the list next to it (% and, for euros, the
  budget: red when over), then income per category; one block per
  currency (euros first). This month (and later) also lists its entries
  (`entries-list.tsx`; a click edits: `entry-dialog.tsx`, delete confirms
  with `d` `d`). Closed months show only totals (`monthLines` /
  `totalsByCurrency` in `src/lib/finances/summary.ts`: entries for open
  months, `finance_months` for closed ones).
- **Closing a month** is the user's step, never automatic
  (`finances-months.server.ts`): once a new month starts (server's local
  day), the oldest past month with entries or pending charges is open
  (`openMonth`, in the data) and a banner (`close-month.tsx`) offers
  "Close <month>" (confirmed; refused while it has pending charges), which
  folds its entries into `finance_months` and deletes them. Until then
  `assertCanAdd` (in `insertEntry`, `editEntry`, `acceptPending`, so for
  Jarvis too) refuses anything dated this month or later, the Add pop-up
  saves on the open month's last day, and a closed month takes nothing new.
- **To accept** (`pending-list.tsx`, above the month): recurring charges
  that fell due, oldest first, with Skip / Accept. From
  `PAYMENT_REMIND_HOUR` (09:00, server's local time) on their day each is
  pushed once ("−€12.99 today · accept it in Finances", a tap opens
  `/finances`; `sendPaymentReminders`, run by the reminder tick for every
  profile, which queues first, so it works without opening the app); one
  from a day the server was off goes out late, since it still waits.
- **Carry-over**: what a month left (or overspent) carries into the next,
  per currency (`carriedInto` / `monthTotals` in `summary.ts`): the month
  view shows Carried over, In, Out and Left = carried + in − out.
- **Tabs** (shadcn `Tabs` under the banners): **Month** (the month view
  below; `m` / `M` / `t` come back to it), **Recurring** (`u`),
  **Budgets** (`b`) and **Savings** (`g`), on the page rather than in
  pop-ups.
- **Recurring** (`u`; `recurring-panel.tsx`; each due day
  waits in To accept): income first,
  then expenses, each with its schedule in words and the next day, the
  monthly totals in and out; click to edit, "Stop it" deletes; the form
  below: Expense / Income, name, amount, currency, category, first time,
  repeats every N days / weeks / months / years, the days of the month
  (rows of 1st…31st / Last × Day / Working day / Monday…), on a weekend,
  ends (never / on a day / after N times), and a preview of the next
  days.
- **Budgets** (`b`; `budgets-panel.tsx`): this month against each budget
  (`budgetLines` in `src/lib/finances/budgets.ts`, pure: euro expenses
  only): a `Progress` bar per category, most used first (warning colour
  from `BUDGET_WARN` 80%, red when over), what's left and where the month
  is heading at this pace ("on pace for", warning colour when that's over
  the budget), the total; then the budgets themselves: optional euro
  amount per expense category, saved on blur / Enter, empty = none. With
  ntfy set up, the reminder tick pushes a budget once it's nearly used up
  (80%) and again when it's over (100%), each once a month
  (`sendBudgetAlerts` in `finances-due.server.ts`; `alertedMonth` /
  `alertedLevel` on `finance_budgets`, cleared when the budget changes,
  Undo too); a tap opens `/finances`.
- **Savings** (`g`; `savings-panel.tsx`): savings accounts, places to
  keep money apart from the wallet (an emergency fund, holidays, a new
  car), apart from budgets (a monthly cap that resets). The total "In
  savings" per currency on top; each account shows its balance, or with
  a goal a `Progress` gauge (`success` colour once reached), "€x of €y ·
  n%" and what's to go; an amount field with **Put in** (Enter; an
  expense, category Savings, so it comes off what's left this month) and
  **Take out** (income, From savings; at most what's in it)
  (`moveSavingMoney`; saved today, or on the open month's last day). The
  pencil edits name, goal, currency and what's in it (a correction, not
  an entry); the trash (a bag "Bought it" once the goal is reached)
  deletes it (`d` `d`; what's in it stays spent). The form below adds
  one (name, optional goal, currency, already in it). The savings
  categories aren't in the category pickers (`pickableCategories`) nor
  in Budgets (`BUDGET_CATEGORIES`). Advice sees them.
- **Advice** (`r` or the header button, with an API key; `advice-dialog.tsx`
  → `getAdvice`): one plain call with the month asked about and the five
  before it, subscriptions, budgets, savings accounts and this month's entries, plus an
  optional question ("can I afford…"). The prompt assumes the user knows
  nothing about finance. The answer is shown as markdown and saved as a
  Chat conversation ("Carry on in Chat"); logged as `source: 'finances'`.
- **Jarvis** (`agent-finances.server.ts`, `FINANCE_TOOLS` in `ALL_TOOLS`):
  all of it, like the page. `add_money_entry` (picks a category itself),
  `list_finances` (with the carry-over, full schedules, `to_accept` with
  ids, `month_to_close`, `savings`, entries' `saving_id`),
  `update_money_entry`, `delete_money_entry`, `add_recurring` /
  `update_recurring` / `delete_recurring` (schedules as above),
  `set_budget`, `add_savings` / `update_savings` / `delete_savings`,
  `put_in_savings` / `take_from_savings`, `accept_due` / `skip_due` and
  `close_month` (only when asked); recorded as `finances` /
  `subscriptions` / `budgets` / `savings` / `pending` / `months` items in
  `changes.server.ts` (Undo; budgets have no id, so `recordBudget` keeps
  the category and the amount before, and `undoBudget` puts it back; a
  closed month keeps its entries and report in `recordMonthClose`, and
  `undoMonth` re-opens it; a change to a savings-linked entry also
  records the account before). `APP_PROMPT` also says how Finances works,
  so Jarvis can explain it. `isFinancePart` (`lib/assistant.ts`) maps
  these to Finances' query and page. So "Jarvis, spent 12 on lunch" or
  "put 200 in the car fund" works from any app's field.
  **Categories**: `create_money_category` / `rename_money_category`
  (recorded as `categories` items, Undo); the prompt says to always fit
  money under an existing category first and only make one when asked or
  nothing fits and it'll recur. `runAgent` adds `financeContextPrompt`:
  the user's own categories and **today's calendar** (strips over today,
  its time blocks; `calendarOnDays` in `finances-calendar.server.ts`),
  only when there are any; for another day `APP_PROMPT` says to check
  `list_calendar` / `list_time_blocks` first. Auto-categorize
  (`categorizeEntries`) sends each entry's day calendar too (and when it
  was saved, in the browser's `timeZone`). Both follow
  `CALENDAR_CATEGORY_RULE` (a beer during a holiday strip is Travel &
  holidays).
- Not in the global search or `@` references; `AssistantBox phonesOnly`
  (the field on phones, the panel on desktop). `callModel` takes an empty tool list for
  plain calls.

**Jarvis bar** (`components/jarvis-activity.tsx`, mounted once in
`__root.tsx`; store in `lib/jarvis-activity.ts`): while any Jarvis request
runs (the field, the panel, Chat, Advice — all through
`useCancelRequest`, which registers it), a small bar in the space above
the header says so with Stop (Esc too, when not typing); it survives
switching apps, so a request can be stopped from anywhere. One that
finished while its prompt was gone (another app) leaves "Open in Chat"
(or the error) for 5 s, or until dismissed; a stop shows "Stopped" for 3 s. Not a
toast: it stays put while the request runs and has its own Stop.

**Navbar** (`components/app-nav.tsx`, every app): one icon button per
app (`APPS`), the current one highlighted (`secondary`, `aria-current`),
its name in a shadcn `Tooltip` on hover and as the `aria-label`; no
labels, no scrolling. On phones (below `lg`) the header has none: the
apps are `PhoneNav`, a row of icon buttons at the bottom of the screen
under the Jarvis field (in the `MobileDock`; on Chat under its box, as
the dock's first row without a field), the current one highlighted.
The apps are in `APPS` order (the order Alt+H / Alt+L and the swipe go
through), 4 left and 4 right of a **mic in the middle**: bigger
(`size-12`), a filled circle in the primary colour (inverted), which works
the Jarvis mic on screen (the field's, or Chat's box) like that mic: a tap
opens the mic overlay, a hold records and sends on letting go, a hold
slid up to the lock goes hands free (the overlay); only there when a mic
is (`useMicAvailable`). A quick **swipe up** on the bar either
side of the mic (`useSwipeUp` in `app-nav.tsx`; not on the mic, whose
slide up locks it) opens the global search: `openGlobalSearch`
(`lib/global-search.ts`), answered by the page on screen
(`useGlobalSearchRequest`, in `useGlobalSearch` and Calendar / Chat /
Finances); the bar's sides are `touch-none`.

### Settings (every app's ⋮ menu)

`SettingsDialog` (`src/components/settings-dialog.tsx`) edits the
`settings` table: Assistant (provider select, API key, base URL (hidden for
Anthropic), model; hints follow the provider), Voice messages
(`VOICE_MESSAGES` On / Off: off hides the rest and the mic dictates;
speech-to-text API key, base URL, model, whose placeholder is the default
for the path in use: `DEFAULT_WHISPER_MODEL` with a key / URL, else
`DEFAULT_AUDIO_MODEL` through the OpenRouter key)
and Phone reminders
(ntfy topic, server, token, the app's public URL), plus "Send test
reminder". An empty field means "fall back to the env var / default"
(env values show as placeholders). **Secrets (`secret: true` in `SETTINGS`)
are write-only**: `viewSettings()` sends the browser only whether one is
set (`source`) and its last 4 characters; an empty secret field keeps it,
the ✕ button removes it. Saving invalidates `['settings']`,
`assistantEnabledQueryOptions` and `voiceEnabledQueryOptions`, so the field shows up without a restart.
No auth (like everything else): anyone on the LAN can change them, but
can't read the secrets back.

**Database** (`components/database-settings.tsx`, its own section above
the form, with its own actions): Local (the `DATABASE_PATH` file, as
always) plus any number of remote libSQL databases — one entry per Turso
database (name, `libsql://…` URL, token; a group token can be reused), so
several Turso databases can be switched between. Adding one connects and
creates its tables first (`createDatabase`); the pencil edits one (name,
URL, token: an empty token keeps the saved one, ✕ removes it; a new URL or
token must connect first, and if it's the one in use the data moves to the
new connection and the page reloads: `editDatabase`); **Use** switches every app
(`switchDatabase`, server-wide, remembered across restarts) and reloads
the page; the trash button forgets one (not the one in use; its data stays
in Turso). Each database holds its own data; switching copies nothing.
**Copy** (the copy button on every row but the one in use, confirmed in an
`AlertDialog`) replaces all the data in the database in use with that
one's, ids included (`copyDatabase` → `database-copy.server.ts`: every
table but `settings` / `databases`, in `TABLES` order, parents first, as
one `batch` on the raw client, so it's all or nothing), then reloads. Add
new data tables to `TABLES`. Settings, the database list and the
assistant / ntfy keys always stay in the local file. The assistant log
and chats follow the database in use; reminders come from every database
(`sendAllReminders`: the local file and each remote, in use or not, idle
ones on their own kept connections; with any remote set up, each reminder
names its database).

### Keyboard

**Every shortcut can be changed in the app.**

**hjkl everywhere** (`components/vim-keys.tsx`, mounted once in
`__root.tsx`; the `nav.*` shortcuts, listed after every app's own groups
in the help): in a menu, select list, tab strip or toggle group the keys
are sent on as ←↓↑→ / Home / End (`l` opens a submenu, `h` closes it);
in a list or grid marked `data-nav="list"` / `"grid"` (focusable items
`data-nav-item`, a row with several buttons `data-nav-row`) j / k step
(a grid: hjkl by column, `gridStep` in `lib/grid-nav.ts`), gg / G first /
last, past a list's end the key goes on; in a button group, dialog footer
or `data-nav-row` h / l move between buttons; with nothing focused the
first key enters the folder grid; in a dialog, once nobody else took
it, j / k scroll, gg / G top / bottom. `-` (`nav.parent`) or Shift+H
(`tree.collapseAll`, which collapses the tree) goes up a folder in the
grid. New lists: mark them, don't write another handler. `src/lib/shortcuts.ts` lists
them all (`SHORTCUT_DEFS`: id → scope, default key, label; e.g.
`tree.down`, `global.search`, `calendar.today`); the user's own keys are in
localStorage (`shortcuts`: id → key, per browser, like the theme) and are
changed in the shortcuts dialog (`?`): click a key, press the new one (Esc
cancels, the arrow puts the default back, "Reset all" at the bottom; two
live shortcuts on one changed key show "Same key as…"). A key is written
`j`, `G` (Shift+g), `Ctrl+k`, `Ctrl+O` (Ctrl+Shift+o), `Alt+h` (`comboOf`).
Enter, Esc, Tab, the arrows and the digits are fixed. Rules:

- Handlers never compare `e.key` to a shortcut's letter. One shortcut:
  `isShortcut(e, id)` (a key without Ctrl / Alt never counts while typing
  in a field). A `switch`: `shortcutKey(e, scopes)`, which returns the
  **default** key of the shortcut the pressed key is bound to, so cases
  stay written with the defaults (`case 'j':`); a default key whose
  shortcut moved elsewhere returns null. The default keys of the scopes
  passed together must be unique.
- Hints never spell a key: `<ShortcutKey id="…" />`
  (`components/shortcut-key.tsx`) in buttons and text,
  `useShortcutLabel(s)` for `Hint` labels.
- The help is one shared dialog (`components/shortcuts-dialog.tsx`,
  `ShortcutsHelp`); each app's `shortcuts-dialog.tsx` only lists its
  groups: rows with an `id` (changeable) and / or fixed `keys`.
- A new shortcut: add it to `SHORTCUT_DEFS`, handle it through the two
  functions above, and list it in the app's dialog.

The keys below are the defaults.

- Switch apps: `Alt+L` next, `Alt+H` previous, from anywhere (even
  while typing; not with a dialog / menu open). Wraps around; order
  follows `APPS`. One listener in `AppSwitcher` (`appSwitchStep` in
  `lib/shortcuts.ts`, matched on `e.code` since Alt changes the
  character on some layouts; `useAppSwitch`). The new app's page slides
  in like a Calendar month, sideways (next from the right), all but its
  `<header>` and `<footer>`, so the navbar, buttons, profile and version stay put (`slideIn` in
  `use-app-switch.ts`, once the router's `onRendered` fires; each part of
  `<main>` moved with `left`, not a transform, so the fixed Jarvis field
  stays put; off with reduced motion). `Shift+H` in the four trees
  only collapses all folders. On phones (below `lg`) a quick
  sideways **swipe** does the same (left = next, right = previous):
  `components/swipe-apps.tsx`, mounted once in `__root.tsx`, listening in
  the capture phase (the long-press rows stop their touches); not from
  fields, sideways scrollers, the screen's edges (the browser's back gesture), with a dialog / menu
  open or text selected; `data-no-swipe` opts an element out.
- Global (`src/lib/shortcuts.ts`): `Ctrl+K` search, `Ctrl+G` new folder
  (⌘ on macOS); new items are `a` in each tree. Avoid browser-reserved
  combos (Ctrl+L/N/T/W/F) when adding more. Ignored when the event was
  already handled (`defaultPrevented`), so the note editor can use Ctrl+B
  for bold.
- Bookmarks tree, vim-style (`src/hooks/bookmarks/use-tree-keyboard.ts`): `j/k` down/up, `h`
  collapse / go to parent, `l` expand / into first child, `gg`/`G` first/last, `n`/`N` next/previous visible link (wraps),
  `o`/`Enter` open or toggle, `a` new link in the hovered/focused folder
  (or the hovered link's folder), `F` add/remove favourite (hovered row, else
  focused), `1`–`9` open that favourite in a new tab, `r` edit, `d` delete (hovered row, else
  focused; confirms first), `/` search, `q` clear the search. Arrow keys
  mirror hjkl. `x` cuts a link, `p` pastes it into the focused folder /
  after the focused link (top level if nothing focused), `Esc` cancels
  (`src/hooks/bookmarks/use-cut-link.ts`; sticky toast while cut). Rows opt in with
  `data-tree-item`, `data-kind`, `data-id`, `data-parent-id` on their
  focusable element, and `data-tree-row` on the hover area (row + its menu).
- Notes tree, vim-style (`src/hooks/notes/use-tree-keyboard.ts`): `j/k` down/up, `h`
  collapse / go to parent, `l` expand / into first child,
  `gg`/`G` first/last, `n`/`N` next/previous visible note (wraps),
  `o`/`Enter` open or toggle, `a` new note in the hovered/focused folder
  (or the hovered note's folder), `e`/`r` edit, `1`–`8` open a recent / most
  viewed note, `d` delete (hovered row, else focused; confirms first), `/`
  search, `q` clear the search. Arrow keys mirror hjkl. `x` cuts a note,
  `p` pastes it into the focused folder / after the focused note (top level
  if nothing focused), `Esc` cancels (`src/hooks/notes/use-cut-note.ts`; sticky
  toast while cut). Rows opt in with `data-tree-item`, `data-kind`,
  `data-id`, `data-parent-id` on their focusable element, and
  `data-tree-row` on the hover area (row + its menu).
- Tasks tree (`src/hooks/tasks/use-tree-keyboard.ts`): the notes motions,
  but `a` new task (hovered folder, else top level), `c` complete/reopen
  (hovered, else focused), `t` open/completed view, `v` folders/list,
  `i` calendar, `d` or `Delete` delete, `1`–`9` Up next, `q` clears the
  search and the date filter.
- Contacts tree (`src/hooks/contacts/use-tree-keyboard.ts`): the bookmarks
  motions without favourites (`F`, `1`–`9`): `o`/Enter shows the contact,
  `a` new contact, `r` edit, `d` delete, `x`/`p` cut and paste
  (`src/hooks/contacts/use-cut-contact.ts`).
- Finances (`src/routes/finances.tsx`; help in
  `components/finances/shortcuts-dialog.tsx`): `a` opens the money
  pop-up (Enter saves), `m`/`M` next / previous month, `t` this
  month (all three on the Month tab), `u` the Recurring tab, `b` the
  Budgets tab, `g` the Savings tab, `r` advice, `z`, `f`, `?`,
  `Alt+H/L`.
- Calendar (`src/routes/calendar.tsx`; help in
  `components/calendar/shortcuts-dialog.tsx`): `v` day planner / month
  (see Day planner for its keys), `h`/`l` day, `k`/`j` week
  (arrows too), `m`/`M` (PageDown/PageUp) month, `b`/`e` (Home/End)
  beginning / end of the week — sent to DayPicker as the keys it already handles — `t` today, Enter/Space start / finish a
  range, `a` new strip, `i` the strip list, `n`/`N` focus the next /
  previous strip or task in date order (`byStart`; from the focused one,
  else the focused day or today; flips month, wraps; strips carry
  `data-strip-key`), `o` that day's tasks (navigates to
  `/tasks?day=YYYY-MM-DD`; Tasks' `validateSearch` takes it into its
  day filter and drops it from the URL, so the chip / `q` clear it), Esc
  cancels the range, `z`, `f`, `?`, `Alt+H/L`. The mouse wheel over the
  grid flips months (down = next; a grid that scrolls scrolls first;
  `WHEEL_STEP` / `WHEEL_PAUSE_MS`, so a trackpad burst is one flip); on
  touch a vertical swipe over it does the same (up = next; once the grid
  is at that end), the month following the finger (`PULL`, flips past
  `FLIP_PULL`, else springs back). Every month change slides the new
  month in from below (later) / above (earlier), `SLIDE_MS`, off with
  reduced motion (Web Animations on a wrapper, so DayPicker keeps focus). In the strip dialog,
  `h`/`l` (`k`/`j`) step through the colours (8 a row) and pick them, and
  the range picker takes `h`/`j`/`k`/`l`, `m`/`M` and `b`/`e` too (`sendDayKey` in
  `components/calendar/day-keys.ts`, shared with the month grid);
  Ctrl+Enter saves from anywhere in it (caught in capture on the form).
- Delete confirmations (every app): `d` presses Delete, so `d` `d`
  deletes (`useConfirmKey` in `src/hooks/use-confirm-key.ts`, the
  `global.confirm` shortcut; repeats of a held key are ignored).
- `z` opens the global search on every app (`useGlobalSearch`).
- **Ctrl+Enter** (⌘ on macOS) submits every form from any field (Done
  on the autosaving ones)
  (`submitOnModEnter` in `src/lib/submit-shortcut.ts`, as the `<form>`'s
  `onKeyDownCapture`, so it wins over the fields' own keys); the note
  editor has its own (Ctrl+Enter / Ctrl+S, save and preview). Use it on
  any new form.
- `f` opens the **app switcher** on every app (`components/app-switcher.tsx`,
  mounted once in `__root.tsx` with its own listener; off while typing or
  while any dialog / menu / listbox is open): the same Dialog + Command as
  the global search, listing `APPS` with the next app highlighted; type to
  filter, ↑/↓ (Ctrl+J/K) and Enter, or press the app's number (1–8).
  That's why Bookmarks' favourite key is `F`.
- `p` opens the **profile switcher** on every app
  (`components/profile-switcher.tsx`, mounted once in `__root.tsx` like the
  app switcher, also opened by the header's user icon): a Command dialog
  listing Local and the databases from Settings → Database, the next one
  highlighted, current marked; type, ↑/↓ and Enter, or its number, switches
  (`switchDatabase`, then the page reloads). Only switching: adding,
  editing and removing stay in Settings. In Bookmarks / Notes / Tasks /
  Contacts a tree's `p` pastes first when something is cut (`paste`
  returns false when nothing is, leaving the key to the switcher).
- **Toasts never hold the keys**: every shortcut (Alt+H / Alt+L, `f`,
  `p`, Shift+T, the trees' keys…) and the phone swipe work while one
  shows. Base UI gives a toast `role="dialog"`, so "is a dialog / menu
  open?" is always `overlayOpen()` (`app-switcher.tsx`), which leaves
  toasts out; never query `[role="dialog"]` alone. A swipe that starts on
  a toast only swipes the toast away. **Esc dismisses the toasts** (all of
  them; `components/toast-escape.tsx`, mounted once in `__root.tsx`); an
  Esc something else took (a dialog or menu, a tree's cut, stopping
  Jarvis) is left alone.
- `u` presses **Undo** on the newest notification that offers one
  (Jarvis's changes, a completed task): `ToastUndo` in
  `components/toast-escape.tsx`, the `global.undo` shortcut, caught in
  capture only while such a toast shows, so it beats Passwords' / Finances'
  own `u` just then. Not while typing or with a dialog / menu open.
- `Shift+T` cycles the theme (Light → Dark → System, with a toast) on
  every app: a listener in `ThemeToggle` (each header has one; off while
  typing or while a dialog / menu is open), `nextTheme` in `lib/theme.ts`.
- `@` in a free-text field opens the reference suggestions (see
  References); listed in every app's shortcuts help.
- Ctrl+` (`global.assistant`) toggles Jarvis: the panel opens / closes on
  desktop; the field (or Chat's box) is focused / left. `Esc` in the field
  blurs it too, so the tree keys work again.
- **Ctrl+Shift+O** (⌘⇧O; `isNewChatKey` in `lib/shortcuts.ts`) starts a
  new chat with Jarvis from anywhere, even while typing (not with a dialog
  open): on Chat a new chat, on desktop a new conversation in the panel
  (opening it), below `xl` it opens a new chat in Chat; the message box
  gets focus (`focusChatComposer`, `[data-chat-composer]`).
- `?` (or the header keyboard button) opens the app's shortcuts help
  (`src/components/<app>/shortcuts-dialog.tsx`), where the keys are also
  changed — keep its list in sync when adding or changing a shortcut.
- In search: `Enter`/`↓` jumps to the first row, `Esc` clears.
- All of it is off while a dialog is open or while typing in a field.

## Commands

```bash
pnpm dev            # dev server on http://localhost:3000
pnpm build          # production build -> .output/
pnpm start          # run the built server (reads .env.local; PORT env, default 3000)
pnpm db:generate    # write a migration after editing schema.ts
pnpm db:migrate     # apply migrations (the server also does this on start)
pnpm db:studio      # browse data
pnpm typecheck      # tsc --noEmit
pnpm lint           # eslint
pnpm format         # prettier --write + eslint --fix
pnpm generate-routes
pnpm version:patch  # / version:minor / version:major — bump, commit, tag vX.Y.Z
```

After any nontrivial change run `pnpm typecheck && pnpm lint && pnpm build`.
Treat `eslint --fix` output as untrusted — re-run `typecheck` afterwards.

## Environment

See `.env.example`. Nothing is required; overrides (`DATABASE_PATH`,
`VITE_APP_NAME`) go in `.env.local` (gitignored). The assistant and
reminder settings are normally set in the app (Settings…); the
`LLM_*` / `NTFY_*` / `PUBLIC_URL` env vars (server-only, never `VITE_`;
Docker passes them through `compose.yaml`) are only a fallback for
anything not saved there. Don't put `PORT` in
`.env.local` — Vite picks it up and moves the dev server off 3000.
Production uses port 8008: on Windows it's set by `scripts/start.ps1`, run
at logon by the `Essentials` Scheduled Task (`scripts/install-startup.ps1` /
`uninstall-startup.ps1` / `stop.ps1`); in Docker by the `Dockerfile` (data
in the `/data` volume, runs as uid 1000). `.github/workflows/docker.yml`
publishes the image to `ghcr.io/<owner>/<repo>` (i.e. `ghcr.io/liteblusky/essentials` once the repo is renamed) on every `v*` tag
(amd64 + arm64). Keep `.dockerignore` excluding `data/` and `.env*` so
personal data never lands in an image. Deploy steps for Docker, Windows,
Linux, macOS and NixOS are in the README — keep them in sync when changing
any of this. The **README is the user guide** (what the app is, installing,
deploying, running, configuring); everything for developers (stack,
commands, layout, migrations, releasing) is in `DEVELOPMENT.md`, linked
from it: keep developer content out of the README.

## Skill loading (TanStack Intent)

Before substantial work on a TanStack library, check for version-matched
guidance shipped with the installed package:

```bash
pnpm dlx @tanstack/intent@latest list
pnpm dlx @tanstack/intent@latest load <package>#<skill>
```
