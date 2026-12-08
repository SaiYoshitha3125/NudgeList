# NudgeList

**NudgeList** is an offline-first personal to-do and gentle-but-firm reminder Progressive Web App (PWA) built with React, TypeScript, Vite, Tailwind CSS, and IndexedDB (Dexie). It installs on phone and desktop, works 100% offline with zero backend in v1, and helps prevent task procrastination through smart snooze limits, 14-day task decay reviews, daily capacity warnings, and escalating reminders.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS 4, `lucide-react`
- **Local Storage:** IndexedDB via Dexie (`dexie`, `dexie-react-hooks`) — indexed on `dueDate`, `status`, `projectId`, and `*tags`
- **PWA & Offline:** Custom Service Worker (`src/sw.ts`) bundled via `vite-plugin-pwa` (`injectManifest`) + Workbox precaching & notification action handlers
- **Dates & NLP:** `date-fns` + `chrono-node`
- **Testing:** Vitest + `fake-indexeddb`

---

## Folder Structure

```text
todolist/
├── index.html                          # Entry HTML with PWA meta tags, favicon, and dark-mode base classes
├── package.json                        # Scripts (dev, build, preview, test, typecheck) and dependencies
├── tsconfig.json                       # Root TypeScript project references
├── tsconfig.app.json                   # App & WebWorker TypeScript strict config
├── tsconfig.node.json                  # Vite config TypeScript settings
├── vite.config.ts                      # Vite + React + Tailwind v4 + VitePWA (injectManifest + Web App Manifest)
├── public/
│   ├── favicon.svg                     # Crisp vector app icon
│   └── icons/
│       ├── icon-192.png                # 192x192 PWA install icon
│       ├── icon-512.png                # 512x512 PWA splash/install icon
│       └── icon-maskable-512.png       # 512x512 maskable Android adaptive icon
└── src/
    ├── main.tsx                        # React 19 entry point
    ├── index.css                       # Tailwind v4 import, class-based dark variant, accessible focus rings
    ├── sw.ts                           # Custom Service Worker: Workbox offline caching + escalating notifications (Done/Snooze/Open)
    ├── App.tsx                         # Main application shell, Dexie live queries, keyboard shortcuts, PWA install & SW sync
    ├── types/
    │   └── models.ts                   # TypeScript interfaces: Task, Subtask, RepeatRule, Project, Reminder, SnoozeEvent, Settings
    ├── db/
    │   ├── database.ts                 # Dexie schema (NudgeListDB), indexes, startup init & timezone change detection
    │   ├── taskService.ts              # Task/Subtask/Project CRUD, reminder escalation sync, recurring completion spawning
    │   ├── exportImport.ts             # Full IndexedDB JSON backup export & validated replace/merge import
    │   └── seed.ts                     # One-click realistic demo data (capacity overload, 3-snooze task, 16d decayed tasks, heatmap history)
    ├── lib/
    │   ├── dateUtils.ts                # Local YYYY-MM-DD / wall-clock helpers, friendly labels, timezone detection
    │   ├── nlParser.ts                 # Natural-language parser (chrono-node + recurrence + !P1-P3, #tags, @project, ~30m, energy)
    │   ├── recurrence.ts               # Recurrence engine (daily, weekly, monthly clamping, nth weekday, N days after completion)
    │   ├── notifications.ts            # SW registration, deduplicated heartbeat scheduler, missed-reminder reconciliation, timezone recovery
    │   ├── snooze.ts                   # Smart snooze presets (15m, after lunch, tonight, tomorrow 9am, custom) & 3-snooze hard limit
    │   ├── decay.ts                    # 14-day untouched task detector ("Still real?")
    │   ├── capacity.ts                 # Daily estimated-minutes summation, overload detection, priority-aware defer suggestions
    │   ├── analytics.ts                # Weekly report calculations (completion rate, streak, busiest weekday, most-postponed, 84-day heatmap)
    │   └── viewFilters.ts              # View selectors (Today, Upcoming, Overdue, Someday, Project, Tag), date grouping, global search
    ├── components/
    │   ├── Sidebar.tsx                 # Responsive desktop sidebar + mobile slide-over drawer with live view/project/tag counts
    │   ├── QuickAddBar.tsx             # Single-box natural-language quick add with interactive editable chips before saving
    │   ├── TaskCard.tsx                # Accessible task item with priority ring, metadata pills, snooze counter & inline subtasks
    │   ├── TaskModal.tsx               # Full create/edit task modal with all fields, subtasks, and recurrence rule builder
    │   ├── SnoozeModal.tsx             # Smart snooze picker and 3-snooze hard gate (Do Now / Reschedule with reason / Delete)
    │   ├── CapacityBanner.tsx          # Today capacity bar, overload warning banner, and one-click Move to Tomorrow actions
    │   ├── DecayReviewView.tsx         # "Still real?" review queue with Keep / Reschedule / Drop buttons
    │   ├── WeeklyReportView.tsx        # KPI cards, 12-week completion heatmap, weekday chart, and most-postponed list
    │   ├── FocusTimerBar.tsx           # "Do Now" countdown focus bar launched from cards or snooze-limit gate
    │   ├── NotificationBanners.tsx     # Offline banner, permission-denied fallback banner, timezone notice, missed reminders & live toasts
    │   ├── SettingsModal.tsx           # Theme, daily hours, snooze/decay limits, test alerts, JSON export/import, and sample data loader
    │   └── ShortcutsModal.tsx          # Desktop keyboard shortcuts reference overlay (`?`)
    └── tests/
        └── nudgelist.test.ts           # Vitest suite covering all 9 logic stages + IndexedDB round-trips
```

---

## Setup, Run, Test & Build

### Prerequisites
- Node.js 20+ and npm 10+

### 1. Install dependencies
```bash
npm install
```

### 2. Run in development mode
```bash
npm run dev
```
Open `http://localhost:5173`. Click **Load Sample Data** on the welcome screen (or in **Settings & Backup**) to immediately explore overload warnings, a 3/3 snoozed task, 14-day decayed tasks, and a populated Weekly Report heatmap.

### 3. Run automated tests & type-check
```bash
npm run typecheck
npm test
```

### 4. Production build & local PWA preview
```bash
npm run build
npm run preview
```
> Service Worker precaching and PWA installability are easiest to verify on `npm run preview` (`http://localhost:4173`) or over HTTPS in production.

---

## Android Mobile App (Android Studio)

NudgeList is packaged with **Capacitor** (`android/`) plus native `@capacitor/local-notifications` so escalating reminders (`T+0`, `+10m`, `+30m urgent`) with **Done / Snooze 15m / Open** buttons run via Android's native notification system even when the app is closed.

### Open & Run in Android Studio
1. **Open Android Studio** -> **Open** -> select the `android` folder inside this workspace:
   `c:\Users\yoshi\Downloads\todolist\android`
   *(Or from a terminal: `npm run android:open`)*
2. Wait for Android Studio's initial **Gradle Sync** to finish.
3. Choose an **Android Virtual Device (Emulator)** or plug in your Android phone (with **Developer Options -> USB Debugging** enabled).
4. Click the green **Run ▶** button in Android Studio to install and launch **NudgeList**.

### Whenever you edit the React/TypeScript code
Rebuild the web bundle and copy it into the Android project before hitting Run in Android Studio:
```bash
npm run android:sync
```

### Build an installable APK
In Android Studio: **Build -> Build Bundle(s) / APK(s) -> Build APK(s)** (output is in `android/app/build/outputs/apk/debug/app-debug.apk`).

---

## Deploy (Vercel or Netlify)

### Deploy to Vercel
1. Push this repository to GitHub/GitLab/Bitbucket.
2. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
3. Vercel auto-detects Vite:
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Click **Deploy**. Vercel serves over HTTPS automatically so the Service Worker, Web App Manifest, and Notifications work out of the box.

### Deploy to Netlify
1. Push this repository to GitHub/GitLab/Bitbucket (or drag-and-drop `dist/` into Netlify Drop).
2. In Netlify: **Add new site -> Import an existing project**:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
3. Click **Deploy site**.

---

## Stage-by-Stage Testing Guide

1. **Data model & storage:** Run `npm test` and inspect DevTools -> Application -> IndexedDB -> `NudgeListDB` (`tasks`, `projects`, `reminders`, `snoozeEvents`, `settings`). Export & import a JSON backup in **Settings & Backup**.
2. **Task CRUD:** Click **New Task**, fill every field (notes, due date, reminder time, P1–P3, tags, project, estimated minutes, energy, subtasks), save, reload the browser, toggle subtasks, edit, and delete.
3. **Views & Search:** Switch across Today (`1`), Upcoming (`2`), Overdue (`3`), Someday (`4`), Projects, and Tags; press `/` to search across titles, notes, tags, and subtasks.
4. **Natural-language parser:** Type `"call mom tomorrow 6pm"` or `"pay rent every 1st at 9am !P1 #bills ~15m high energy"` into Quick Add; verify the parsed chips, click a chip to edit it before saving, then press Enter.
5. **Recurrence:** Create a task with `"water plants 5 days after completion"` or `"meeting every 2nd Tuesday"`, check it off, and verify the next occurrence is generated with reset subtasks.
6. **Notifications & Service Worker:** Click **Enable Reminders** (or block notifications to test the amber in-app fallback banner), trigger **Send Test Alert** in Settings, or schedule a reminder 1 minute ahead to verify T+0, +10m, and +30m urgent escalations with `Done / Snooze / Open` actions. Set a reminder in the past and reload to test missed-reminder recovery.
7. **Smart snooze & 3-snooze limit:** Snooze a task 3 times via `15 min`, `After lunch (1pm)`, `Tonight (7pm)`, `Tomorrow 9am`, or `Custom`. On the 4th attempt, confirm snoozing is blocked and you must choose **Do Now**, **Reschedule with a written reason**, or **Delete**.
8. **Task decay & daily capacity:** In **Today**, add tasks exceeding your daily hour limit (or load demo data) to trigger the overload banner and test one-click **Tomorrow** deferral. Open **Still real?** (`5`) to test **Keep**, **Reschedule**, and **Drop**.
9. **Weekly report:** Open **Weekly Report** (`6`) to verify 7-day completion rate, streak count, busiest weekday chart, most-postponed tasks (with reasons), and the 12-week completion heatmap.
10. **Polish & PWA install:** Toggle dark mode (`D`), press `?` for keyboard shortcuts, run `npm run build && npm run preview`, toggle **Offline** in DevTools -> Network to confirm full offline operation, and click **Install App** to install on desktop/mobile.

---

## Known Limitations (v1) & What to Build in v2

### Known Limitations in v1 (No Backend)
- **Background reminder delivery while browser is completely closed:** Standard web Service Workers without a push server cannot wake up reliably on iOS/Android/desktop if the OS terminates the browser process. NudgeList mitigates this by scheduling SW timers while alive, running a deduplicated foreground heartbeat, and reconciling missed reminders into an Overdue/Missed banner on next open.
- **Single-device local storage:** All data lives in the browser's IndexedDB. Clearing site storage deletes local data unless backed up via JSON Export.
- **No cross-device sync:** Phone and desktop installations maintain independent local databases until a sync layer is added.
- **Notification action buttons on Safari/iOS:** Safari/iOS Web Push has partial support for interactive `NotificationAction` buttons; tapping the notification still opens the task directly in NudgeList.

### Roadmap for v2
1. **Optional E2E-encrypted Cloud Sync & Web Push Backend** (e.g. Supabase/Cloudflare Workers + VAPID Web Push) so escalating T+0 / +10m / +30m reminders wake the phone reliably even when the app is killed, and tasks sync seamlessly between phone and desktop.
2. **Calendar Two-Way Sync (ICS / Google Calendar)** to auto-deduct meeting hours from Daily Capacity.
3. **Energy-Aware Day Planning** suggesting High-Energy tasks during the user's peak morning/afternoon window and Low-Energy tasks during slumps.
4. **Recurring Subtask Templates & Drag-and-Drop Reordering** across Upcoming dates and projects.
5. **Voice Quick-Add** using Web Speech API for hands-free capture on mobile.
