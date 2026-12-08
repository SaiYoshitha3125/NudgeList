import Dexie, { type EntityTable } from 'dexie';
import type {
  Project,
  Reminder,
  Settings,
  SnoozeEvent,
  Task,
} from '../types/models';
import { getCurrentTimezone } from '../lib/dateUtils';

/**
 * Dexie IndexedDB schema for NudgeList.
 * Provides offline-first persistence with indexed queries on dueDate, status,
 * projectId, and multi-entry tags (*tags).
 */
export class NudgeListDB extends Dexie {
  tasks!: EntityTable<Task, 'id'>;
  projects!: EntityTable<Project, 'id'>;
  reminders!: EntityTable<Reminder, 'id'>;
  snoozeEvents!: EntityTable<SnoozeEvent, 'id'>;
  settings!: EntityTable<Settings, 'id'>;

  constructor(name = 'NudgeListDB') {
    super(name);
    this.version(1).stores({
      // Indexed on dueDate, status, projectId, and multi-entry *tags as required,
      // plus timestamps used by decay and weekly report queries.
      tasks: 'id, dueDate, status, projectId, *tags, updatedAt, completedAt, lastTouchedAt',
      projects: 'id, name',
      // Unique &dedupeKey prevents duplicate notification scheduling at DB level.
      reminders: 'id, taskId, scheduledFor, status, &dedupeKey',
      snoozeEvents: 'id, taskId, snoozedAt',
      settings: 'id',
    });
  }
}

export const db = new NudgeListDB();

export const DEFAULT_SETTINGS: Settings = {
  id: 'default',
  dailyCapacityHours: 4,
  theme: 'system',
  notificationsEnabled: false,
  decayDays: 14,
  snoozeLimit: 3,
  lastKnownTimezone: getCurrentTimezone(),
  lastActiveAt: new Date().toISOString(),
  weekStartsOn: 1,
};

const DEFAULT_PROJECTS: Project[] = [
  { id: 'proj-personal', name: 'Personal', color: '#6366f1', createdAt: new Date().toISOString() },
  { id: 'proj-work', name: 'Work', color: '#0ea5e9', createdAt: new Date().toISOString() },
  { id: 'proj-home', name: 'Home', color: '#10b981', createdAt: new Date().toISOString() },
];

/**
 * Ensure singleton settings and starter projects exist on first launch.
 * Returns timezone change info if the user's device moved to a different timezone.
 */
export async function initializeDatabase(database: NudgeListDB = db): Promise<{
  settings: Settings;
  timezoneChanged: boolean;
  previousTimezone: string | null;
  currentTimezone: string;
}> {
  const currentTimezone = getCurrentTimezone();
  let existingSettings = await database.settings.get('default');
  let timezoneChanged = false;
  let previousTimezone: string | null = null;

  if (!existingSettings) {
    existingSettings = {
      ...DEFAULT_SETTINGS,
      lastKnownTimezone: currentTimezone,
      lastActiveAt: new Date().toISOString(),
    };
    await database.settings.put(existingSettings);
  } else {
    if (
      existingSettings.lastKnownTimezone &&
      existingSettings.lastKnownTimezone !== currentTimezone
    ) {
      timezoneChanged = true;
      previousTimezone = existingSettings.lastKnownTimezone;
    }
    await database.settings.update('default', {
      lastActiveAt: new Date().toISOString(),
    });
  }

  // Seed default starter projects only if zero projects exist
  const projectCount = await database.projects.count();
  if (projectCount === 0) {
    await database.projects.bulkPut(DEFAULT_PROJECTS);
  }

  return {
    settings: existingSettings,
    timezoneChanged,
    previousTimezone,
    currentTimezone,
  };
}
