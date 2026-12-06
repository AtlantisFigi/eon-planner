# Personal Planner & Calendar — Project Plan

> Persistent project blueprint & progress tracker for this workspace. Any chat instance working on this repository should read this file first, build **one step at a time**, keep the design clean and calm, and follow the Git/GitHub commit workflow below.

---

## 1. Project Goal & Design Philosophy

- **What we are building:** A personal, standalone planner, calendar, and notes web app (PWA) for both phone and laptop, hosted and synced for **€0/month** via the Firebase Spark Plan.
- **UI Language:** English (`Today`, `Week`, `Month`, `Year`, `Notes`, `Settings`).
- **Visual Style:** Warm, calm minimalist aesthetic — soft off-white/cream paper tones, clean typography, subtle hairline borders, and soft pastel category labels (inspired by Sunsama / Things 3), with a **Light / Dark mode toggle**.
- **Scope Boundaries (Intentional Simplicity):**
  - Completely standalone — **no** Google Calendar OAuth sync and **no** push notifications, keeping setup, privacy, and maintenance minimal.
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
  - `date: string | null` (`YYYY-MM-DD`, or `null` for **Inbox / Someday**)
  - `completed: boolean`
  - `completedDates?: string[]` (per-day completion tracking for recurring items)
  - `startTime?: string` (`HH:mm` for timed calendar events / timeblocking)
  - `durationMinutes?: number`
  - `categoryId?: string`
  - `recurrence?: { frequency: 'daily' | 'weekdays' | 'weekly' | 'monthly'; interval?: number; endDate?: string }`
  - `createdAt: string`
  - `updatedAt: string`
- **`YearPlan`** *(Intentions & Focus — **NO checkboxes**)*
  - `id: string`
  - `year: number`
  - `title: string`
  - `description: string`
  - `categoryId?: string`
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
- **`Category`**
  - `id: string`
  - `name: string`
  - `color: string` (soft pastel token)
  - `order: number`
  - Defaults: `Work`, `Personal`, `Health`, `Study`
- **`Preferences`**
  - `theme: 'light' | 'dark'`
  - `weekStartsOnMonday: boolean`
  - `yearFocusCollapsed: boolean`
- **`PlannerBackup`**
  - `{ schemaVersion: 1, exportedAt: string, data: { tasks, yearPlans, dailyNotes, keepNotes, categories, preferences } }`

---

## 5. Step-by-Step Implementation Plan

### Step 1 — Project Setup, Git/GitHub Init, App Shell & Theme
- [x] Initialize Git repo (`main`), `.gitignore`, and link GitHub remote (when user supplies URL).
- [x] Scaffold React + TypeScript + Vite + Tailwind CSS in `c:\Users\Hypertana\Documents\Planner`.
- [x] Configure warm minimalist palette, typography, pastel category tokens, and Light/Dark mode toggle.
- [x] Build responsive app shell: desktop sidebar (`Today`, `Week`, `Month`, `Year`, `Notes`, `Settings`, plus collapsible `Year Focus` placeholder) and mobile bottom tab bar.
- [x] Define TypeScript types (`src/types/planner.ts`) and `LocalStorageProvider` (`src/storage/`).
- [x] Verify build (`npm.cmd run build`) & commit (`feat(step-1): ...`).

### Step 2 — Today View (To-Dos, Timeblocking, Inbox, Rollover & Daily Note)
- [ ] Date navigation header (`< Today >`, quick jump to Today).
- [ ] Daily To-Do list: add, check off, edit, delete, assign category label.
- [ ] Rollover banner/action: detect unfinished tasks from previous dates and move them to Today with 1 click.
- [ ] Inbox / Someday panel: capture undated tasks and move them to Today (or any date) in 1 click.
- [ ] Day Timeline & Timeblocking: hourly schedule view, add timed calendar items, and assign/drag a to-do onto a time slot (desktop drag-and-drop + mobile quick time picker).
- [ ] Auto-saving Daily Note / journal field at the bottom of the day.
- [ ] Verify build & commit (`feat(step-2): ...`).

### Step 3 — Recurrence, Week View & Month Calendar
- [ ] Recurrence rules (`Daily`, `Weekdays`, `Weekly`, `Monthly`) for both to-dos and timed events, with independent per-day completion state.
- [ ] Week View: 7-day layout showing tasks and timed items per day, with easy rescheduling across days.
- [ ] Month Calendar: clean grid with pastel category dots/item previews; clicking a day opens that date in Today/Day view.
- [ ] Verify build & commit (`feat(step-3): ...`).

### Step 4 — Year Plans (Focus Board) & Categories
- [ ] Year View with year switcher (e.g., 2026, 2027) and clean cards for yearly intentions/plans (**no checkboxes** — title, notes/description, optional category color, reorderable).
- [ ] Wire up the subtle, collapsible **Year Focus** section in the desktop sidebar and mobile header so current-year intentions stay gently visible.
- [ ] Category management in Settings (add, rename, recolor, delete pastel labels).
- [ ] Verify build & commit (`feat(step-4): ...`).

### Step 5 — Notes Tab (Google Keep-style)
- [ ] Responsive masonry card grid for standalone notes.
- [ ] Create/edit freeform text notes or quick checklist notes, choose subtle pastel card colors, pin/unpin notes to top, and instant search/filter.
- [ ] Verify build & commit (`feat(step-5): ...`).

### Step 6 — Data Export & Import (JSON Backup)
- [ ] Export Data in Settings: download `planner-backup-YYYY-MM-DD.json` with full `schemaVersion: 1` payload.
- [ ] Import Data in Settings: validate JSON schema, display summary counts (tasks, year plans, daily notes, keep notes, categories), and offer **Merge** or **Replace** (with confirmation dialog).
- [ ] Verify round-trip export → import & commit (`feat(step-6): ...`).

### Step 7 — Free Firebase Sync, Mobile PWA & Hosting
- [ ] Configure Firebase SDK (`Auth` with Google Sign-In, `Firestore` with offline persistence) via `.env.local` (kept out of git) and add `FirebaseStorageProvider` + optional initial upload from local data.
- [ ] Provide strict `firestore.rules` restricting all read/write access to `request.auth.uid == userId`.
- [ ] Configure PWA (`vite-plugin-pwa`, manifest, app icons, offline caching) for iOS/Android home screen install.
- [ ] Add Firebase Hosting config (`firebase.json`) and step-by-step deploy instructions for the free Spark Plan.
- [ ] Verify build & commit (`feat(step-7): ...`).
