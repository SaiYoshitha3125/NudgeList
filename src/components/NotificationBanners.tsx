import React from 'react';
import {
  AlarmClock,
  AlertTriangle,
  BellOff,
  Check,
  Globe,
  WifiOff,
  X,
} from 'lucide-react';
import type { InAppAlert, Reminder, Task } from '../types/models';
import type { NotificationPermissionState } from '../lib/notifications';
import { formatReminderDateTime } from '../lib/dateUtils';

interface NotificationBannersProps {
  isOnline: boolean;
  permissionState: NotificationPermissionState;
  dismissedPermissionBanner: boolean;
  onDismissPermissionBanner: () => void;
  timezoneNotice: { previous: string; current: string } | null;
  onResolveTimezone: (keepWallClock: boolean) => Promise<void>;
  missedReminders: Array<{ reminder: Reminder; task: Task }>;
  onDismissMissed: () => void;
  inAppAlerts: InAppAlert[];
  onAlertAction: (alert: InAppAlert, action: 'done' | 'snooze' | 'open' | 'dismiss') => void;
  onMissedAction: (task: Task, action: 'done' | 'snooze' | 'open') => void;
}

export const NotificationBanners: React.FC<NotificationBannersProps> = ({
  isOnline,
  permissionState,
  dismissedPermissionBanner,
  onDismissPermissionBanner,
  timezoneNotice,
  onResolveTimezone,
  missedReminders,
  onDismissMissed,
  inAppAlerts,
  onAlertAction,
  onMissedAction,
}) => {
  return (
    <>
      <div className="space-y-2.5">
        {/* Offline status notice */}
        {!isOnline && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 px-3.5 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <WifiOff className="h-4 w-4 shrink-0 text-amber-500" />
            <span>
              You are offline. NudgeList works locally — all tasks and changes are saved safely in
              IndexedDB.
            </span>
          </div>
        )}

        {/* Notification permission denied fallback banner */}
        {permissionState === 'denied' && !dismissedPermissionBanner && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
          >
            <div className="flex items-start gap-2">
              <BellOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                <strong>Browser notifications are blocked.</strong> NudgeList has switched to{' '}
                <strong>in-app reminder alerts</strong> so you won&apos;t miss due tasks while the
                app is open. You can re-enable browser notifications anytime in site settings.
              </span>
            </div>
            <button
              type="button"
              onClick={onDismissPermissionBanner}
              aria-label="Dismiss notification warning"
              className="rounded p-0.5 hover:bg-amber-200/60 dark:hover:bg-amber-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Timezone change detection banner */}
        {timezoneNotice && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-xs text-indigo-950 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200"
          >
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <span>
                Timezone changed from <strong>{timezoneNotice.previous}</strong> to{' '}
                <strong>{timezoneNotice.current}</strong>. How should upcoming reminders adjust?
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onResolveTimezone(true)}
                className="rounded-lg bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-700"
              >
                Keep local clock times (e.g. 9:00 AM)
              </button>
              <button
                type="button"
                onClick={() => onResolveTimezone(false)}
                className="rounded-lg bg-white px-2.5 py-1 font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100 dark:bg-slate-900 dark:text-indigo-300 dark:ring-indigo-800"
              >
                Keep original times
              </button>
            </div>
          </div>
        )}

        {/* Missed reminders while app was closed */}
        {missedReminders.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-950 dark:border-rose-900 dark:bg-rose-950/45 dark:text-rose-200"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                <span>
                  {missedReminders.length} overdue{' '}
                  {missedReminders.length === 1 ? 'reminder' : 'reminders'} missed while NudgeList
                  was closed
                </span>
              </div>
              <button
                type="button"
                onClick={onDismissMissed}
                aria-label="Dismiss missed reminders banner"
                className="rounded p-0.5 hover:bg-rose-200/60 dark:hover:bg-rose-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ul className="mt-2 space-y-1.5">
              {missedReminders.map(({ reminder, task }) => (
                <li
                  key={reminder.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 px-3 py-1.5 dark:bg-slate-900/80"
                >
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {task.title}
                    </span>
                    <span className="ml-2 text-[11px] text-rose-600 dark:text-rose-400">
                      Was due {formatReminderDateTime(reminder.scheduledFor)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onMissedAction(task, 'done')}
                      className="rounded bg-emerald-600 px-2 py-0.5 font-semibold text-white hover:bg-emerald-700"
                    >
                      Done
                    </button>
                    <button
                      type="button"
                      onClick={() => onMissedAction(task, 'snooze')}
                      className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900 hover:bg-amber-200 dark:bg-amber-900/60 dark:text-amber-100"
                    >
                      Snooze
                    </button>
                    <button
                      type="button"
                      onClick={() => onMissedAction(task, 'open')}
                      className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Open
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Live In-App Reminder Toasts (works whether notifications are granted or denied) */}
      {inAppAlerts.length > 0 && (
        <div
          aria-live="assertive"
          className="fixed bottom-20 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 lg:bottom-4"
        >
          {inAppAlerts.map((alert) => (
            <div
              key={alert.id}
              className={`rounded-2xl border p-3.5 shadow-xl backdrop-blur-md ${
                alert.urgent
                  ? 'border-rose-500 bg-rose-600 text-white'
                  : 'border-indigo-200 bg-white text-slate-900 dark:border-indigo-800 dark:bg-slate-900 dark:text-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlarmClock
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      alert.urgent ? 'text-white' : 'text-indigo-500'
                    }`}
                  />
                  <div>
                    <p className="text-xs font-bold">{alert.title}</p>
                    <p
                      className={`mt-0.5 text-xs ${
                        alert.urgent ? 'text-rose-100' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {alert.body}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onAlertAction(alert, 'dismiss')}
                  aria-label="Dismiss alert"
                  className="rounded p-0.5 opacity-80 hover:opacity-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-2.5 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onAlertAction(alert, 'done')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    alert.urgent
                      ? 'bg-white text-rose-700 hover:bg-rose-50'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" /> Done
                </button>
                <button
                  type="button"
                  onClick={() => onAlertAction(alert, 'snooze')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    alert.urgent
                      ? 'bg-rose-800 text-white hover:bg-rose-900'
                      : 'bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-200'
                  }`}
                >
                  Snooze
                </button>
                <button
                  type="button"
                  onClick={() => onAlertAction(alert, 'open')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    alert.urgent
                      ? 'bg-rose-500 text-white hover:bg-rose-400'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  Open
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
};
