# Personal Planner & Calendar — Project Plan

> Persistent project blueprint & progress tracker for this workspace. Any chat instance working on this repository should read this file first, build **one step at a time**, keep the design clean and calm, and follow the Git/GitHub commit workflow below.

---

## 1. Project Goal & Design Philosophy

- **What we are building:** A personal, standalone planner, calendar, and notes web app (PWA) for both phone and laptop, hosted and synced for **€0/month** via the Firebase Spark Plan.
- **UI Language:** English (`Tasks`, `Calendar`, `Year`, `Notes`, `Settings`).
- **Visual Style:** Calm, paper-first minimalist aesthetic — soft off-white/cream paper tones, clean typography, subtle hairline borders, and a single warm terracotta accent (inspired by Things 3 / iA Writer), with a **Light / Dark mode toggle** and no heavy box-in-box cards.
- **Scope Boundaries (Intentional Simplicity):**
  - Completely standalone — **no** Google Calendar OAuth sync and **no** push notifications, keeping setup, privacy, and maintenance minimal.
  - **No labels / categories** — keep tasks and views visually monochrome and distraction-free.
  - **No Inbox / Someday** — Today stays focused on the active day.
  - **Priority To-Do list instead of timeblocking** — reorder tasks by priority (drag-and-drop) and work top-to-bottom, paired with a calm collapsible Schedule timeline purely for timed calendar events/appointments.
  - **Yearly Plans have NO checkboxes** — they represent annual intentions, themes, and focus points to keep in mind, rather than another checklist.

---

## 2. Tech Stack & Local Environment Notes

- **Frontend:** React + TypeScript + Vite + Tailwind CSS + PWA (`vite-plugin-pwa`)
- **Backend / Sync (Step 7):** Firebase Spark Plan (free tier)
  - Firebase Authentication (Google Sign-In, locked to the user's UID)
  - Cloud Firestore (realtime sync across devices + offline persistence)
  - Firebase Hosting (static HTTPS hosting)
- **Windows Environment Notes:**
  - `node v24.21.0`, `npm 11.19.0`, and `git 2.55.0` are installed (`gh` CLI is not installed).
  - PowerShell ExecutionPolicy blocks `npm.ps1` / `npx.ps1`, so always invoke **`npm.cmd`** and **`npx.cmd`** instead of `npm` / `npx`.

---

## 3. Git, GitHub & AI Workflow Rules (For All Chat Instances)

1. **One step at a time:** Only implement the step currently agreed upon with the user. Do not jump ahead to later steps without user confirmation.
2. **Git & GitHub setup (Step 1):**
   - Initialize the repository on branch `main` (`git init -b main`).
   - Maintain a strict `.gitignore` — **never** commit `.env`, `.env.local`, `node_modules/`, `dist/`, or local Firebase credentials/secrets.
   - Connect to GitHub via `git remote add origin <repo-url>` once the user provides their GitHub repository URL.
3. **AI-managed commits after every verified step:**
   - Run verification (`npm.cmd run build` / TypeScript typecheck) and ensure it passes cleanly.
   - Update the `[ ]` → `[x]` checkboxes in this `PLAN.md` for the completed step.
   - Stage and commit all changes with a clear Conventional Commit message (e.g., `feat(step-1): initialize React + Vite + Tailwind app shell`).
   - Push to `origin/main` if the GitHub remote is configured, and report the commit hash and push status to the user.

---

## 4. Core Data Model (`schemaVersion: 1`) & Storage Architecture

Use a `StorageProvider` abstraction (`LocalStorageProvider` in Steps 1–6; `FirebaseStorageProvider` added in Step 7) so UI components stay storage-agnostic and JSON Export/Import works identically in both modes.

### Entities

- **`Task`**
  - `id: string`
  - `title: string`
  - `notes?: string`
  - `date: string` (`YYYY-MM-DD`)
  - `completed: boolean`
  - `completedDates?: string[]` (per-day completion tracking for recurring items)
  - `excludedDates?: string[]` (single-day skip dates for recurring items)
  - `order?: number` (priority order for to-dos worked top-to-bottom)
  - `startTime?: string` (`HH:mm` for timed calendar events on the Schedule timeline)
  - `durationMinutes?: number`
  - `recurrence?: { frequency: 'daily' | 'weekdays' | 'weekly' | 'monthly'; interval?: number; endDate?: string }`
  - `createdAt: string`
  - `updatedAt: string`
- **`YearPlan`** *(Intentions & Focus — **NO checkboxes**)*
  - `id: string`
  - `year: number`
  - `title: string`
  - `description: string`
  - `order: number`
  - `createdAt: string`
  - `updatedAt: string`
- **`DailyNote`**
  - Keyed by `date: string` (`YYYY-MM-DD`)
  - `content: string`
  - `updatedAt: string`
- **`KeepNote`** *(Google Keep-style standalone notes)*
  - `id: string`
  - `title: string`
  - `mode: 'text' | 'checklist'`
  - `content: string`
  - `checklistItems?: { id: string; text: string; checked: boolean }[]`
  - `color: string`
  - `pinned: boolean`
  - `createdAt: string`
  - `updatedAt: string`
- **`Preferences`**
  - `theme: 'light' | 'dark'`
  - `weekStartsOnMonday: boolean`
  - `yearFocusCollapsed: boolean`
  - `showTimeline: boolean`
- **`PlannerBackup`**
  - `{ schemaVersion: 1, exportedAt: string, data: { tasks, yearPlans, dailyNotes, keepNotes, preferences } }`

---

## 5. Step-by-Step Implementation Plan

### Step 1 — Project Setup, Git/GitHub Init, App Shell & Theme
- [x] Initialize Git repo (`main`), `.gitignore`, and link GitHub remote (when user supplies URL).
- [x] Scaffold React + TypeScript + Vite + Tailwind CSS in `c:\Users\Hypertana\Documents\Planner`.
- [x] Configure warm minimalist palette, typography, and Light/Dark mode toggle.
- [x] Build responsive app shell: desktop sidebar (`Today`, `Week`, `Month`, `Year`, `Notes`, `Settings`, plus collapsible `Year Focus` placeholder) and mobile bottom tab bar.
- [x] Define TypeScript types (`src/types/planner.ts`) and `LocalStorageProvider` (`src/storage/`).
- [x] Verify build (`npm.cmd run build`) & commit (`feat(step-1): ...`).

### Step 2 — Today View (Priority To-Dos, Schedule Toggle, Rollover & Daily Note)
- [x] Calm single-line date header (`Today` + clickable date picker, `< >`, and conditional `Back to today`).
- [x] Paper-first Priority To-Do list: inline quick add, check off, click to edit/delete/notes, and drag-and-drop vertical priority reordering (plus up/down controls in modal).
- [x] Compact rollover bar: detect unfinished to-dos from previous dates and move them to Today in 1 click (or review individually).
- [x] Calm Day Schedule timeline (`08:00`–`20:00` default, single hairline per hour) via a `Tasks / Schedule` segmented toggle on both mobile and desktop: click a slot to add a timed event, drag vertically to reschedule.
- [x] Borderless, auto-saving Daily Note field directly on the paper canvas beneath the day's tasks.
- [x] Verify build & commit (`refactor(step-2): ...`).

### Step 3 — Navigation Restructure, Recurrence, Week View & Month Calendar
- [x] Restructure primary navigation to 5 domain tabs: `Tasks` (`Day | Week`), `Calendar` (`Day | Week | Month`), `Year`, `Notes`, `Settings`.
- [x] Recurrence rules (`Daily`, `Weekdays`, `Weekly`, `Monthly` + optional `End date`) for both to-dos and timed events, with independent per-day completion state and `Skip this day` support.
- [x] Tasks Week View (vertical 7-day priority task list with drag-and-drop rescheduling) & Calendar Week View (desktop 7-column hourly grid + mobile 7-day agenda).
- [x] Calendar Month View: desktop event chips + mobile Google Calendar-style dots; clicking a day opens that date in `Calendar → Day`.
- [x] Verify build & commit (`feat(step-3): ...`).

### Step 4 — Year Plans (Focus Board)
- [x] Year View with year switcher (e.g., 2026, 2027) and inline-editable editorial blocks for yearly intentions/plans (**no checkboxes** — title, notes/description, reorderable).
- [x] Wire up the subtle, collapsible **Year Focus** section in the desktop sidebar so current-year intentions stay gently visible.
- [x] Verify build & commit (`feat(step-4): ...`).

### Step 5 — Notes Tab (Connected Paper Notes)
- [x] Calm vertical list of freeform text notes showing title and content preview, with title search bar and pin-to-top support.
- [x] Full-width auto-saving writing view with `@`-mention autocomplete and clickable note links in both Notes and Task/Calendar descriptions, plus `"Linked from"` backlinks.
- [x] Verify build & commit (`feat(step-5): ...`).

### Step 6 — Data Export & Import (JSON Backup)
- [x] Export Data in Settings: download `planner-backup-YYYY-MM-DD.json` with full `schemaVersion: 1` payload.
- [x] Import Data in Settings: validate JSON schema, display summary counts (tasks, year plans, daily notes, keep notes), and offer **Merge** or **Replace** (with confirmation dialog).
- [x] Verify round-trip export → import & commit (`feat(step-6): ...`).

### Step 7 — Free Firebase Sync, Mobile PWA & Hosting
- [x] Configure Firebase SDK (`Auth` with Google Sign-In, `Firestore` with offline persistence) via `.env.local` (kept out of git) and add `FirebaseStorageProvider` + optional initial upload from local data.
- [x] Provide strict `firestore.rules` restricting all read/write access to `request.auth.uid == userId`.
- [x] Configure PWA (`vite-plugin-pwa`, manifest, app icons, offline caching) for iOS/Android home screen install.
- [x] Add Firebase Hosting config (`firebase.json`) and step-by-step deploy instructions for the free Spark Plan.
- [x] Verify build & commit (`feat(step-7): ...`).

### Step 8 — Nested Folders in Notes
- [x] Add `folder?: string` to `KeepNote` and `noteFolders: string[]` to `PlannerData`, with full support in `LocalStorageProvider`, `FirebaseStorageProvider`, and JSON backup/restore.
- [x] Build a calm, collapsible nested folder tree in `NotesView` (create folder/subfolder, inline rename, safe delete with move-to-root or delete-notes choice, move notes between folders, and cross-folder search with folder badges).
- [x] Allow moving the currently open note between folders from `NoteEditor`.
- [x] Verify build & commit (`feat(step-8): ...`).

### Step 9 — Notes Graph View (Connected Web)
- [ ] Add a `List | Graph` toggle in `NotesView` powered by `d3-force` on HTML5 Canvas matching the paper-first light/dark aesthetic.
- [ ] Support `All | Notes | Daily` filtering, an orphan-notes toggle, search highlighting (dim non-matches), zoom/pan/drag, hover highlighting, and click-to-preview bar with `Open note` action (double-click opens directly).
- [ ] Verify build & commit (`feat(step-9): ...`).

### Step 10 — Obsidian Vault Import & Export
- [ ] Add **Obsidian** import/export section in `SettingsView`: import a folder (`webkitdirectory`), `.md` files, or `.zip`; export all notes + folder tree to a `.zip` vault.
- [ ] Convert `[[Title]]` / `[[Title|alias]]` ↔ `@Title` on import/export, map `YYYY-MM-DD.md` to Daily Notes, ignore `.obsidian/` and `.trash/`, preserve YAML frontmatter invisibly (`frontmatter?: string`) for lossless round-trips, and show a pre-import preview with skip/overwrite conflict options.
- [ ] Verify build & commit (`feat(step-10): ...`).
