import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertCircle,
  BarChart3,
  Bell,
  CalendarClock,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Keyboard,
  Menu,
  Moon,
  Plus,
  Search,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { db, DEFAULT_SETTINGS, initializeDatabase } from './db/database';
import {
  createProject,
  createTask,
  deleteProject,
  deleteTask,
  dropTask,
  moveTaskToTomorrow,
  toggleSubtask,
  toggleTaskComplete,
  touchTask,
  updateTask,
} from './db/taskService';
import { seedDemoData } from './db/seed';
import type {
  InAppAlert,
  Reminder,
  Settings,
  SnoozePreset,
  Task,
  ViewType,
} from './types/models';
import {
  computeViewCounts,
  filterTasksForView,
  groupTasksByDate,
} from './lib/viewFilters';
import {
  cancelTaskNotifications,
  checkNotificationPermissionAsync,
  fireTestNativeOrSwNotification,
  getNotificationPermission,
  initNativeNotifications,
  processDueReminders,
  realignRemindersForNewTimezone,
  reconcileMissedReminders,
  registerServiceWorker,
  requestNotificationPermission,
  syncPendingRemindersToSW,
  type NotificationPermissionState,
} from './lib/notifications';
import { isSnoozeBlocked, rescheduleWithReason, snoozeTask } from './lib/snooze';
import { todayDateString } from './lib/dateUtils';
import { Sidebar } from './components/Sidebar';
import { QuickAddBar } from './components/QuickAddBar';
import { TaskCard } from './components/TaskCard';
import { TaskModal } from './components/TaskModal';
import { SnoozeModal } from './components/SnoozeModal';
import { CapacityBanner } from './components/CapacityBanner';
import { DecayReviewView } from './components/DecayReviewView';
import { WeeklyReportView } from './components/WeeklyReportView';
import { SettingsModal } from './components/SettingsModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { FocusTimerBar } from './components/FocusTimerBar';
import { NotificationBanners } from './components/NotificationBanners';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function App() {
  // Reactive Dexie queries — automatically re-render on any IndexedDB change
  const tasks = useLiveQuery(() => db.tasks.toArray(), [], [] as Task[]);
  const projects = useLiveQuery(() => db.projects.toArray(), [], []);
  const snoozeEvents = useLiveQuery(() => db.snoozeEvents.toArray(), [], []);
  const dbSettings = useLiveQuery(() => db.settings.get('default'), []);
  const settings: Settings = dbSettings ?? DEFAULT_SETTINGS;

  // Navigation & UI state
  const [activeView, setActiveView] = useState<ViewType>('today');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modals & active interactive flows
  const [editingTask, setEditingTask] = useState<Task | null | undefined>(undefined);
  const [snoozingTask, setSnoozingTask] = useState<Task | null>(null);
  const [focusTask, setFocusTask] = useState<Task | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  // Edge-case & PWA state
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [permissionState, setPermissionState] = useState<NotificationPermissionState>(
    getNotificationPermission()
  );
  const [dismissedPermissionBanner, setDismissedPermissionBanner] = useState(false);
  const [timezoneNotice, setTimezoneNotice] = useState<{
    previous: string;
    current: string;
  } | null>(null);
  const [missedReminders, setMissedReminders] = useState<
    Array<{ reminder: Reminder; task: Task }>
  >([]);
  const [inAppAlerts, setInAppAlerts] = useState<InAppAlert[]>([]);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const quickAddRef = useRef<HTMLInputElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  // Apply theme class (dark/light/system) to <html>
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const useDark =
        settings.theme === 'dark' || (settings.theme === 'system' && media.matches);
      root.classList.toggle('dark', useDark);
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [settings.theme]);

  // Listen for online/offline & PWA install prompt events
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
    };
  }, []);

  // Handle SW notification actions (from postMessage or deep-link hash on open)
  const handleExternalNotificationAction = useCallback(
    async (action: string, taskId: string) => {
      const target = await db.tasks.get(taskId);
      if (!target) return;

      if (action === 'done') {
        await toggleTaskComplete(target.id);
        await cancelTaskNotifications(target.id);
        showToast(`Completed "${target.title}"`);
      } else if (action === 'snooze') {
        if (isSnoozeBlocked(target, settings.snoozeLimit)) {
          setSnoozingTask(target);
        } else {
          const in15 = new Date(Date.now() + 15 * 60 * 1000);
          await snoozeTask(target.id, in15, '15min', settings.snoozeLimit);
          showToast(`Snoozed "${target.title}" for 15 minutes`);
        }
      } else {
        setEditingTask(target);
      }
    },
    [settings.snoozeLimit, showToast]
  );

  // Initialize DB, register Service Worker, reconcile missed reminders, and start scheduler
  useEffect(() => {
    let active = true;
    let cleanupNativeNotifications = () => {};

    async function boot() {
      const init = await initializeDatabase();
      if (!active) return;

      if (init.timezoneChanged && init.previousTimezone) {
        setTimezoneNotice({
          previous: init.previousTimezone,
          current: init.currentTimezone,
        });
      }

      const perm = await checkNotificationPermissionAsync();
      if (active) setPermissionState(perm);

      cleanupNativeNotifications = await initNativeNotifications((action, taskId) => {
        void handleExternalNotificationAction(action, taskId);
      });

      await registerServiceWorker();

      // Surface any reminders missed while the app was closed
      const missed = await reconcileMissedReminders();
      if (active && missed.length > 0) {
        setMissedReminders(missed);
      }

      await syncPendingRemindersToSW();

      // Handle hash deep-link from notification click when app was closed
      if (window.location.hash.startsWith('#action=')) {
        const params = new URLSearchParams(window.location.hash.slice(1));
        const action = params.get('action');
        const taskId = params.get('taskId');
        if (action && taskId) {
          void handleExternalNotificationAction(action, taskId);
          window.history.replaceState(null, '', window.location.pathname);
        }
      }
    }

    void boot();

    // Heartbeat every 15s for due & escalating reminders
    const tick = async () => {
      const alerts = await processDueReminders();
      if (active && alerts.length > 0) {
        setInAppAlerts((prev) => {
          const existingIds = new Set(prev.map((a) => a.id));
          return [...prev, ...alerts.filter((a) => !existingIds.has(a.id))];
        });
      }
    };

    const interval = window.setInterval(() => void tick(), 15_000);
    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        void tick();
        void syncPendingRemindersToSW();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    // Service Worker -> client action channel
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | { type?: string; action?: string; taskId?: string }
        | undefined;
      if (data?.type === 'SW_NOTIFICATION_ACTION' && data.action && data.taskId) {
        void handleExternalNotificationAction(data.action, data.taskId);
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);

    return () => {
      active = false;
      cleanupNativeNotifications();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisChange);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [handleExternalNotificationAction]);

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (shortcutsOpen) setShortcutsOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (snoozingTask) setSnoozingTask(null);
        else if (editingTask !== undefined) setEditingTask(undefined);
        else if (searchQuery) setSearchQuery('');
        return;
      }

      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'q' || key === 'n') {
        e.preventDefault();
        quickAddRef.current?.focus();
      } else if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      } else if (key === 'd') {
        e.preventDefault();
        const isDark = document.documentElement.classList.contains('dark');
        void db.settings.update('default', { theme: isDark ? 'light' : 'dark' });
      } else if (key === '1') {
        setActiveView('today');
      } else if (key === '2') {
        setActiveView('upcoming');
      } else if (key === '3') {
        setActiveView('overdue');
      } else if (key === '4') {
        setActiveView('someday');
      } else if (key === '5') {
        setActiveView('decay');
      } else if (key === '6') {
        setActiveView('report');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingTask, searchQuery, settingsOpen, shortcutsOpen, snoozingTask]);

  // Derived collections
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const counts = useMemo(
    () => computeViewCounts(tasks, settings.decayDays),
    [tasks, settings.decayDays]
  );

  const visibleTasks = useMemo(
    () =>
      filterTasksForView(tasks, {
        view: activeView,
        selectedProjectId,
        selectedTag,
        searchQuery,
        showCompleted,
        decayDays: settings.decayDays,
      }),
    [
      tasks,
      activeView,
      selectedProjectId,
      selectedTag,
      searchQuery,
      showCompleted,
      settings.decayDays,
    ]
  );

  const todayOpenTasks = useMemo(() => {
    const today = todayDateString();
    return tasks.filter((t) => t.status === 'open' && t.dueDate === today);
  }, [tasks]);

  const upcomingGroups = useMemo(
    () => (activeView === 'upcoming' && !searchQuery ? groupTasksByDate(visibleTasks) : []),
    [activeView, searchQuery, visibleTasks]
  );

  // Handlers
  const handleSelectView = (view: ViewType, payload?: string) => {
    setSearchQuery('');
    setActiveView(view);
    if (view === 'project') {
      setSelectedProjectId(payload ?? null);
      setSelectedTag(null);
    } else if (view === 'tag') {
      setSelectedTag(payload ?? null);
      setSelectedProjectId(null);
    } else {
      setSelectedProjectId(null);
      setSelectedTag(null);
    }
  };

  const handleToggleComplete = async (task: Task) => {
    const result = await toggleTaskComplete(task.id);
    await cancelTaskNotifications(task.id);
    await syncPendingRemindersToSW();
    if (result?.nextOccurrence) {
      showToast(
        `Completed! Next occurrence scheduled for ${result.nextOccurrence.dueDate}.`
      );
    }
  };

  const handleDeleteTask = async (task: Task) => {
    await cancelTaskNotifications(task.id);
    await deleteTask(task.id);
    if (focusTask?.id === task.id) setFocusTask(null);
    showToast(`Deleted "${task.title}"`);
  };

  const handleSnooze = async (
    taskId: string,
    targetDate: Date,
    preset: Exclude<SnoozePreset, 'reschedule_limit'>
  ) => {
    const res = await snoozeTask(taskId, targetDate, preset, settings.snoozeLimit);
    showToast(`Snoozed "${res.task.title}" (${res.task.snoozeCount}/${settings.snoozeLimit})`);
  };

  const handleRescheduleWithReason = async (
    taskId: string,
    targetDate: Date,
    reason: string
  ) => {
    const res = await rescheduleWithReason(taskId, targetDate, reason);
    showToast(`Rescheduled "${res.task.title}" with note`);
  };

  const handleUpdateSettings = async (patch: Partial<Settings>) => {
    await db.settings.update('default', patch);
  };

  const handleRequestNotifications = async () => {
    const perm = await requestNotificationPermission();
    setPermissionState(perm);
    if (perm === 'granted') {
      await handleUpdateSettings({ notificationsEnabled: true });
      await syncPendingRemindersToSW();
      showToast('Browser notifications enabled!');
    } else if (perm === 'denied') {
      setDismissedPermissionBanner(false);
    }
  };

  const handleSendTestReminder = () => {
    const sampleTask = tasks.find((t) => t.status === 'open');
    const title = sampleTask?.title ?? 'Sample NudgeList reminder';
    const taskId = sampleTask?.id ?? 'test';

    if (permissionState === 'granted') {
      void fireTestNativeOrSwNotification(taskId, title);
    }

    setInAppAlerts((prev) => [
      ...prev,
      {
        id: `test-alert-${Date.now()}`,
        reminderId: `test-${Date.now()}`,
        taskId,
        title: `Test Alert: ${title}`,
        body: 'In-app fallback & notification action test (Done / Snooze / Open).',
        escalationLevel: 0,
        urgent: false,
        createdAt: new Date().toISOString(),
      },
    ]);
  };

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstallPrompt(null);
      showToast('NudgeList installed!');
    }
  };

  const handleAlertAction = async (
    alert: InAppAlert,
    action: 'done' | 'snooze' | 'open' | 'dismiss'
  ) => {
    setInAppAlerts((prev) => prev.filter((a) => a.id !== alert.id));
    if (action === 'dismiss' || alert.taskId === 'test') return;
    await handleExternalNotificationAction(action, alert.taskId);
  };

  const handleMissedAction = async (task: Task, action: 'done' | 'snooze' | 'open') => {
    setMissedReminders((prev) => prev.filter((m) => m.task.id !== task.id));
    await handleExternalNotificationAction(action, task.id);
  };

  // Current view title
  const viewHeading = useMemo(() => {
    if (searchQuery.trim()) return `Search: “${searchQuery.trim()}”`;
    switch (activeView) {
      case 'today':
        return 'Today';
      case 'upcoming':
        return 'Upcoming';
      case 'overdue':
        return 'Overdue';
      case 'someday':
        return 'Someday';
      case 'decay':
        return 'Still real?';
      case 'report':
        return 'Weekly Report';
      case 'project':
        return projectMap.get(selectedProjectId ?? '')?.name ?? 'Project';
      case 'tag':
        return `#${selectedTag ?? ''}`;
    }
  }, [activeView, projectMap, searchQuery, selectedProjectId, selectedTag]);

  const isDarkActive =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Sidebar */}
      <Sidebar
        activeView={activeView}
        selectedProjectId={selectedProjectId}
        selectedTag={selectedTag}
        projects={projects}
        counts={counts}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectView={handleSelectView}
        onCreateProject={async (name, color) => {
          await createProject(name, color);
        }}
        onDeleteProject={async (id) => {
          await deleteProject(id);
          if (selectedProjectId === id) setActiveView('today');
        }}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-6">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Global Search */}
            <div className="relative max-w-md flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={searchRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks, tags, notes... (/)"
                aria-label="Search tasks"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Right Action Controls */}
          <div className="flex shrink-0 items-center gap-1.5">
            {installPrompt && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Install App</span>
              </button>
            )}

            {permissionState === 'default' && (
              <button
                type="button"
                onClick={handleRequestNotifications}
                title="Enable browser reminders"
                className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                <Bell className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Enable Reminders</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setEditingTask(null)}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New Task</span>
            </button>

            <button
              type="button"
              onClick={() =>
                handleUpdateSettings({ theme: isDarkActive ? 'light' : 'dark' })
              }
              aria-label="Toggle dark mode"
              title="Toggle dark mode (D)"
              className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {isDarkActive ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="hidden rounded-xl p-2 text-slate-600 hover:bg-slate-100 sm:inline-flex dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Keyboard className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Main Workspace Container */}
        <main className="mx-auto w-full max-w-4xl flex-1 space-y-5 px-4 py-5 sm:px-6">
          {/* Edge-case & Notification Banners */}
          <NotificationBanners
            isOnline={isOnline}
            permissionState={permissionState}
            dismissedPermissionBanner={dismissedPermissionBanner}
            onDismissPermissionBanner={() => setDismissedPermissionBanner(true)}
            timezoneNotice={timezoneNotice}
            onResolveTimezone={async (keepWallClock) => {
              const count = await realignRemindersForNewTimezone(keepWallClock);
              setTimezoneNotice(null);
              showToast(
                keepWallClock
                  ? `Adjusted ${count} upcoming reminders to your new local clock.`
                  : 'Kept original reminder times.'
              );
            }}
            missedReminders={missedReminders}
            onDismissMissed={() => setMissedReminders([])}
            inAppAlerts={inAppAlerts}
            onAlertAction={handleAlertAction}
            onMissedAction={handleMissedAction}
          />

          {/* Active "Do Now" Focus Bar */}
          {focusTask && (
            <FocusTimerBar
              task={focusTask}
              onComplete={handleToggleComplete}
              onStop={() => setFocusTask(null)}
            />
          )}

          {/* Quick Add Natural Language Bar (shown on task views) */}
          {activeView !== 'report' && (
            <QuickAddBar
              inputRef={quickAddRef}
              projects={projects}
              defaultDueDate={activeView === 'today' ? todayDateString() : null}
              onAddTask={async (payload) => {
                await createTask({
                  ...payload,
                  projectId:
                    payload.projectId ??
                    (activeView === 'project' ? selectedProjectId : null),
                  tags:
                    activeView === 'tag' && selectedTag
                      ? Array.from(new Set([...payload.tags, selectedTag]))
                      : payload.tags,
                });
                await syncPendingRemindersToSW();
                showToast(`Added "${payload.title}"`);
              }}
            />
          )}

          {/* View Title & Completed Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {viewHeading}
              </h2>
              {activeView === 'today' && !searchQuery && counts.overdue > 0 && (
                <button
                  type="button"
                  onClick={() => handleSelectView('overdue')}
                  className="mt-0.5 text-xs font-semibold text-rose-600 hover:underline dark:text-rose-400"
                >
                  {counts.overdue} overdue {counts.overdue === 1 ? 'task' : 'tasks'} need attention →
                </button>
              )}
            </div>

            {activeView !== 'report' && activeView !== 'decay' && (
              <button
                type="button"
                onClick={() => setShowCompleted((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                {showCompleted ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showCompleted ? 'Hide completed' : 'Show completed'}
              </button>
            )}
          </div>

          {/* Daily Capacity Banner on Today view */}
          {activeView === 'today' && !searchQuery && (
            <CapacityBanner
              todayTasks={todayOpenTasks}
              dailyCapacityHours={settings.dailyCapacityHours}
              onChangeCapacity={async (hours) => {
                await handleUpdateSettings({ dailyCapacityHours: hours });
              }}
              onMoveToTomorrow={async (taskId) => {
                await moveTaskToTomorrow(taskId);
                await syncPendingRemindersToSW();
                showToast('Moved task to tomorrow');
              }}
              onMoveAllSuggested={async (taskIds) => {
                for (const id of taskIds) {
                  await moveTaskToTomorrow(id);
                }
                await syncPendingRemindersToSW();
                showToast(`Moved ${taskIds.length} tasks to tomorrow`);
              }}
            />
          )}

          {/* Active View Body */}
          {activeView === 'report' && !searchQuery ? (
            <WeeklyReportView tasks={tasks} snoozeEvents={snoozeEvents} />
          ) : activeView === 'decay' && !searchQuery ? (
            <DecayReviewView
              tasks={visibleTasks}
              projects={projects}
              decayDays={settings.decayDays}
              onKeep={async (id) => {
                await touchTask(id);
                showToast('Task kept and refreshed');
              }}
              onReschedule={async (id, dueDate) => {
                await updateTask(id, { dueDate, someday: false });
                showToast(`Rescheduled to ${dueDate}`);
              }}
              onDrop={async (id) => {
                await dropTask(id);
                showToast('Task dropped from your list');
              }}
            />
          ) : activeView === 'upcoming' && !searchQuery ? (
            upcomingGroups.length === 0 ? (
              <EmptyTaskState
                hasAnyTasks={tasks.length > 0}
                onLoadDemo={async () => {
                  await seedDemoData();
                  showToast('Loaded sample data!');
                }}
              />
            ) : (
              <div className="space-y-6">
                {upcomingGroups.map((group) => (
                  <section key={group.dateKey} className="space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {group.label} ({group.tasks.length})
                    </h3>
                    <div className="space-y-2">
                      {group.tasks.map((task) => (
                        <TaskCard
                          key={task.id}
                          task={task}
                          project={task.projectId ? projectMap.get(task.projectId) : undefined}
                          snoozeLimit={settings.snoozeLimit}
                          onToggleComplete={handleToggleComplete}
                          onEdit={(t) => setEditingTask(t)}
                          onSnooze={(t) => setSnoozingTask(t)}
                          onDelete={handleDeleteTask}
                          onToggleSubtask={(tid, sid) => void toggleSubtask(tid, sid)}
                          onFocusTask={(t) => setFocusTask(t)}
                          onSelectTag={(tag) => handleSelectView('tag', tag)}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )
          ) : visibleTasks.length === 0 ? (
            <EmptyTaskState
              hasAnyTasks={tasks.length > 0}
              onLoadDemo={async () => {
                await seedDemoData();
                showToast('Loaded sample data!');
              }}
            />
          ) : (
            <div className="space-y-2.5">
              {visibleTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  project={task.projectId ? projectMap.get(task.projectId) : undefined}
                  snoozeLimit={settings.snoozeLimit}
                  onToggleComplete={handleToggleComplete}
                  onEdit={(t) => setEditingTask(t)}
                  onSnooze={(t) => setSnoozingTask(t)}
                  onDelete={handleDeleteTask}
                  onToggleSubtask={(tid, sid) => void toggleSubtask(tid, sid)}
                  onFocusTask={(t) => setFocusTask(t)}
                  onSelectTag={(tag) => handleSelectView('tag', tag)}
                />
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white/95 py-2 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        {[
          { id: 'today' as ViewType, label: 'Today', icon: <Sun className="h-5 w-5" /> },
          { id: 'upcoming' as ViewType, label: 'Upcoming', icon: <CalendarClock className="h-5 w-5" /> },
          {
            id: 'overdue' as ViewType,
            label: 'Overdue',
            icon: <AlertCircle className="h-5 w-5" />,
            badge: counts.overdue,
          },
          { id: 'report' as ViewType, label: 'Report', icon: <BarChart3 className="h-5 w-5" /> },
        ].map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectView(item.id)}
              className={`relative flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium ${
                active
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge ? (
                <span className="absolute right-1.5 top-0 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Subtle Bottom Status Toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg lg:bottom-6 dark:bg-slate-100 dark:text-slate-900"
        >
          {toastMessage}
        </div>
      )}

      {/* Modals */}
      {editingTask !== undefined && (
        <TaskModal
          task={editingTask}
          projects={projects}
          defaultDueDate={activeView === 'today' ? todayDateString() : null}
          onSave={async (data) => {
            if (data.id) {
              await updateTask(data.id, data);
              showToast('Task updated');
            } else {
              await createTask(data);
              showToast(`Created "${data.title}"`);
            }
            await syncPendingRemindersToSW();
          }}
          onClose={() => setEditingTask(undefined)}
        />
      )}

      {snoozingTask && (
        <SnoozeModal
          task={snoozingTask}
          snoozeLimit={settings.snoozeLimit}
          onSnooze={handleSnooze}
          onRescheduleWithReason={handleRescheduleWithReason}
          onDoNow={(t) => setFocusTask(t)}
          onDelete={handleDeleteTask}
          onClose={() => setSnoozingTask(null)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          permissionState={permissionState}
          onUpdateSettings={handleUpdateSettings}
          onRequestNotifications={handleRequestNotifications}
          onSendTestReminder={handleSendTestReminder}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}
    </div>
  );
}

const EmptyTaskState: React.FC<{
  hasAnyTasks: boolean;
  onLoadDemo: () => Promise<void>;
}> = ({ hasAnyTasks, onLoadDemo }) => (
  <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
    <CheckCircle2 className="mx-auto h-10 w-10 text-indigo-500/80" />
    <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
      {hasAnyTasks ? 'Nothing here right now' : 'Welcome to NudgeList'}
    </h3>
    <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
      {hasAnyTasks
        ? 'Try Quick Add above (e.g., "call mom tomorrow 6pm") or switch views from the sidebar.'
        : 'Type a natural-language task above to get started, or load sample tasks to try capacity overload warnings, 3-snooze limits, 14-day decay, and the weekly heatmap.'}
    </p>
    {!hasAnyTasks && (
      <button
        type="button"
        onClick={onLoadDemo}
        className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
      >
        <Sparkles className="h-4 w-4" />
        Load Sample Data
      </button>
    )}
  </div>
);

export default App;
