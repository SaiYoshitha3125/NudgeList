import { addDays, addMinutes, isAfter, setHours, setMinutes, setSeconds } from 'date-fns';
import type { SnoozeEvent, SnoozePreset, Task } from '../types/models';
import { db, type NudgeListDB } from '../db/database';
import { createId, updateTask } from '../db/taskService';
import { isoToLocalDate, isoToWallTime } from './dateUtils';
import { cancelTaskNotifications, syncPendingRemindersToSW } from './notifications';

export interface SnoozeOption {
  preset: Exclude<SnoozePreset, 'custom' | 'reschedule_limit'>;
  label: string;
  description: string;
  targetDate: Date;
}

/**
 * Compute concrete Date targets for the 4 built-in smart snooze presets:
 * - 15 min
 * - After lunch (1:00 PM — today if before 1pm, else tomorrow 1pm)
 * - Tonight (7:00 PM — today if before 7pm, else tomorrow 7pm)
 * - Tomorrow 9:00 AM
 */
export function getSmartSnoozeOptions(now: Date = new Date()): SnoozeOption[] {
  const in15 = addMinutes(now, 15);

  const todayAt1pm = setSeconds(setMinutes(setHours(now, 13), 0), 0);
  const afterLunch = isAfter(todayAt1pm, now) ? todayAt1pm : addDays(todayAt1pm, 1);

  const todayAt7pm = setSeconds(setMinutes(setHours(now, 19), 0), 0);
  const tonight = isAfter(todayAt7pm, now) ? todayAt7pm : addDays(todayAt7pm, 1);

  const tomorrow9am = setSeconds(setMinutes(setHours(addDays(now, 1), 9), 0), 0);

  return [
    {
      preset: '15min',
      label: '15 minutes',
      description: 'Quick breather',
      targetDate: in15,
    },
    {
      preset: 'afterLunch',
      label: 'After lunch (1:00 PM)',
      description: isAfter(todayAt1pm, now) ? 'Today at 1:00 PM' : 'Tomorrow at 1:00 PM',
      targetDate: afterLunch,
    },
    {
      preset: 'tonight',
      label: 'Tonight (7:00 PM)',
      description: isAfter(todayAt7pm, now) ? 'Today at 7:00 PM' : 'Tomorrow at 7:00 PM',
      targetDate: tonight,
    },
    {
      preset: 'tomorrow9am',
      label: 'Tomorrow 9:00 AM',
      description: 'Fresh start tomorrow',
      targetDate: tomorrow9am,
    },
  ];
}

/** Check whether a task has reached or exceeded the configured snooze limit */
export function isSnoozeBlocked(task: Task, snoozeLimit = 3): boolean {
  return task.snoozeCount >= snoozeLimit;
}

/**
 * Snooze a task to a new target Date, increment snoozeCount, record a SnoozeEvent,
 * and reschedule escalating reminders.
 * Throws if snooze limit is already reached.
 */
export async function snoozeTask(
  taskId: string,
  targetDate: Date,
  preset: Exclude<SnoozePreset, 'reschedule_limit'>,
  snoozeLimit = 3,
  database: NudgeListDB = db
): Promise<{ task: Task; event: SnoozeEvent }> {
  const existing = await database.tasks.get(taskId);
  if (!existing) {
    throw new Error('Task not found');
  }
  if (isSnoozeBlocked(existing, snoozeLimit)) {
    throw new Error(
      `Snooze limit (${snoozeLimit}) reached. Choose Do Now, Reschedule with a reason, or Delete.`
    );
  }

  const nowIso = new Date().toISOString();
  const targetIso = targetDate.toISOString();

  const event: SnoozeEvent = {
    id: createId('snz'),
    taskId: existing.id,
    taskTitle: existing.title,
    snoozedAt: nowIso,
    snoozedUntil: targetIso,
    preset,
  };

  await database.snoozeEvents.add(event);

  const updated = await updateTask(
    existing.id,
    {
      dueDate: isoToLocalDate(targetIso),
      reminderTime: targetIso,
      reminderWallTime: isoToWallTime(targetIso),
      snoozeCount: existing.snoozeCount + 1,
      someday: false,
    },
    database
  );

  if (!updated) throw new Error('Failed to update task during snooze');

  await cancelTaskNotifications(existing.id, database);
  await syncPendingRemindersToSW(database);

  return { task: updated, event };
}

/**
 * Forced reschedule path once a task hits the 3-snooze limit.
 * Requires a non-empty written reason, logs the reason in SnoozeEvent and on the task,
 * and updates the task's schedule cleanly.
 */
export async function rescheduleWithReason(
  taskId: string,
  targetDate: Date,
  reason: string,
  database: NudgeListDB = db
): Promise<{ task: Task; event: SnoozeEvent }> {
  const trimmedReason = reason.trim();
  if (trimmedReason.length < 3) {
    throw new Error('Please enter a short written reason before rescheduling.');
  }

  const existing = await database.tasks.get(taskId);
  if (!existing) throw new Error('Task not found');

  const nowIso = new Date().toISOString();
  const targetIso = targetDate.toISOString();

  const event: SnoozeEvent = {
    id: createId('snz'),
    taskId: existing.id,
    taskTitle: existing.title,
    snoozedAt: nowIso,
    snoozedUntil: targetIso,
    preset: 'reschedule_limit',
    reason: trimmedReason,
  };

  await database.snoozeEvents.add(event);

  const updated = await updateTask(
    existing.id,
    {
      dueDate: isoToLocalDate(targetIso),
      reminderTime: targetIso,
      reminderWallTime: isoToWallTime(targetIso),
      lastRescheduleReason: trimmedReason,
      someday: false,
    },
    database
  );

  if (!updated) throw new Error('Failed to reschedule task');

  await cancelTaskNotifications(existing.id, database);
  await syncPendingRemindersToSW(database);

  return { task: updated, event };
}
