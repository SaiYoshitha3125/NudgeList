import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  BatteryCharging,
  BatteryLow,
  Calendar,
  Clock,
  Folder,
  Plus,
  Repeat,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type {
  EnergyLevel,
  ParsedQuickAdd,
  Priority,
  Project,
  RepeatRule,
} from '../types/models';
import { parseQuickAdd } from '../lib/nlParser';
import {
  combineDateAndWallTime,
  formatFriendlyDate,
  formatMinutes,
  todayDateString,
} from '../lib/dateUtils';
import { formatRepeatLabel } from '../lib/recurrence';

interface QuickAddBarProps {
  inputRef?: React.RefObject<HTMLInputElement | null>;
  projects: Project[];
  defaultDueDate?: string | null;
  onAddTask: (payload: {
    title: string;
    dueDate: string | null;
    reminderTime: string | null;
    reminderWallTime: string | null;
    repeatRule: RepeatRule | null;
    priority: Priority;
    tags: string[];
    projectId: string | null;
    estimatedMinutes: number;
    energyLevel: EnergyLevel;
  }) => Promise<void>;
}

const PRIORITIES: Priority[] = ['P1', 'P2', 'P3'];
const ESTIMATE_STEPS = [15, 30, 45, 60, 90, 120];

export const QuickAddBar: React.FC<QuickAddBarProps> = ({
  inputRef,
  projects,
  defaultDueDate = null,
  onAddTask,
}) => {
  const internalRef = useRef<HTMLInputElement | null>(null);
  const ref = inputRef ?? internalRef;

  const [rawText, setRawText] = useState('');
  const [overrides, setOverrides] = useState<Partial<ParsedQuickAdd & { projectId: string | null }>>(
    {}
  );
  const [editingChip, setEditingChip] = useState<
    null | 'dueDate' | 'reminder' | 'repeat' | 'project'
  >(null);

  // Re-parse whenever text changes
  const parsed = useMemo(() => {
    if (!rawText.trim()) return null;
    return parseQuickAdd(rawText);
  }, [rawText]);

  // Clear manual overrides when input is emptied
  useEffect(() => {
    if (!rawText.trim()) {
      setOverrides({});
      setEditingChip(null);
    }
  }, [rawText]);

  // Merge auto-parsed fields with any chip edits the user made before saving
  const effective = useMemo(() => {
    if (!parsed) return null;

    const matchedProject = parsed.projectName
      ? projects.find((p) => p.name.toLowerCase() === parsed.projectName?.toLowerCase())
      : undefined;

    const dueDate =
      overrides.dueDate !== undefined ? overrides.dueDate : parsed.dueDate ?? defaultDueDate;
    const reminderWallTime =
      overrides.reminderWallTime !== undefined
        ? overrides.reminderWallTime
        : parsed.reminderWallTime;
    const reminderTime =
      dueDate && reminderWallTime
        ? combineDateAndWallTime(dueDate, reminderWallTime)
        : reminderWallTime
          ? combineDateAndWallTime(todayDateString(), reminderWallTime)
          : null;

    return {
      title: overrides.title !== undefined ? overrides.title : parsed.title,
      dueDate: dueDate ?? (reminderWallTime ? todayDateString() : null),
      reminderTime,
      reminderWallTime,
      repeatRule:
        overrides.repeatRule !== undefined ? overrides.repeatRule : parsed.repeatRule,
      priority: overrides.priority ?? parsed.priority,
      tags: overrides.tags ?? parsed.tags,
      projectId:
        overrides.projectId !== undefined ? overrides.projectId : matchedProject?.id ?? null,
      estimatedMinutes: overrides.estimatedMinutes ?? parsed.estimatedMinutes,
      energyLevel: overrides.energyLevel ?? parsed.energyLevel,
    };
  }, [parsed, overrides, projects, defaultDueDate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effective || !effective.title.trim()) return;
    await onAddTask(effective);
    setRawText('');
    setOverrides({});
    setEditingChip(null);
  };

  const cyclePriority = () => {
    if (!effective) return;
    const idx = PRIORITIES.indexOf(effective.priority);
    setOverrides((prev) => ({
      ...prev,
      priority: PRIORITIES[(idx + 1) % PRIORITIES.length],
    }));
  };

  const cycleEstimate = () => {
    if (!effective) return;
    const idx = ESTIMATE_STEPS.indexOf(effective.estimatedMinutes);
    const next = ESTIMATE_STEPS[(idx + 1) % ESTIMATE_STEPS.length];
    setOverrides((prev) => ({ ...prev, estimatedMinutes: next }));
  };

  const toggleEnergy = () => {
    if (!effective) return;
    setOverrides((prev) => ({
      ...prev,
      energyLevel: effective.energyLevel === 'high' ? 'low' : 'high',
    }));
  };

  const quickSetRepeat = (preset: string) => {
    let rule: RepeatRule | null = null;
    if (preset === 'daily') rule = { kind: 'daily', interval: 1, label: '' };
    else if (preset === 'weekly')
      rule = { kind: 'weekly', interval: 1, daysOfWeek: [new Date().getDay()], label: '' };
    else if (preset === 'monthly1st')
      rule = { kind: 'monthly', interval: 1, dayOfMonth: 1, label: '' };
    else if (preset === '2ndTue')
      rule = { kind: 'nthWeekday', interval: 1, nth: 2, weekday: 2, label: '' };
    else if (preset === 'after3')
      rule = { kind: 'afterCompletion', interval: 3, label: '' };

    if (rule) rule.label = formatRepeatLabel(rule);
    setOverrides((prev) => ({ ...prev, repeatRule: rule }));
    setEditingChip(null);
  };

  const selectedProject = projects.find((p) => p.id === effective?.projectId);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs transition-all focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-500/15 dark:border-slate-800 dark:bg-slate-900 dark:focus-within:border-indigo-500">
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 shrink-0 text-indigo-500" aria-hidden="true" />
        <input
          ref={ref}
          type="text"
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder='Quick add: "call mom tomorrow 6pm" or "pay rent every 1st at 9am !P1 #bills"'
          aria-label="Quick add task with natural language"
          className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={!effective?.title.trim()}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </button>
      </form>

      {/* Editable Parsed Chips Preview */}
      {effective && (
        <div className="mt-2.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">
              Title:{' '}
              <strong className="font-semibold text-slate-800 dark:text-slate-100">
                {effective.title}
              </strong>
            </span>
            <span className="shrink-0 text-[11px]">Click any chip to edit before saving</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Due Date Chip */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setEditingChip(editingChip === 'dueDate' ? null : 'dueDate')}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${
                  effective.dueDate
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                <Calendar className="h-3 w-3" />
                {effective.dueDate ? formatFriendlyDate(effective.dueDate) : 'No date'}
              </button>
              {editingChip === 'dueDate' && (
                <div className="absolute left-0 top-8 z-20 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  <input
                    type="date"
                    value={effective.dueDate ?? ''}
                    onChange={(e) => {
                      setOverrides((prev) => ({ ...prev, dueDate: e.target.value || null }));
                      setEditingChip(null);
                    }}
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setOverrides((prev) => ({ ...prev, dueDate: null }));
                      setEditingChip(null);
                    }}
                    className="text-xs text-rose-500 hover:underline"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            {/* Reminder Time Chip */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setEditingChip(editingChip === 'reminder' ? null : 'reminder')}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${
                  effective.reminderWallTime
                    ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                <AlarmClock className="h-3 w-3" />
                {effective.reminderWallTime ? effective.reminderWallTime : 'No reminder'}
              </button>
              {editingChip === 'reminder' && (
                <div className="absolute left-0 top-8 z-20 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  <input
                    type="time"
                    value={effective.reminderWallTime ?? ''}
                    onChange={(e) => {
                      setOverrides((prev) => ({
                        ...prev,
                        reminderWallTime: e.target.value || null,
                      }));
                      setEditingChip(null);
                    }}
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setOverrides((prev) => ({ ...prev, reminderWallTime: null }));
                      setEditingChip(null);
                    }}
                    className="text-xs text-rose-500 hover:underline"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            {/* Repeat Rule Chip */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setEditingChip(editingChip === 'repeat' ? null : 'repeat')}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${
                  effective.repeatRule
                    ? 'bg-violet-50 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                <Repeat className="h-3 w-3" />
                {effective.repeatRule ? effective.repeatRule.label : 'One-time'}
              </button>
              {editingChip === 'repeat' && (
                <div className="absolute left-0 top-8 z-20 w-52 space-y-1 rounded-xl border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  {[
                    { id: 'none', label: 'Does not repeat' },
                    { id: 'daily', label: 'Every day' },
                    { id: 'weekly', label: 'Every week' },
                    { id: 'monthly1st', label: 'Every 1st of month' },
                    { id: '2ndTue', label: 'Every 2nd Tuesday' },
                    { id: 'after3', label: '3 days after completion' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => quickSetRepeat(opt.id)}
                      className="block w-full rounded-lg px-2 py-1 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Priority Chip (click to cycle) */}
            <button
              type="button"
              onClick={cyclePriority}
              title="Click to cycle priority"
              className={`rounded-lg px-2 py-1 text-xs font-semibold ${
                effective.priority === 'P1'
                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                  : effective.priority === 'P2'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {effective.priority}
            </button>

            {/* Estimate Chip (click to cycle) */}
            <button
              type="button"
              onClick={cycleEstimate}
              title="Click to adjust duration estimate"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
            >
              <Clock className="h-3 w-3" />
              {formatMinutes(effective.estimatedMinutes)}
            </button>

            {/* Energy Chip */}
            <button
              type="button"
              onClick={toggleEnergy}
              title="Click to toggle energy level"
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium ${
                effective.energyLevel === 'high'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
              }`}
            >
              {effective.energyLevel === 'high' ? (
                <BatteryCharging className="h-3 w-3" />
              ) : (
                <BatteryLow className="h-3 w-3" />
              )}
              {effective.energyLevel === 'high' ? 'High energy' : 'Low energy'}
            </button>

            {/* Project Chip */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setEditingChip(editingChip === 'project' ? null : 'project')}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <Folder
                  className="h-3 w-3"
                  style={{ color: selectedProject?.color ?? '#94a3b8' }}
                />
                {selectedProject ? selectedProject.name : 'No project'}
              </button>
              {editingChip === 'project' && (
                <div className="absolute left-0 top-8 z-20 w-44 space-y-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => {
                      setOverrides((prev) => ({ ...prev, projectId: null }));
                      setEditingChip(null);
                    }}
                    className="block w-full rounded-lg px-2 py-1 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    No project
                  </button>
                  {projects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setOverrides((prev) => ({ ...prev, projectId: p.id }));
                        setEditingChip(null);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Tag Chips */}
            {effective.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                <Tag className="h-2.5 w-2.5" />
                {tag}
                <button
                  type="button"
                  onClick={() =>
                    setOverrides((prev) => ({
                      ...prev,
                      tags: effective.tags.filter((t) => t !== tag),
                    }))
                  }
                  aria-label={`Remove tag ${tag}`}
                  className="ml-0.5 hover:text-rose-500"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
