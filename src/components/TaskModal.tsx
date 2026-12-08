import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type {
  EnergyLevel,
  Priority,
  Project,
  RepeatKind,
  RepeatRule,
  Subtask,
  Task,
} from '../types/models';
import { combineDateAndWallTime, isoToWallTime, todayDateString } from '../lib/dateUtils';
import { formatRepeatLabel } from '../lib/recurrence';
import { createId } from '../db/taskService';

interface TaskModalProps {
  task: Task | null; // null = create mode, Task = edit mode
  projects: Project[];
  defaultDueDate?: string | null;
  onSave: (data: {
    id?: string;
    title: string;
    notes: string;
    dueDate: string | null;
    reminderTime: string | null;
    reminderWallTime: string | null;
    priority: Priority;
    tags: string[];
    projectId: string | null;
    estimatedMinutes: number;
    energyLevel: EnergyLevel;
    subtasks: Subtask[];
    repeatRule: RepeatRule | null;
    someday: boolean;
  }) => Promise<void>;
  onClose: () => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ESTIMATE_PRESETS = [15, 30, 45, 60, 90, 120];

export const TaskModal: React.FC<TaskModalProps> = ({
  task,
  projects,
  defaultDueDate = null,
  onSave,
  onClose,
}) => {
  const [title, setTitle] = useState(task?.title ?? '');
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [dueDate, setDueDate] = useState<string>(task?.dueDate ?? defaultDueDate ?? '');
  const [reminderWallTime, setReminderWallTime] = useState<string>(
    task?.reminderWallTime ?? (task?.reminderTime ? isoToWallTime(task.reminderTime) : '')
  );
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 'P2');
  const [projectId, setProjectId] = useState<string>(task?.projectId ?? '');
  const [tagsInput, setTagsInput] = useState<string>(task?.tags.join(', ') ?? '');
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(task?.estimatedMinutes ?? 30);
  const [energyLevel, setEnergyLevel] = useState<EnergyLevel>(task?.energyLevel ?? 'low');
  const [someday, setSomeday] = useState<boolean>(task?.someday ?? false);
  const [subtasks, setSubtasks] = useState<Subtask[]>(task?.subtasks ?? []);
  const [newSubtask, setNewSubtask] = useState('');

  // Recurrence editor state
  const [repeatKind, setRepeatKind] = useState<RepeatKind | 'none'>(
    task?.repeatRule?.kind ?? 'none'
  );
  const [repeatInterval, setRepeatInterval] = useState<number>(task?.repeatRule?.interval ?? 1);
  const [repeatDaysOfWeek, setRepeatDaysOfWeek] = useState<number[]>(
    task?.repeatRule?.daysOfWeek ?? [1]
  );
  const [repeatDayOfMonth, setRepeatDayOfMonth] = useState<number>(
    task?.repeatRule?.dayOfMonth ?? 1
  );
  const [repeatNth, setRepeatNth] = useState<number>(task?.repeatRule?.nth ?? 2);
  const [repeatWeekday, setRepeatWeekday] = useState<number>(task?.repeatRule?.weekday ?? 2);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const buildRepeatRule = (): RepeatRule | null => {
    if (repeatKind === 'none') return null;
    const base: RepeatRule = {
      kind: repeatKind,
      interval: Math.max(1, repeatInterval),
      label: '',
    };
    if (repeatKind === 'weekly') {
      base.daysOfWeek = repeatDaysOfWeek.length > 0 ? repeatDaysOfWeek : [1];
    } else if (repeatKind === 'monthly') {
      base.dayOfMonth = Math.min(31, Math.max(1, repeatDayOfMonth));
    } else if (repeatKind === 'nthWeekday') {
      base.nth = repeatNth;
      base.weekday = repeatWeekday;
    }
    base.label = formatRepeatLabel(base);
    return base;
  };

  const handleAddSubtask = () => {
    const trimmed = newSubtask.trim();
    if (!trimmed) return;
    setSubtasks((prev) => [
      ...prev,
      { id: createId('sub'), title: trimmed, completed: false, createdAt: new Date().toISOString() },
    ]);
    setNewSubtask('');
  };

  const toggleWeekday = (day: number) => {
    setRepeatDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const cleanDue = dueDate || (reminderWallTime ? todayDateString() : null);
    const reminderTime =
      cleanDue && reminderWallTime ? combineDateAndWallTime(cleanDue, reminderWallTime) : null;

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim().replace(/^#/, '').toLowerCase())
      .filter(Boolean);

    await onSave({
      id: task?.id,
      title: title.trim(),
      notes: notes.trim(),
      dueDate: cleanDue,
      reminderTime,
      reminderWallTime: reminderWallTime || null,
      priority,
      tags,
      projectId: projectId || null,
      estimatedMinutes: Math.max(0, Number(estimatedMinutes) || 0),
      energyLevel,
      subtasks,
      repeatRule: buildRepeatRule(),
      someday: cleanDue ? false : someday,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-slate-200 bg-white shadow-2xl sm:max-w-xl sm:rounded-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white/95 px-5 py-3.5 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
          <h2 id="task-modal-title" className="text-base font-semibold text-slate-900 dark:text-white">
            {task ? 'Edit Task' : 'New Task'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {/* Title */}
          <div>
            <label htmlFor="task-title" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Title
            </label>
            <input
              id="task-title"
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What needs to get done?"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {/* Notes */}
          <div>
            <label htmlFor="task-notes" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Notes
            </label>
            <textarea
              id="task-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Details, links, or context..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {/* Due Date & Reminder Time */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="task-due" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Due Date
              </label>
              <input
                id="task-due"
                type="date"
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  if (e.target.value) setSomeday(false);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="task-reminder" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Reminder Time (escalates +10m / +30m)
              </label>
              <input
                id="task-reminder"
                type="time"
                value={reminderWallTime}
                onChange={(e) => setReminderWallTime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Priority, Project, Energy */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="task-priority" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Priority
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="P1">P1 — Critical</option>
                <option value="P2">P2 — Normal</option>
                <option value="P3">P3 — Low</option>
              </select>
            </div>
            <div>
              <label htmlFor="task-project" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Project
              </label>
              <select
                id="task-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-energy" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Energy Level
              </label>
              <select
                id="task-energy"
                value={energyLevel}
                onChange={(e) => setEnergyLevel(e.target.value as EnergyLevel)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="high">High Energy</option>
                <option value="low">Low Energy</option>
              </select>
            </div>
          </div>

          {/* Estimated Minutes & Tags */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="task-estimate" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Estimated Minutes
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="task-estimate"
                  type="number"
                  min={0}
                  max={720}
                  step={5}
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                  className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <div className="flex flex-wrap gap-1">
                  {ESTIMATE_PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setEstimatedMinutes(m)}
                      className={`rounded-md px-1.5 py-1 text-xs font-medium ${
                        estimatedMinutes === m
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <label htmlFor="task-tags" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Tags (comma separated)
              </label>
              <input
                id="task-tags"
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="finance, calls, errands"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Recurrence Rule Builder */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <label htmlFor="task-repeat" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Recurrence
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <select
                id="task-repeat"
                value={repeatKind}
                onChange={(e) => setRepeatKind(e.target.value as RepeatKind | 'none')}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="none">Does not repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly (day of month)</option>
                <option value="nthWeekday">Custom (e.g., every 2nd Tuesday)</option>
                <option value="afterCompletion">N days after completion</option>
              </select>

              {repeatKind !== 'none' && repeatKind !== 'nthWeekday' && (
                <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <span>{repeatKind === 'afterCompletion' ? 'Wait' : 'Every'}</span>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={repeatInterval}
                    onChange={(e) => setRepeatInterval(Math.max(1, Number(e.target.value) || 1))}
                    aria-label="Recurrence interval"
                    className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900"
                  />
                  <span>
                    {repeatKind === 'daily' && 'day(s)'}
                    {repeatKind === 'weekly' && 'week(s)'}
                    {repeatKind === 'monthly' && 'month(s)'}
                    {repeatKind === 'afterCompletion' && 'day(s) after completion'}
                  </span>
                </div>
              )}
            </div>

            {repeatKind === 'weekly' && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {WEEKDAYS.map((dayName, idx) => (
                  <button
                    key={dayName}
                    type="button"
                    onClick={() => toggleWeekday(idx)}
                    className={`rounded-md px-2 py-1 text-xs font-medium ${
                      repeatDaysOfWeek.includes(idx)
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                    }`}
                  >
                    {dayName}
                  </button>
                ))}
              </div>
            )}

            {repeatKind === 'monthly' && (
              <div className="mt-2.5 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>On day</span>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={repeatDayOfMonth}
                  onChange={(e) => setRepeatDayOfMonth(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
                  aria-label="Day of month"
                  className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900"
                />
                <span>of the month</span>
              </div>
            )}

            {repeatKind === 'nthWeekday' && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-600 dark:text-slate-300">Every</span>
                <select
                  value={repeatNth}
                  onChange={(e) => setRepeatNth(Number(e.target.value))}
                  aria-label="Ordinal week of month"
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value={1}>1st</option>
                  <option value={2}>2nd</option>
                  <option value={3}>3rd</option>
                  <option value={4}>4th</option>
                  <option value={-1}>Last</option>
                </select>
                <select
                  value={repeatWeekday}
                  onChange={(e) => setRepeatWeekday(Number(e.target.value))}
                  aria-label="Weekday"
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-700 dark:bg-slate-900"
                >
                  {WEEKDAYS.map((w, i) => (
                    <option key={w} value={i}>
                      {w}
                    </option>
                  ))}
                </select>
                <span className="text-slate-600 dark:text-slate-300">of each month</span>
              </div>
            )}
          </div>

          {/* Subtasks */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Subtasks
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSubtask();
                  }
                }}
                placeholder="Add a step..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddSubtask}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </div>
            {subtasks.length > 0 && (
              <ul className="mt-2 space-y-1.5">
                {subtasks.map((st) => (
                  <li
                    key={st.id}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs dark:bg-slate-950"
                  >
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={st.completed}
                        onChange={() =>
                          setSubtasks((prev) =>
                            prev.map((item) =>
                              item.id === st.id ? { ...item, completed: !item.completed } : item
                            )
                          )
                        }
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span className={st.completed ? 'line-through text-slate-400' : ''}>
                        {st.title}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setSubtasks((prev) => prev.filter((item) => item.id !== st.id))}
                      aria-label={`Remove subtask ${st.title}`}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {!dueDate && (
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={someday}
                onChange={(e) => setSomeday(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Show in Someday list
            </label>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700"
            >
              {task ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
