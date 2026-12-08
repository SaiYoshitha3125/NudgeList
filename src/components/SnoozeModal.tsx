import React, { useMemo, useState } from 'react';
import {
  AlarmClock,
  AlertTriangle,
  CalendarClock,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { format } from 'date-fns';
import type { SnoozePreset, Task } from '../types/models';
import { getSmartSnoozeOptions, isSnoozeBlocked } from '../lib/snooze';
import { combineDateAndWallTime, tomorrowDateString } from '../lib/dateUtils';

interface SnoozeModalProps {
  task: Task;
  snoozeLimit: number;
  onSnooze: (
    taskId: string,
    targetDate: Date,
    preset: Exclude<SnoozePreset, 'reschedule_limit'>
  ) => Promise<void>;
  onRescheduleWithReason: (taskId: string, targetDate: Date, reason: string) => Promise<void>;
  onDoNow: (task: Task) => void;
  onDelete: (task: Task) => Promise<void>;
  onClose: () => void;
}

export const SnoozeModal: React.FC<SnoozeModalProps> = ({
  task,
  snoozeLimit,
  onSnooze,
  onRescheduleWithReason,
  onDoNow,
  onDelete,
  onClose,
}) => {
  const blocked = isSnoozeBlocked(task, snoozeLimit);
  const options = useMemo(() => getSmartSnoozeOptions(), []);

  const [customDate, setCustomDate] = useState(tomorrowDateString());
  const [customTime, setCustomTime] = useState('09:00');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showRescheduleForm, setShowRescheduleForm] = useState(false);

  const handlePreset = async (
    targetDate: Date,
    preset: Exclude<SnoozePreset, 'custom' | 'reschedule_limit'>
  ) => {
    try {
      setError(null);
      await onSnooze(task.id, targetDate, preset);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to snooze');
    }
  };

  const handleCustomSnooze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customDate || !customTime) return;
    const target = new Date(combineDateAndWallTime(customDate, customTime));
    try {
      setError(null);
      await onSnooze(task.id, target, 'custom');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to snooze');
    }
  };

  const handleForcedReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) {
      setError('Please write a brief reason (at least 3 characters) to reschedule.');
      return;
    }
    const target = new Date(combineDateAndWallTime(customDate, customTime));
    try {
      setError(null);
      await onRescheduleWithReason(task.id, target, reason.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reschedule');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="snooze-modal-title"
    >
      <div className="w-full rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:max-w-md sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            {blocked ? (
              <AlertTriangle className="h-5 w-5 text-rose-500" />
            ) : (
              <AlarmClock className="h-5 w-5 text-amber-500" />
            )}
            <h2 id="snooze-modal-title" className="text-base font-semibold text-slate-900 dark:text-white">
              {blocked ? 'Snooze Limit Reached' : 'Smart Snooze'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close snooze dialog"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Task Summary */}
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{task.title}</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Snoozed{' '}
              <strong className={blocked ? 'text-rose-600 dark:text-rose-400' : ''}>
                {task.snoozeCount} / {snoozeLimit}
              </strong>{' '}
              times
            </p>
          </div>

          {error && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {error}
            </p>
          )}

          {blocked ? (
            /* 3-Snooze Limit Hard Gate */
            <div className="space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                You&apos;ve snoozed this task <strong>{task.snoozeCount} times</strong>. Regular
                snoozing is blocked so it doesn&apos;t linger forever — pick a decisive action:
              </p>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onDoNow(task);
                    onClose();
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <Play className="h-4 w-4" />
                  Do Now (Start Focus Timer)
                </button>

                <button
                  type="button"
                  onClick={() => setShowRescheduleForm((v) => !v)}
                  className="flex items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  <CalendarClock className="h-4 w-4" />
                  Reschedule with a Written Reason
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await onDelete(task);
                    onClose();
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Task
                </button>
              </div>

              {showRescheduleForm && (
                <form
                  onSubmit={handleForcedReschedule}
                  className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div>
                    <label
                      htmlFor="reschedule-reason"
                      className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      Why are you rescheduling? (required)
                    </label>
                    <textarea
                      id="reschedule-reason"
                      rows={2}
                      required
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="e.g., Waiting on client invoice before I can reconcile..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      required
                      value={customDate}
                      onChange={(e) => setCustomDate(e.target.value)}
                      aria-label="New date"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                    <input
                      type="time"
                      required
                      value={customTime}
                      onChange={(e) => setCustomTime(e.target.value)}
                      aria-label="New reminder time"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-amber-600 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    Confirm Reschedule
                  </button>
                </form>
              )}
            </div>
          ) : (
            /* Normal Smart Snooze Choices */
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-2">
                {options.map((opt) => (
                  <button
                    key={opt.preset}
                    type="button"
                    onClick={() => handlePreset(opt.targetDate, opt.preset)}
                    className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left transition-colors hover:border-indigo-400 hover:bg-indigo-50/50 dark:border-slate-800 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/40"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {opt.label}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {opt.description}
                      </div>
                    </div>
                    <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      {format(opt.targetDate, 'EEE h:mm a')}
                    </span>
                  </button>
                ))}
              </div>

              {/* Custom Date + Time */}
              <form
                onSubmit={handleCustomSnooze}
                className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
              >
                <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Custom snooze
                </span>
                <div className="flex gap-2">
                  <input
                    type="date"
                    required
                    value={customDate}
                    onChange={(e) => setCustomDate(e.target.value)}
                    aria-label="Custom snooze date"
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="time"
                    required
                    value={customTime}
                    onChange={(e) => setCustomTime(e.target.value)}
                    aria-label="Custom snooze time"
                    className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Set
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
