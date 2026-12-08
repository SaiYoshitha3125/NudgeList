import React from 'react';
import {
  AlarmClock,
  BatteryCharging,
  BatteryLow,
  Calendar,
  Check,
  Clock,
  Folder,
  Play,
  Repeat,
  Tag,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import type { Project, Task } from '../types/models';
import {
  formatFriendlyDate,
  formatMinutes,
  formatReminderDateTime,
  isDateOverdue,
} from '../lib/dateUtils';

interface TaskCardProps {
  task: Task;
  project?: Project;
  snoozeLimit: number;
  onToggleComplete: (task: Task) => void;
  onEdit: (task: Task) => void;
  onSnooze: (task: Task) => void;
  onDelete: (task: Task) => void;
  onToggleSubtask: (taskId: string, subtaskId: string) => void;
  onFocusTask?: (task: Task) => void;
  onSelectTag?: (tag: string) => void;
}

const PRIORITY_STYLES: Record<Task['priority'], string> = {
  P1: 'border-rose-500 text-rose-600 bg-rose-50 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-500/60',
  P2: 'border-amber-500 text-amber-700 bg-amber-50 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-500/60',
  P3: 'border-slate-300 text-slate-600 bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const CHECKBOX_RING: Record<Task['priority'], string> = {
  P1: 'border-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40',
  P2: 'border-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/40',
  P3: 'border-slate-400 hover:bg-slate-100 dark:border-slate-500 dark:hover:bg-slate-800',
};

export const TaskCard: React.FC<TaskCardProps> = ({
  task,
  project,
  snoozeLimit,
  onToggleComplete,
  onEdit,
  onSnooze,
  onDelete,
  onToggleSubtask,
  onFocusTask,
  onSelectTag,
}) => {
  const isCompleted = task.status === 'completed';
  const overdue = !isCompleted && isDateOverdue(task.dueDate);
  const atSnoozeLimit = task.snoozeCount >= snoozeLimit;
  const completedSubtasks = task.subtasks.filter((s) => s.completed).length;

  return (
    <article
      className={`group relative rounded-xl border p-3.5 transition-all ${
        isCompleted
          ? 'border-slate-200/70 bg-slate-50/70 opacity-70 dark:border-slate-800/70 dark:bg-slate-900/40'
          : overdue
            ? 'border-rose-200 bg-white shadow-xs hover:border-rose-300 dark:border-rose-900/60 dark:bg-slate-900 dark:hover:border-rose-800'
            : 'border-slate-200 bg-white shadow-xs hover:border-indigo-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700'
      }`}
    >
      <div className="flex items-start gap-3">
        {/* Completion Checkbox */}
        <button
          type="button"
          onClick={() => onToggleComplete(task)}
          aria-label={isCompleted ? `Mark "${task.title}" incomplete` : `Complete "${task.title}"`}
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
            isCompleted
              ? 'border-emerald-500 bg-emerald-500 text-white'
              : CHECKBOX_RING[task.priority]
          }`}
        >
          {isCompleted && <Check className="h-3.5 w-3.5 stroke-[3]" />}
        </button>

        {/* Main Content */}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => onEdit(task)}
              className="text-left focus:outline-none"
            >
              <h3
                className={`text-sm font-semibold leading-snug sm:text-[15px] ${
                  isCompleted
                    ? 'text-slate-500 line-through dark:text-slate-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {task.title}
              </h3>
            </button>

            {/* Quick Action Buttons */}
            {!isCompleted && (
              <div className="flex shrink-0 items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                {onFocusTask && (
                  <button
                    type="button"
                    onClick={() => onFocusTask(task)}
                    title="Do now (start focus timer)"
                    aria-label={`Start focus timer for ${task.title}`}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300"
                  >
                    <Play className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSnooze(task)}
                  title={
                    atSnoozeLimit
                      ? `Snooze limit reached (${task.snoozeCount}/${snoozeLimit}) — click to decide`
                      : `Snooze (${task.snoozeCount}/${snoozeLimit} used)`
                  }
                  aria-label={`Snooze ${task.title}`}
                  className={`rounded-lg p-1.5 transition-colors ${
                    atSnoozeLimit
                      ? 'bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300'
                      : 'text-slate-500 hover:bg-amber-50 hover:text-amber-600 dark:text-slate-400 dark:hover:bg-amber-950/50 dark:hover:text-amber-300'
                  }`}
                >
                  <AlarmClock className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(task)}
                  title="Delete task"
                  aria-label={`Delete ${task.title}`}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {task.notes && (
            <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
              {task.notes}
            </p>
          )}

          {/* Metadata Pills */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <span
              className={`inline-flex items-center rounded-md border px-1.5 py-0.5 font-semibold ${PRIORITY_STYLES[task.priority]}`}
            >
              {task.priority}
            </span>

            {task.dueDate && (
              <span
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium ${
                  overdue
                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Calendar className="h-3 w-3" />
                {formatFriendlyDate(task.dueDate)}
              </span>
            )}

            {task.reminderTime && (
              <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                <AlarmClock className="h-3 w-3" />
                {formatReminderDateTime(task.reminderTime)}
              </span>
            )}

            {task.repeatRule && (
              <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 font-medium text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                <Repeat className="h-3 w-3" />
                {task.repeatRule.label}
              </span>
            )}

            {task.estimatedMinutes > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <Clock className="h-3 w-3" />
                {formatMinutes(task.estimatedMinutes)}
              </span>
            )}

            <span
              title={`${task.energyLevel === 'high' ? 'High' : 'Low'} energy task`}
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${
                task.energyLevel === 'high'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
              }`}
            >
              {task.energyLevel === 'high' ? (
                <BatteryCharging className="h-3 w-3" />
              ) : (
                <BatteryLow className="h-3 w-3" />
              )}
              {task.energyLevel === 'high' ? 'High' : 'Low'}
            </span>

            {project && (
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <Folder className="h-3 w-3" style={{ color: project.color }} />
                {project.name}
              </span>
            )}

            {task.snoozeCount > 0 && (
              <span
                className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium ${
                  atSnoozeLimit
                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                    : 'bg-amber-100/80 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {atSnoozeLimit && <AlertTriangle className="h-3 w-3" />}
                Snoozed {task.snoozeCount}/{snoozeLimit}
              </span>
            )}

            {task.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onSelectTag?.(tag)}
                className="inline-flex items-center gap-0.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600 hover:bg-indigo-100 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-indigo-950 dark:hover:text-indigo-300"
              >
                <Tag className="h-2.5 w-2.5" />
                {tag}
              </button>
            ))}
          </div>

          {task.lastRescheduleReason && (
            <p className="mt-1.5 text-[11px] italic text-amber-700 dark:text-amber-300">
              Reschedule note: “{task.lastRescheduleReason}”
            </p>
          )}

          {/* Inline Subtasks */}
          {task.subtasks.length > 0 && (
            <div className="mt-2.5 space-y-1 border-t border-slate-100 pt-2 dark:border-slate-800">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>
                  Subtasks ({completedSubtasks}/{task.subtasks.length})
                </span>
              </div>
              <ul className="space-y-1">
                {task.subtasks.map((st) => (
                  <li key={st.id} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleSubtask(task.id, st.id)}
                      aria-label={`Toggle subtask ${st.title}`}
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                        st.completed
                          ? 'border-emerald-500 bg-emerald-500 text-white'
                          : 'border-slate-300 hover:border-indigo-400 dark:border-slate-600'
                      }`}
                    >
                      {st.completed && <Check className="h-3 w-3 stroke-[3]" />}
                    </button>
                    <span
                      className={`text-xs ${
                        st.completed
                          ? 'text-slate-400 line-through dark:text-slate-500'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {st.title}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
