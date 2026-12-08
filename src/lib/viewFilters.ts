import type { Task, ViewType } from '../types/models';
import {
  formatFriendlyDate,
  isDateOverdue,
  isDateUpcoming,
  todayDateString,
} from './dateUtils';
import { getDecayedTasks } from './decay';

const PRIORITY_RANK: Record<Task['priority'], number> = {
  P1: 0,
  P2: 1,
  P3: 2,
};

/** Sort open tasks by priority (P1 first), then dueDate, then reminderTime */
export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'open' ? -1 : 1;
    }
    const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (pDiff !== 0) return pDiff;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    if (a.reminderTime && b.reminderTime) {
      return a.reminderTime.localeCompare(b.reminderTime);
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

/** Case-insensitive search across title, notes, tags, and subtasks */
export function matchesSearch(task: Task, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (task.title.toLowerCase().includes(q)) return true;
  if (task.notes.toLowerCase().includes(q)) return true;
  if (task.tags.some((t) => t.toLowerCase().includes(q))) return true;
  if (task.subtasks.some((s) => s.title.toLowerCase().includes(q))) return true;
  return false;
}

export interface ViewFilterOptions {
  view: ViewType;
  selectedProjectId: string | null;
  selectedTag: string | null;
  searchQuery: string;
  showCompleted: boolean;
  decayDays: number;
  now?: Date;
}

/** Filter tasks for the active view and search query */
export function filterTasksForView(tasks: Task[], opts: ViewFilterOptions): Task[] {
  const now = opts.now ?? new Date();
  const today = todayDateString(now);

  // If user entered a search query, search across all non-dropped tasks (or open only if showCompleted=false)
  if (opts.searchQuery.trim()) {
    return sortTasks(
      tasks.filter(
        (t) =>
          t.status !== 'dropped' &&
          (opts.showCompleted || t.status === 'open') &&
          matchesSearch(t, opts.searchQuery)
      )
    );
  }

  const base = tasks.filter(
    (t) => t.status !== 'dropped' && (opts.showCompleted || t.status === 'open')
  );

  switch (opts.view) {
    case 'today':
      return sortTasks(base.filter((t) => t.dueDate === today));

    case 'upcoming':
      return sortTasks(base.filter((t) => isDateUpcoming(t.dueDate, now)));

    case 'overdue':
      return sortTasks(
        base.filter((t) => t.status === 'open' && isDateOverdue(t.dueDate, now))
      );

    case 'someday':
      return sortTasks(base.filter((t) => t.someday || !t.dueDate));

    case 'decay':
      return getDecayedTasks(tasks, opts.decayDays, now);

    case 'project':
      return sortTasks(base.filter((t) => t.projectId === opts.selectedProjectId));

    case 'tag':
      return sortTasks(
        base.filter((t) => opts.selectedTag && t.tags.includes(opts.selectedTag))
      );

    case 'report':
    default:
      return [];
  }
}

/** Group upcoming tasks by calendar day for clean chronological display */
export function groupTasksByDate(
  tasks: Task[],
  now: Date = new Date()
): Array<{ dateKey: string; label: string; tasks: Task[] }> {
  const groups = new Map<string, Task[]>();
  for (const t of tasks) {
    const key = t.dueDate ?? 'unscheduled';
    const existing = groups.get(key) ?? [];
    existing.push(t);
    groups.set(key, existing);
  }

  return Array.from(groups.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, items]) => ({
      dateKey,
      label: dateKey === 'unscheduled' ? 'No Date' : formatFriendlyDate(dateKey, now),
      tasks: sortTasks(items),
    }));
}

/** Compute live sidebar counts across all views */
export function computeViewCounts(tasks: Task[], decayDays: number, now: Date = new Date()) {
  const today = todayDateString(now);
  const open = tasks.filter((t) => t.status === 'open');

  const projectCounts: Record<string, number> = {};
  const tagCounts: Record<string, number> = {};

  for (const t of open) {
    if (t.projectId) {
      projectCounts[t.projectId] = (projectCounts[t.projectId] ?? 0) + 1;
    }
    for (const tag of t.tags) {
      tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
    }
  }

  return {
    today: open.filter((t) => t.dueDate === today).length,
    upcoming: open.filter((t) => isDateUpcoming(t.dueDate, now)).length,
    overdue: open.filter((t) => isDateOverdue(t.dueDate, now)).length,
    someday: open.filter((t) => t.someday || !t.dueDate).length,
    decay: getDecayedTasks(tasks, decayDays, now).length,
    projectCounts,
    tagCounts,
  };
}
