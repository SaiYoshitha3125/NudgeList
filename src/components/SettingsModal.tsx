import React, { useRef, useState } from 'react';
import {
  Bell,
  Database,
  Download,
  Moon,
  Sparkles,
  Sun,
  Monitor,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Settings, ThemeMode } from '../types/models';
import type { NotificationPermissionState } from '../lib/notifications';
import { downloadJsonBackup, importAllData } from '../db/exportImport';
import { seedDemoData } from '../db/seed';
import { db } from '../db/database';

interface SettingsModalProps {
  settings: Settings;
  permissionState: NotificationPermissionState;
  onUpdateSettings: (patch: Partial<Settings>) => Promise<void>;
  onRequestNotifications: () => Promise<void>;
  onSendTestReminder: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  permissionState,
  onUpdateSettings,
  onRequestNotifications,
  onSendTestReminder,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleExport = async () => {
    await downloadJsonBackup();
    setStatusMsg('Exported JSON backup successfully.');
    setErrorMsg(null);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importAllData(text, importMode);
      setStatusMsg(
        `Imported ${res.importedTasks} tasks and ${res.importedProjects} projects (${importMode} mode).`
      );
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Import failed.');
      setStatusMsg(null);
    } finally {
      e.target.value = '';
    }
  };

  const handleLoadDemo = async () => {
    await seedDemoData();
    setStatusMsg('Sample tasks, snooze history, and 14-day decay tasks loaded!');
    setErrorMsg(null);
  };

  const handleClearAll = async () => {
    if (!window.confirm('Delete all tasks, snooze logs, and reminders permanently?')) return;
    await db.transaction(
      'rw',
      [db.tasks, db.reminders, db.snoozeEvents],
      async () => {
        await db.tasks.clear();
        await db.reminders.clear();
        await db.snoozeEvents.clear();
      }
    );
    setStatusMsg('All tasks and logs cleared.');
  };

  const themeOptions: Array<{ id: ThemeMode; label: string; icon: React.ReactNode }> = [
    { id: 'system', label: 'System', icon: <Monitor className="h-3.5 w-3.5" /> },
    { id: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" /> },
    { id: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white/95 px-5 py-3.5 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
          <h2 id="settings-modal-title" className="text-base font-semibold text-slate-900 dark:text-white">
            Settings & Data Backup
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {statusMsg && (
            <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              {statusMsg}
            </p>
          )}
          {errorMsg && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {errorMsg}
            </p>
          )}

          {/* Appearance */}
          <div>
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Appearance
            </span>
            <div className="grid grid-cols-3 gap-2">
              {themeOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: opt.id })}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    settings.theme === opt.id
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.icon}
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Capacity, Decay, Snooze Rules */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="set-capacity" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Daily Capacity (hrs)
              </label>
              <input
                id="set-capacity"
                type="number"
                min={0.5}
                max={16}
                step={0.5}
                value={settings.dailyCapacityHours}
                onChange={(e) =>
                  onUpdateSettings({ dailyCapacityHours: Math.max(0.5, Number(e.target.value) || 4) })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="set-snooze" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Max Snoozes
              </label>
              <input
                id="set-snooze"
                type="number"
                min={1}
                max={10}
                value={settings.snoozeLimit}
                onChange={(e) =>
                  onUpdateSettings({ snoozeLimit: Math.max(1, Number(e.target.value) || 3) })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label htmlFor="set-decay" className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Task Decay (days)
              </label>
              <input
                id="set-decay"
                type="number"
                min={1}
                max={90}
                value={settings.decayDays}
                onChange={(e) =>
                  onUpdateSettings({ decayDays: Math.max(1, Number(e.target.value) || 14) })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          {/* Notifications */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-indigo-500" />
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Browser Notifications
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Status: <strong className="capitalize">{permissionState}</strong> · Escalates at
                    +10m and +30m urgent
                  </p>
                </div>
              </div>
              {permissionState !== 'granted' && permissionState !== 'unsupported' && (
                <button
                  type="button"
                  onClick={onRequestNotifications}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Enable
                </button>
              )}
            </div>
            <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2.5 dark:border-slate-800">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Verify reminder alert & fallback banner:
              </span>
              <button
                type="button"
                onClick={onSendTestReminder}
                className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700"
              >
                Send Test Alert
              </button>
            </div>
          </div>

          {/* JSON Export / Import */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
            <div className="mb-2.5 flex items-center gap-2">
              <Database className="h-4 w-4 text-emerald-500" />
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Local Data Backup (JSON)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </button>

              <select
                value={importMode}
                onChange={(e) => setImportMode(e.target.value as 'replace' | 'merge')}
                aria-label="Import mode"
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="replace">Import: Replace all</option>
                <option value="merge">Import: Merge by ID</option>
              </select>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700"
              >
                <Upload className="h-3.5 w-3.5" />
                Import JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                className="hidden"
              />
            </div>
          </div>

          {/* Demo Data & Reset */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={handleLoadDemo}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Load Sample Data
            </button>
            <button
              type="button"
              onClick={handleClearAll}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All Tasks
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
