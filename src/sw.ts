/// <reference lib="webworker" />

import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

// Immediately activate updated service worker and take control of clients
self.skipWaiting();
clientsClaim();

// Precache all build assets injected by vite-plugin-pwa for 100% offline launch
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST || []);

// Runtime fallback for navigation requests when offline
registerRoute(
  ({ request }) => request.mode === 'navigate',
  new NetworkFirst({
    cacheName: 'nudgelist-pages',
  })
);

// Cache icons and static media aggressively
registerRoute(
  ({ request }) =>
    request.destination === 'image' ||
    request.destination === 'font' ||
    request.destination === 'style',
  new CacheFirst({
    cacheName: 'nudgelist-assets',
  })
);

interface ScheduledReminderPayload {
  reminderId: string;
  taskId: string;
  title: string;
  notes?: string;
  scheduledFor: string;
  escalationLevel: 0 | 1 | 2;
  dedupeKey: string;
}

// Keep track of active SW timers & already-shown dedupe keys during SW lifetime
const activeTimers = new Map<string, ReturnType<typeof setTimeout>>();
const shownDedupeKeys = new Set<string>();

function buildNotificationPresentation(payload: ScheduledReminderPayload) {
  const { escalationLevel, title, notes } = payload;

  if (escalationLevel === 2) {
    return {
      notifTitle: `🚨 URGENT: ${title}`,
      body: notes
        ? `30m overdue reminder — ${notes}`
        : 'Untouched for 30 minutes. Complete, snooze, or open now.',
      requireInteraction: true,
    };
  }
  if (escalationLevel === 1) {
    return {
      notifTitle: `⏰ Follow-up: ${title}`,
      body: notes
        ? `10m since first reminder — ${notes}`
        : 'Still waiting on this task (10m escalation).',
      requireInteraction: false,
    };
  }
  return {
    notifTitle: `NudgeList: ${title}`,
    body: notes || 'Time to tackle this task.',
    requireInteraction: false,
  };
}

async function showEscalationNotification(payload: ScheduledReminderPayload): Promise<void> {
  if (shownDedupeKeys.has(payload.dedupeKey)) {
    return;
  }
  shownDedupeKeys.add(payload.dedupeKey);

  const { notifTitle, body, requireInteraction } = buildNotificationPresentation(payload);

  // NotificationAction[] is supported by Chromium/Edge/Android Web Push/SW notifications
  const options: NotificationOptions & {
    actions?: Array<{ action: string; title: string }>;
    renotify?: boolean;
  } = {
    body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: payload.dedupeKey, // Native deduplication key
    renotify: payload.escalationLevel > 0,
    requireInteraction,
    data: {
      taskId: payload.taskId,
      reminderId: payload.reminderId,
      escalationLevel: payload.escalationLevel,
      dedupeKey: payload.dedupeKey,
    },
    actions: [
      { action: 'done', title: 'Done' },
      { action: 'snooze', title: 'Snooze' },
      { action: 'open', title: 'Open' },
    ],
  };

  await self.registration.showNotification(notifTitle, options);
}

function clearTimersForTask(taskId: string) {
  for (const [key, timer] of activeTimers.entries()) {
    if (key.startsWith(`${taskId}:`)) {
      clearTimeout(timer);
      activeTimers.delete(key);
    }
  }
}

// Listen for scheduling & immediate-fire messages from the React app
self.addEventListener('message', (event) => {
  const data = event.data as
    | { type: 'SCHEDULE_REMINDERS'; reminders: ScheduledReminderPayload[] }
    | { type: 'FIRE_REMINDER_NOW'; reminder: ScheduledReminderPayload }
    | { type: 'CANCEL_TASK_REMINDERS'; taskId: string }
    | { type: 'SKIP_WAITING' }
    | undefined;

  if (!data) return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CANCEL_TASK_REMINDERS') {
    clearTimersForTask(data.taskId);
    return;
  }

  if (data.type === 'FIRE_REMINDER_NOW') {
    event.waitUntil(showEscalationNotification(data.reminder));
    return;
  }

  if (data.type === 'SCHEDULE_REMINDERS') {
    const now = Date.now();
    for (const rem of data.reminders) {
      if (shownDedupeKeys.has(rem.dedupeKey)) continue;
      const delay = new Date(rem.scheduledFor).getTime() - now;
      // Schedule short-horizon timers (up to 6 hours) inside the SW;
      // longer-horizon reminders are synced when the app wakes or next opens.
      if (delay >= 0 && delay <= 6 * 60 * 60 * 1000) {
        const existing = activeTimers.get(rem.dedupeKey);
        if (existing) clearTimeout(existing);
        const timer = setTimeout(() => {
          activeTimers.delete(rem.dedupeKey);
          void showEscalationNotification(rem);
        }, delay);
        activeTimers.set(rem.dedupeKey, timer);
      }
    }
  }
});

// Handle Done / Snooze / Open notification button clicks
self.addEventListener('notificationclick', (event) => {
  const action = event.action || 'open';
  const notifData = (event.notification.data ?? {}) as {
    taskId?: string;
    reminderId?: string;
  };
  event.notification.close();

  const taskId = notifData.taskId;
  if (!taskId) return;

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      if (windowClients.length > 0) {
        const client = windowClients[0];
        client.postMessage({
          type: 'SW_NOTIFICATION_ACTION',
          action,
          taskId,
          reminderId: notifData.reminderId,
        });
        if (action === 'open' || action === 'snooze') {
          await client.focus();
        }
      } else {
        // App is closed — open with deep-link hash so the client handles the action on boot
        const targetUrl = `/#action=${encodeURIComponent(action)}&taskId=${encodeURIComponent(taskId)}`;
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});
