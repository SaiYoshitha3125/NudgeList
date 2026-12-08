import { differenceInCalendarDays, parseISO } from 'date-fns';
import type { Task } from '../types/models';

/** Number of calendar days since a task was last touched */
export function daysSinceTouched(task: Task, now: Date = new Date()): number {
  const touched = parseISO(task.lastTouchedAt || task.updatedAt || task.createdAt);
  return Math.max(0, differenceInCalendarDays(now, touched));
}

/**
 * Return all open tasks untouched for at least `decayDays` (default 14 days),
 * sorted oldest-untouched first for the "Still real?" review queue.
 */
export function getDecayedTasks(
  tasks: Task[],
  decayDays = 14,
  now: Date = new Date()
): Task[] {
  return tasks
    .filter((t) => t.status === 'open' && daysSinceTouched(t, now) >= decayDays)
    .sort((a, b) => a.lastTouchedAt.localeCompare(b.lastTouchedAt));
}
