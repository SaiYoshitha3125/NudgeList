import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { EscalationLevel, InAppAlert, Reminder, Task } from '../types/models';
import { db, type NudgeListDB } from '../db/database';
import { combineDateAndWallTime, getCurrentTimezone } from './dateUtils';
import { syncTaskReminders } from '../db/taskService';

export type NotificationPermissionState = NotificationPermission | 'unsupported';

const NATIVE_ACTION_TYPE_ID = 'NUDGELIST_REMINDER';
const CHANNEL_DEFAULT = 'nudgelist-reminders';
const CHANNEL_URGENT = 'nudgelist-urgent';

// In-memory dedupe guard so rapid ticks or multi-tab sync never double-fire
const firedInSession = new Set<string>();

/** Returns true when running inside the Capacitor native Android/iOS wrapper */
export function isNativeMobile(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** Deterministic positive 32-bit integer ID from a string dedupeKey for Android NotificationManager */
function hashDedupeKeyToInt(key: string): number {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 2_000_000_000 || 1;
}

export function getNotificationPermission(): NotificationPermissionState {
  if (isNativeMobile()) {
    return 'default'; // Resolved asynchronously via checkNotificationPermissionAsync
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function checkNotificationPermissionAsync(): Promise<NotificationPermissionState> {
  if (isNativeMobile()) {
    try {
      const status = await LocalNotifications.checkPermissions();
      if (status.display === 'granted') return 'granted';
      if (status.display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'unsupported';
    }
  }
  return getNotificationPermission();
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (isNativeMobile()) {
    try {
      const status = await LocalNotifications.requestPermissions();
      if (status.display === 'granted') return 'granted';
      if (status.display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'denied';
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

/**
 * Configure native Android notification channels & Done/Snooze/Open action buttons.
 * No-op on web browsers.
 */
export async function initNativeNotifications(
  onAction: (action: string, taskId: string) => void
): Promise<() => void> {
  if (!isNativeMobile()) return () => {};

  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_DEFAULT,
      name: 'Task Reminders',
      description: 'Scheduled NudgeList task reminders and 10-minute follow-ups',
      importance: 4, // HIGH
      visibility: 1,
      vibration: true,
    });

    await LocalNotifications.createChannel({
      id: CHANNEL_URGENT,
      name: 'Urgent Escalations',
      description: '30-minute urgent escalations for untouched reminders',
      importance: 5, // MAX
      visibility: 1,
      vibration: true,
    });

    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: NATIVE_ACTION_TYPE_ID,
          actions: [
            { id: 'done', title: 'Done' },
            { id: 'snooze', title: 'Snooze 15m' },
            { id: 'open', title: 'Open', foreground: true },
          ],
        },
      ],
    });

    const handle = await LocalNotifications.addListener(
      'localNotificationActionPerformed',
      (event) => {
        const extra = (event.notification.extra ?? {}) as { taskId?: string };
        const taskId = extra.taskId;
        if (!taskId) return;
        const actionId =
          event.actionId === 'tap' || !event.actionId ? 'open' : event.actionId;
        onAction(actionId, taskId);
      }
    );

    return () => {
      void handle.remove();
    };
  } catch (err) {
    console.warn('[NudgeList] Native notification init skipped:', err);
    return () => {};
  }
}

/** Register our custom PWA Service Worker (web only; Android uses native Capacitor WebView + LocalNotifications) */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (isNativeMobile()) return null;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const swUrl = import.meta.env.DEV ? '/dev-sw.js?dev-sw' : '/sw.js';
    const reg = await navigator.serviceWorker.register(swUrl, {
      type: import.meta.env.DEV ? 'module' : 'classic',
      scope: '/',
    });
    return reg;
  } catch (err) {
    console.warn('[NudgeList] Service worker registration skipped:', err);
    return null;
  }
}

/** Post a message to the active service worker if available (web) */
export async function postToServiceWorker(message: unknown): Promise<boolean> {
  if (isNativeMobile()) return false;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const worker = reg.active ?? navigator.serviceWorker.controller;
    if (!worker) return false;
    worker.postMessage(message);
    return true;
  } catch {
    return false;
  }
}

/** Cancel any pending native Android notifications belonging to a task */
export async function cancelTaskNotifications(
  taskId: string,
  database: NudgeListDB = db
): Promise<void> {
  await postToServiceWorker({ type: 'CANCEL_TASK_REMINDERS', taskId });

  if (!isNativeMobile()) return;
  try {
    const taskReminders = await database.reminders.where('taskId').equals(taskId).toArray();
    if (taskReminders.length === 0) return;
    await LocalNotifications.cancel({
      notifications: taskReminders.map((r) => ({ id: hashDedupeKeyToInt(r.dedupeKey) })),
    });
  } catch (err) {
    console.warn('[NudgeList] Native cancel failed:', err);
  }
}

/**
 * Sync all upcoming pending reminders to:
 * - Native Android LocalNotifications (when running in Capacitor Android — works even when app is closed!)
 * - Service Worker timers (when running in Web/PWA)
 */
export async function syncPendingRemindersToSW(database: NudgeListDB = db): Promise<void> {
  const pending = await database.reminders.where('status').equals('pending').toArray();
  if (pending.length === 0) return;

  const taskIds = Array.from(new Set(pending.map((r) => r.taskId)));
  const tasks = await database.tasks.bulkGet(taskIds);
  const taskMap = new Map<string, Task>();
  for (const t of tasks) {
    if (t && t.status === 'open') taskMap.set(t.id, t);
  }

  const payloads = pending
    .filter((r) => taskMap.has(r.taskId))
    .map((r) => {
      const task = taskMap.get(r.taskId)!;
      return {
        reminderId: r.id,
        taskId: r.taskId,
        title: task.title,
        notes: task.notes,
        scheduledFor: r.scheduledFor,
        escalationLevel: r.escalationLevel,
        dedupeKey: r.dedupeKey,
      };
    });

  if (isNativeMobile()) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return;

      const nowMs = Date.now();
      const futurePayloads = payloads.filter(
        (p) => new Date(p.scheduledFor).getTime() > nowMs
      );
      if (futurePayloads.length === 0) return;

      await LocalNotifications.schedule({
        notifications: futurePayloads.map((p) => {
          const { prefix, body } = buildAlertBody(p.escalationLevel, p.notes ?? '');
          return {
            id: hashDedupeKeyToInt(p.dedupeKey),
            title: `${prefix}${p.title}`,
            body,
            schedule: {
              at: new Date(p.scheduledFor),
              allowWhileIdle: true,
            },
            channelId: p.escalationLevel === 2 ? CHANNEL_URGENT : CHANNEL_DEFAULT,
            actionTypeId: NATIVE_ACTION_TYPE_ID,
            extra: {
              taskId: p.taskId,
              reminderId: p.reminderId,
              escalationLevel: p.escalationLevel,
            },
          };
        }),
      });
    } catch (err) {
      console.warn('[NudgeList] Native schedule sync failed:', err);
    }
    return;
  }

  await postToServiceWorker({
    type: 'SCHEDULE_REMINDERS',
    reminders: payloads,
  });
}

/** Fire an immediate test notification on native Android or Web SW */
export async function fireTestNativeOrSwNotification(
  taskId: string,
  title: string
): Promise<void> {
  if (isNativeMobile()) {
    try {
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2_000_000_000),
            title: `NudgeList: ${title}`,
            body: 'Native Android reminder test with Done, Snooze, and Open actions.',
            schedule: { at: new Date(Date.now() + 1000), allowWhileIdle: true },
            channelId: CHANNEL_DEFAULT,
            actionTypeId: NATIVE_ACTION_TYPE_ID,
            extra: { taskId, reminderId: 'test' },
          },
        ],
      });
    } catch (err) {
      console.warn('[NudgeList] Native test notification failed:', err);
    }
    return;
  }

  await postToServiceWorker({
    type: 'FIRE_REMINDER_NOW',
    reminder: {
      reminderId: `test-${Date.now()}`,
      taskId,
      title,
      notes: 'Escalation preview with Done / Snooze / Open actions.',
      scheduledFor: new Date().toISOString(),
      escalationLevel: 0,
      dedupeKey: `test:${Date.now()}`,
    },
  });
}

/**
 * Edge case: Missed reminders while the app was closed.
 * Any pending reminder whose scheduledFor is more than 2 minutes in the past
 * is marked 'missed' and returned so the app surfaces them as overdue on open.
 */
export async function reconcileMissedReminders(
  now: Date = new Date(),
  database: NudgeListDB = db
): Promise<Array<{ reminder: Reminder; task: Task }>> {
  const graceCutoffIso = new Date(now.getTime() - 2 * 60 * 1000).toISOString();
  const stalePending = await database.reminders
    .where('status')
    .equals('pending')
    .and((r) => r.scheduledFor < graceCutoffIso)
    .toArray();

  if (stalePending.length === 0) return [];

  const missedWithTasks: Array<{ reminder: Reminder; task: Task }> = [];
  const seenTasks = new Set<string>();

  for (const rem of stalePending) {
    const task = await database.tasks.get(rem.taskId);
    if (!task || task.status !== 'open') {
      await database.reminders.update(rem.id, { status: 'cancelled' });
      continue;
    }

    await database.reminders.update(rem.id, { status: 'missed' });
    if (!seenTasks.has(task.id)) {
      seenTasks.add(task.id);
      missedWithTasks.push({
        reminder: { ...rem, status: 'missed' },
        task,
      });
    }
  }

  return missedWithTasks;
}

function buildAlertBody(level: EscalationLevel, notes: string): { prefix: string; body: string } {
  if (level === 2) {
    return {
      prefix: 'URGENT (30m): ',
      body: notes || 'Untouched for 30 minutes — complete, snooze, or open.',
    };
  }
  if (level === 1) {
    return {
      prefix: 'Follow-up (10m): ',
      body: notes || 'Still untouched 10 minutes after reminder time.',
    };
  }
  return {
    prefix: '',
    body: notes || 'Reminder time reached.',
  };
}

/**
 * Heartbeat check for due reminders (within the active 2-minute window).
 * Deduplicates across ticks and tabs, triggers SW notification on Web if granted,
 * and ALWAYS returns an InAppAlert so denied-permission users still get notified.
 */
export async function processDueReminders(
  now: Date = new Date(),
  database: NudgeListDB = db
): Promise<InAppAlert[]> {
  const nowIso = now.toISOString();
  const windowStartIso = new Date(now.getTime() - 2 * 60 * 1000).toISOString();

  const duePending = await database.reminders
    .where('status')
    .equals('pending')
    .and((r) => r.scheduledFor <= nowIso && r.scheduledFor >= windowStartIso)
    .toArray();

  const alerts: InAppAlert[] = [];
  const permission = getNotificationPermission();

  for (const rem of duePending) {
    if (firedInSession.has(rem.dedupeKey)) continue;
    const task = await database.tasks.get(rem.taskId);
    if (!task || task.status !== 'open') {
      await database.reminders.update(rem.id, { status: 'cancelled' });
      continue;
    }

    firedInSession.add(rem.dedupeKey);
    await database.reminders.update(rem.id, {
      status: 'fired',
      firedAt: nowIso,
    });

    // On Web, dispatch native Service Worker notification when permitted
    // (On Android native, LocalNotifications already fired via AlarmManager schedule)
    if (!isNativeMobile() && permission === 'granted') {
      const sentToSw = await postToServiceWorker({
        type: 'FIRE_REMINDER_NOW',
        reminder: {
          reminderId: rem.id,
          taskId: task.id,
          title: task.title,
          notes: task.notes,
          scheduledFor: rem.scheduledFor,
          escalationLevel: rem.escalationLevel,
          dedupeKey: rem.dedupeKey,
        },
      });

      if (!sentToSw && typeof Notification !== 'undefined') {
        const { prefix, body } = buildAlertBody(rem.escalationLevel, task.notes);
        new Notification(`${prefix}${task.title}`, {
          body,
          tag: rem.dedupeKey,
          icon: '/icons/icon-192.png',
        });
      }
    }

    const { prefix, body } = buildAlertBody(rem.escalationLevel, task.notes);
    alerts.push({
      id: `alert-${rem.dedupeKey}`,
      reminderId: rem.id,
      taskId: task.id,
      title: `${prefix}${task.title}`,
      body,
      escalationLevel: rem.escalationLevel,
      urgent: rem.escalationLevel === 2,
      createdAt: nowIso,
    });
  }

  return alerts;
}

/**
 * Edge case: Timezone change recovery.
 * Recalculates upcoming open task reminderTime timestamps using their saved
 * dueDate + local wall-clock HH:mm in the new timezone, and updates settings.
 */
export async function realignRemindersForNewTimezone(
  keepWallClock: boolean,
  database: NudgeListDB = db
): Promise<number> {
  const newTz = getCurrentTimezone();
  let updatedCount = 0;

  if (keepWallClock) {
    const openTasks = await database.tasks.where('status').equals('open').toArray();
    for (const task of openTasks) {
      if (task.dueDate && task.reminderWallTime) {
        const adjustedIso = combineDateAndWallTime(task.dueDate, task.reminderWallTime);
        if (adjustedIso !== task.reminderTime) {
          const updated: Task = {
            ...task,
            reminderTime: adjustedIso,
            updatedAt: new Date().toISOString(),
          };
          await database.tasks.put(updated);
          await syncTaskReminders(updated, database);
          updatedCount += 1;
        }
      }
    }
  }

  await database.settings.update('default', {
    lastKnownTimezone: newTz,
  });

  await syncPendingRemindersToSW(database);
  return updatedCount;
}
