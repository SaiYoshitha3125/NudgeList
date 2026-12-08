import type { ExportPayload } from '../types/models';
import { db, type NudgeListDB } from './database';

/**
 * Export the entire IndexedDB state into a portable JSON snapshot.
 */
export async function exportAllData(database: NudgeListDB = db): Promise<ExportPayload> {
  const [tasks, projects, reminders, snoozeEvents, settings] = await Promise.all([
    database.tasks.toArray(),
    database.projects.toArray(),
    database.reminders.toArray(),
    database.snoozeEvents.toArray(),
    database.settings.toArray(),
  ]);

  return {
    app: 'NudgeList',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    data: {
      tasks,
      projects,
      reminders,
      snoozeEvents,
      settings,
    },
  };
}

/** Trigger a browser file download of the JSON backup */
export async function downloadJsonBackup(database: NudgeListDB = db): Promise<void> {
  const payload = await exportAllData(database);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `nudgelist-backup-${dateStamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Validate an uploaded JSON object before writing to IndexedDB */
export function validateExportPayload(raw: unknown): raw is ExportPayload {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Record<string, unknown>;
  if (candidate.app !== 'NudgeList') return false;
  if (!candidate.data || typeof candidate.data !== 'object') return false;
  const data = candidate.data as Record<string, unknown>;
  return (
    Array.isArray(data.tasks) &&
    Array.isArray(data.projects) &&
    Array.isArray(data.reminders) &&
    Array.isArray(data.snoozeEvents) &&
    Array.isArray(data.settings)
  );
}

/**
 * Import a JSON backup into IndexedDB inside a single atomic transaction.
 * Supports either replacing all local data or merging by ID.
 */
export async function importAllData(
  rawJson: string,
  mode: 'replace' | 'merge' = 'replace',
  database: NudgeListDB = db
): Promise<{ importedTasks: number; importedProjects: number }> {
  const parsed: unknown = JSON.parse(rawJson);
  if (!validateExportPayload(parsed)) {
    throw new Error('Invalid NudgeList backup file format.');
  }

  const { tasks, projects, reminders, snoozeEvents, settings } = parsed.data;

  await database.transaction(
    'rw',
    [database.tasks, database.projects, database.reminders, database.snoozeEvents, database.settings],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          database.tasks.clear(),
          database.projects.clear(),
          database.reminders.clear(),
          database.snoozeEvents.clear(),
          database.settings.clear(),
        ]);
      }

      if (projects.length > 0) await database.projects.bulkPut(projects);
      if (tasks.length > 0) await database.tasks.bulkPut(tasks);
      if (reminders.length > 0) await database.reminders.bulkPut(reminders);
      if (snoozeEvents.length > 0) await database.snoozeEvents.bulkPut(snoozeEvents);
      if (settings.length > 0) await database.settings.bulkPut(settings);
    }
  );

  return {
    importedTasks: tasks.length,
    importedProjects: projects.length,
  };
}
