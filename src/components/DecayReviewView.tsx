import React, { useState } from 'react';
import { Calendar, CheckCircle2, HelpCircle, Trash2 } from 'lucide-react';
import type { Project, Task } from '../types/models';
import { daysSinceTouched } from '../lib/decay';
import { todayDateString, tomorrowDateString } from '../lib/dateUtils';

interface DecayReviewViewProps {
  tasks: Task[];
  projects: Project[];
  decayDays: number;
  onKeep: (taskId: string) => Promise<void>;
  onReschedule: (taskId: string, dueDate: string) => Promise<void>;
  onDrop: (taskId: string) => Promise<void>;
}

export const DecayReviewView: React.FC<DecayReviewViewProps> = ({
  tasks,
  projects,
  decayDays,
  onKeep,
  onReschedule,
  onDrop,
}) => {
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);
  const [customDate, setCustomDate] = useState(tomorrowDateString());

  const projectMap = new Map(projects.map((p) => [p.id, p]));

  if (tasks.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
        <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
          Your list is fresh!
        </h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          No open tasks have been sitting untouched for {decayDays}+ days.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-violet-200 bg-violet-50/80 p-4 dark:border-violet-900/60 dark:bg-violet-950/30">
        <div className="flex items-start gap-3">
          <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-violet-600 dark:text-violet-400" />
          <div>
            <h3 className="text-sm font-semibold text-violet-950 dark:text-violet-100">
              Still real? ({tasks.length} untouched {tasks.length === 1 ? 'task' : 'tasks'})
            </h3>
            <p className="mt-0.5 text-xs text-violet-800/80 dark:text-violet-300/80">
              These open tasks haven&apos;t been touched in {decayDays}+ days. Keep what still
              matters, reschedule it intentionally, or drop it guilt-free.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {tasks.map((task) => {
          const days = daysSinceTouched(task);
          const proj = task.projectId ? projectMap.get(task.projectId) : undefined;
          const isPickerOpen = reschedulingId === task.id;

          return (
            <article
              key={task.id}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {task.title}
                    </h4>
                    <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                      Untouched {days} days
                    </span>
                    {proj && (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        · {proj.name}
                      </span>
                    )}
                  </div>
                  {task.notes && (
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{task.notes}</p>
                  )}
                </div>

                {/* Keep / Reschedule / Drop buttons */}
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onKeep(task.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Keep
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setReschedulingId(isPickerOpen ? null : task.id)
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    Reschedule
                  </button>
                  <button
                    type="button"
                    onClick={() => onDrop(task.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300 dark:hover:bg-rose-900/60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Drop
                  </button>
                </div>
              </div>

              {isPickerOpen && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={async () => {
                      await onReschedule(task.id, todayDateString());
                      setReschedulingId(null);
                    }}
                    className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await onReschedule(task.id, tomorrowDateString());
                      setReschedulingId(null);
                    }}
                    className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Tomorrow
                  </button>
                  <input
                    type="date"
                    value={customDate}
                    onChange={(e) => setCustomDate(e.target.value)}
                    aria-label="Choose new due date"
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!customDate) return;
                      await onReschedule(task.id, customDate);
                      setReschedulingId(null);
                    }}
                    className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Save Date
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
};
