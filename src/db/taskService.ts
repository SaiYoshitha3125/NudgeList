import { addMinutes } from 'date-fns';
import type {
  EnergyLevel,
  Priority,
  Project,
  Reminder,
  RepeatRule,
  Subtask,
  Task,
} from '../types/models';
import { db, type NudgeListDB } from './database';
import { isoToWallTime, todayDateString, tomorrowDateString } from '../lib/dateUtils';
import { computeNextOccurrence } from '../lib/recurrence';

/** Generate collision-resistant IDs without external dependencies */
export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface CreateTaskInput {
  title: string;
  notes?: string;
  dueDate?: string | null;
  reminderTime?: string | null;
  reminderWallTime?: string | null;
  priority?: Priority;
  tags?: string[];
  projectId?: string | null;
  estimatedMinutes?: number;
  energyLevel?: EnergyLevel;
  subtasks?: Subtask[];
  repeatRule?: RepeatRule | null;
  someday?: boolean;
}

/**
 * Create escalating reminder records (T+0, T+10m, T+30m urgent) for a task.
 * Uses unique dedupeKey per (taskId, scheduledFor, escalationLevel) to prevent duplicates.
 */
export async function syncTaskReminders(
  task: Task,
  database: NudgeListDB = db
): Promise<Reminder[]> {
  // Cancel any existing pending reminders for this task first
  await database.reminders
    .where('taskId')
    .equals(task.id)
    .and((r) => r.status === 'pending')
    .modify({ status: 'cancelled' });

  if (task.status !== 'open' || !task.reminderTime) {
    return [];
  }

  const baseTime = new Date(task.reminderTime);
  if (Number.isNaN(baseTime.getTime())) {
    return [];
  }

  const offsets: Array<{ level: 0 | 1 | 2; minutes: number }> = [
    { level: 0, minutes: 0 },
    { level: 1, minutes: 10 },
    { level: 2, minutes: 30 },
  ];

  const nowIso = new Date().toISOString();
  const created: Reminder[] = [];

  for (const { level, minutes } of offsets) {
    const scheduledFor = addMinutes(baseTime, minutes).toISOString();
    const dedupeKey = `${task.id}:${scheduledFor}:L${level}`;
    const existing = await database.reminders.where('dedupeKey').equals(dedupeKey).first();
    if (existing) {
      if (existing.status === 'cancelled') {
        await database.reminders.update(existing.id, { status: 'pending' });
        created.push({ ...existing, status: 'pending' });
      }
      continue;
    }

    const reminder: Reminder = {
      id: createId('rem'),
      taskId: task.id,
      scheduledFor,
      escalationLevel: level,
      status: 'pending',
      firedAt: null,
      dedupeKey,
      createdAt: nowIso,
    };
    await database.reminders.add(reminder);
    created.push(reminder);
  }

  return created;
}

/** Create a new task and schedule its escalating reminders if reminderTime is set */
export async function createTask(
  input: CreateTaskInput,
  database: NudgeListDB = db
): Promise<Task> {
  const nowIso = new Date().toISOString();
  const reminderTime = input.reminderTime ?? null;
  const reminderWallTime =
    input.reminderWallTime ?? (reminderTime ? isoToWallTime(reminderTime) : null);

  const task: Task = {
    id: createId('task'),
    title: input.title.trim(),
    notes: input.notes?.trim() ?? '',
    dueDate: input.dueDate ?? null,
    reminderTime,
    reminderWallTime,
    status: 'open',
    priority: input.priority ?? 'P2',
    tags: Array.from(new Set((input.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean))),
    projectId: input.projectId ?? null,
    estimatedMinutes: Math.max(0, Math.round(input.estimatedMinutes ?? 30)),
    energyLevel: input.energyLevel ?? 'low',
    subtasks: input.subtasks ?? [],
    repeatRule: input.repeatRule ?? null,
    snoozeCount: 0,
    someday: input.someday ?? (!input.dueDate && !reminderTime),
    lastRescheduleReason: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    lastTouchedAt: nowIso,
    completedAt: null,
  };

  await database.tasks.add(task);
  await syncTaskReminders(task, database);
  return task;
}

/** Update any fields on an existing task and refresh reminders/lastTouchedAt */
export async function updateTask(
  taskId: string,
  patch: Partial<Omit<Task, 'id' | 'createdAt'>>,
  database: NudgeListDB = db
): Promise<Task | null> {
  const existing = await database.tasks.get(taskId);
  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const nextReminderTime =
    patch.reminderTime !== undefined ? patch.reminderTime : existing.reminderTime;
  const nextReminderWallTime =
    patch.reminderWallTime !== undefined
      ? patch.reminderWallTime
      : patch.reminderTime !== undefined
        ? patch.reminderTime
          ? isoToWallTime(patch.reminderTime)
          : null
        : existing.reminderWallTime;

  const updated: Task = {
    ...existing,
    ...patch,
    tags:
      patch.tags !== undefined
        ? Array.from(new Set(patch.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)))
        : existing.tags,
    reminderTime: nextReminderTime,
    reminderWallTime: nextReminderWallTime,
    updatedAt: nowIso,
    lastTouchedAt: patch.lastTouchedAt ?? nowIso,
  };

  await database.tasks.put(updated);

  if (patch.reminderTime !== undefined || patch.status !== undefined) {
    await syncTaskReminders(updated, database);
  }

  return updated;
}

/**
 * Mark a task complete (or reopen it).
 * If completing a recurring task, automatically spawns the next occurrence
 * with reset subtasks and fresh reminders while preserving completion history.
 */
export async function toggleTaskComplete(
  taskId: string,
  database: NudgeListDB = db
): Promise<{ task: Task; nextOccurrence: Task | null } | null> {
  const existing = await database.tasks.get(taskId);
  if (!existing) return null;

  const now = new Date();
  const nowIso = now.toISOString();

  if (existing.status === 'completed') {
    const reopened: Task = {
      ...existing,
      status: 'open',
      completedAt: null,
      updatedAt: nowIso,
      lastTouchedAt: nowIso,
    };
    await database.tasks.put(reopened);
    await syncTaskReminders(reopened, database);
    return { task: reopened, nextOccurrence: null };
  }

  const completed: Task = {
    ...existing,
    status: 'completed',
    completedAt: nowIso,
    updatedAt: nowIso,
    lastTouchedAt: nowIso,
  };
  await database.tasks.put(completed);
  await syncTaskReminders(completed, database);

  let nextOccurrence: Task | null = null;
  if (existing.repeatRule) {
    const nextSchedule = computeNextOccurrence(existing, now);
    if (nextSchedule) {
      nextOccurrence = await createTask(
        {
          title: existing.title,
          notes: existing.notes,
          dueDate: nextSchedule.dueDate,
          reminderTime: nextSchedule.reminderTime,
          reminderWallTime: existing.reminderWallTime,
          priority: existing.priority,
          tags: existing.tags,
          projectId: existing.projectId,
          estimatedMinutes: existing.estimatedMinutes,
          energyLevel: existing.energyLevel,
          subtasks: existing.subtasks.map((st) => ({
            ...st,
            id: createId('sub'),
            completed: false,
            createdAt: nowIso,
          })),
          repeatRule: existing.repeatRule,
          someday: false,
        },
        database
      );
    }
  }

  return { task: completed, nextOccurrence };
}

/** Permanently delete a task and cancel/remove its reminders */
export async function deleteTask(taskId: string, database: NudgeListDB = db): Promise<void> {
  await database.transaction('rw', [database.tasks, database.reminders], async () => {
    await database.reminders.where('taskId').equals(taskId).delete();
    await database.tasks.delete(taskId);
  });
}

/** Soft-drop a task (used by Decay "Drop" button so history is preserved) */
export async function dropTask(taskId: string, database: NudgeListDB = db): Promise<void> {
  await updateTask(taskId, { status: 'dropped', reminderTime: null }, database);
}

/** Keep a decayed task alive by refreshing lastTouchedAt */
export async function touchTask(taskId: string, database: NudgeListDB = db): Promise<void> {
  const nowIso = new Date().toISOString();
  await database.tasks.update(taskId, {
    lastTouchedAt: nowIso,
    updatedAt: nowIso,
  });
}

/** Move a task to tomorrow (used by Daily Capacity overload suggestions) */
export async function moveTaskToTomorrow(
  taskId: string,
  database: NudgeListDB = db
): Promise<Task | null> {
  const task = await database.tasks.get(taskId);
  if (!task) return null;
  const nextDue = tomorrowDateString();
  let nextReminder = task.reminderTime;
  if (task.reminderWallTime) {
    const [h, m] = task.reminderWallTime.split(':').map(Number);
    const [yr, mo, dy] = nextDue.split('-').map(Number);
    nextReminder = new Date(yr, mo - 1, dy, h || 9, m || 0, 0, 0).toISOString();
  }
  return updateTask(
    taskId,
    {
      dueDate: nextDue,
      reminderTime: nextReminder,
      someday: false,
    },
    database
  );
}

/** Move a task to today */
export async function moveTaskToToday(
  taskId: string,
  database: NudgeListDB = db
): Promise<Task | null> {
  return updateTask(
    taskId,
    {
      dueDate: todayDateString(),
      someday: false,
    },
    database
  );
}

/** Toggle a single subtask inside a task */
export async function toggleSubtask(
  taskId: string,
  subtaskId: string,
  database: NudgeListDB = db
): Promise<Task | null> {
  const task = await database.tasks.get(taskId);
  if (!task) return null;
  const subtasks = task.subtasks.map((st) =>
    st.id === subtaskId ? { ...st, completed: !st.completed } : st
  );
  return updateTask(taskId, { subtasks }, database);
}

/** Create a new project */
export async function createProject(
  name: string,
  color: string,
  database: NudgeListDB = db
): Promise<Project> {
  const project: Project = {
    id: createId('proj'),
    name: name.trim(),
    color,
    createdAt: new Date().toISOString(),
  };
  await database.projects.add(project);
  return project;
}

/** Delete a project and detach it from tasks */
export async function deleteProject(
  projectId: string,
  database: NudgeListDB = db
): Promise<void> {
  await database.transaction('rw', [database.projects, database.tasks], async () => {
    await database.tasks.where('projectId').equals(projectId).modify({ projectId: null });
    await database.projects.delete(projectId);
  });
}
