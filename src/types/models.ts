/**
 * Core domain models for NudgeList.
 * All records are persisted locally in IndexedDB via Dexie.
 */

export type Priority = 'P1' | 'P2' | 'P3';

export type EnergyLevel = 'high' | 'low';

export type TaskStatus = 'open' | 'completed' | 'dropped';

export type RepeatKind =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'nthWeekday'
  | 'afterCompletion';

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
  createdAt: string;
}

/**
 * Recurrence rule supporting fixed calendar schedules as well as
 * completion-relative schedules ("N days after completion").
 */
export interface RepeatRule {
  kind: RepeatKind;
  /** Interval count: e.g., every 1 day, every 2 weeks, or N days after completion */
  interval: number;
  /** 0 = Sunday .. 6 = Saturday (used by 'weekly') */
  daysOfWeek?: number[];
  /** 1..31 day of month (used by 'monthly', e.g., "every 1st") */
  dayOfMonth?: number;
  /** 1..5 or -1 for last (used by 'nthWeekday', e.g., 2 for "every 2nd Tuesday") */
  nth?: number;
  /** 0 = Sunday .. 6 = Saturday (used by 'nthWeekday') */
  weekday?: number;
  /** Human-readable summary shown on chips and task cards */
  label: string;
}

export interface Task {
  id: string;
  title: string;
  notes: string;
  /** Local calendar date in YYYY-MM-DD format so dates stay stable across timezones */
  dueDate: string | null;
  /** Exact ISO-8601 UTC timestamp for reminder firing */
  reminderTime: string | null;
  /** Local wall-clock HH:mm captured when reminder was set, used for timezone-shift recovery */
  reminderWallTime: string | null;
  status: TaskStatus;
  priority: Priority;
  tags: string[];
  projectId: string | null;
  /** Estimated effort in minutes used for Daily Capacity calculation */
  estimatedMinutes: number;
  energyLevel: EnergyLevel;
  subtasks: Subtask[];
  repeatRule: RepeatRule | null;
  /** Number of times this task has been snoozed (capped at settings.snoozeLimit, default 3) */
  snoozeCount: number;
  /** Explicit flag for Someday/Maybe backlog */
  someday: boolean;
  /** Required written explanation captured when rescheduling past the snooze limit */
  lastRescheduleReason: string | null;
  createdAt: string;
  updatedAt: string;
  /** Timestamp of the last meaningful touch (edit, snooze, keep) — drives 14-day Task Decay */
  lastTouchedAt: string;
  completedAt: string | null;
}

export interface Project {
  id: string;
  name: string;
  color: string;
  createdAt: string;
}

export type EscalationLevel = 0 | 1 | 2;

export type ReminderStatus =
  | 'pending'
  | 'fired'
  | 'acknowledged'
  | 'cancelled'
  | 'missed';

/**
 * Escalating reminder record scheduled for a task.
 * Level 0: at reminderTime
 * Level 1: +10 minutes if untouched
 * Level 2: +30 minutes marked "urgent"
 */
export interface Reminder {
  id: string;
  taskId: string;
  /** ISO-8601 UTC timestamp when this escalation step should fire */
  scheduledFor: string;
  escalationLevel: EscalationLevel;
  status: ReminderStatus;
  firedAt: string | null;
  /** Unique deduplication key `${taskId}:${scheduledFor}:L${escalationLevel}` */
  dedupeKey: string;
  createdAt: string;
}

export type SnoozePreset =
  | '15min'
  | 'afterLunch'
  | 'tonight'
  | 'tomorrow9am'
  | 'custom'
  | 'reschedule_limit';

export interface SnoozeEvent {
  id: string;
  taskId: string;
  /** Denormalized title so Weekly Reports remain legible even if task is deleted */
  taskTitle: string;
  snoozedAt: string;
  snoozedUntil: string;
  preset: SnoozePreset;
  /** Required when rescheduling after hitting the 3-snooze limit */
  reason?: string;
}

export type ThemeMode = 'system' | 'light' | 'dark';

export interface Settings {
  id: 'default';
  dailyCapacityHours: number;
  theme: ThemeMode;
  notificationsEnabled: boolean;
  /** Days of inactivity before a task appears in the "Still real?" decay review */
  decayDays: number;
  /** Maximum snoozes allowed before forcing Do Now / Reschedule with reason / Delete */
  snoozeLimit: number;
  /** IANA timezone identifier from the previous session (for timezone-change detection) */
  lastKnownTimezone: string;
  /** ISO timestamp updated periodically so missed reminders while closed can be surfaced */
  lastActiveAt: string;
  /** 0 = Sunday, 1 = Monday */
  weekStartsOn: 0 | 1;
}

export type ViewType =
  | 'today'
  | 'upcoming'
  | 'overdue'
  | 'someday'
  | 'decay'
  | 'report'
  | 'project'
  | 'tag';

/** Structured preview produced by the natural-language Quick Add parser */
export interface ParsedQuickAdd {
  rawInput: string;
  title: string;
  dueDate: string | null;
  reminderTime: string | null;
  reminderWallTime: string | null;
  repeatRule: RepeatRule | null;
  priority: Priority;
  tags: string[];
  projectName: string | null;
  estimatedMinutes: number;
  energyLevel: EnergyLevel;
}

/** In-app fallback notification item shown when browser notifications are denied or active */
export interface InAppAlert {
  id: string;
  reminderId: string;
  taskId: string;
  title: string;
  body: string;
  escalationLevel: EscalationLevel;
  urgent: boolean;
  createdAt: string;
}

/** Portable JSON snapshot for full backup & restore */
export interface ExportPayload {
  app: 'NudgeList';
  schemaVersion: number;
  exportedAt: string;
  data: {
    tasks: Task[];
    projects: Project[];
    reminders: Reminder[];
    snoozeEvents: SnoozeEvent[];
    settings: Settings[];
  };
}
