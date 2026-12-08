import React from 'react';
import { AlertTriangle, ArrowRight, Gauge } from 'lucide-react';
import type { Task } from '../types/models';
import { analyzeDailyCapacity } from '../lib/capacity';
import { formatMinutes } from '../lib/dateUtils';

interface CapacityBannerProps {
  todayTasks: Task[];
  dailyCapacityHours: number;
  onChangeCapacity: (hours: number) => Promise<void>;
  onMoveToTomorrow: (taskId: string) => Promise<void>;
  onMoveAllSuggested: (taskIds: string[]) => Promise<void>;
}

export const CapacityBanner: React.FC<CapacityBannerProps> = ({
  todayTasks,
  dailyCapacityHours,
  onChangeCapacity,
  onMoveToTomorrow,
  onMoveAllSuggested,
}) => {
  const analysis = analyzeDailyCapacity(todayTasks, dailyCapacityHours);
  const clampedPct = Math.min(100, analysis.utilizationPct);

  return (
    <section
      aria-label="Daily capacity planner"
      className={`rounded-2xl border p-4 transition-colors ${
        analysis.isOverloaded
          ? 'border-amber-300 bg-amber-50/90 dark:border-amber-800/80 dark:bg-amber-950/35'
          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {analysis.isOverloaded ? (
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          ) : (
            <Gauge className="h-4 w-4 text-indigo-500" />
          )}
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
            Daily Capacity
          </span>
          <span
            className={`text-xs font-bold ${
              analysis.isOverloaded
                ? 'text-amber-800 dark:text-amber-300'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {formatMinutes(analysis.totalMinutes)} / {formatMinutes(analysis.capacityMinutes)} (
            {analysis.utilizationPct}%)
          </span>
        </div>

        {/* Inline capacity adjuster */}
        <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
          <label htmlFor="daily-cap-hours">Limit:</label>
          <select
            id="daily-cap-hours"
            value={dailyCapacityHours}
            onChange={(e) => onChangeCapacity(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 10, 12].map((h) => (
              <option key={h} value={h}>
                {h}h / day
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            analysis.isOverloaded
              ? 'bg-amber-500'
              : analysis.utilizationPct >= 80
                ? 'bg-indigo-500'
                : 'bg-emerald-500'
          }`}
          style={{ width: `${clampedPct}%` }}
        />
      </div>

      {/* Overload Warning & Suggested Moves */}
      {analysis.isOverloaded && (
        <div className="mt-3 border-t border-amber-200/80 pt-3 dark:border-amber-900/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-amber-950 dark:text-amber-200">
              Overloaded by <strong>{formatMinutes(analysis.overloadMinutes)}</strong>. Consider
              moving lower-priority work to tomorrow:
            </p>
            {analysis.suggestedToMove.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  onMoveAllSuggested(analysis.suggestedToMove.map((t) => t.id))
                }
                className="rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700"
              >
                Move All Suggested ({analysis.suggestedToMove.length})
              </button>
            )}
          </div>

          <ul className="mt-2 space-y-1.5">
            {analysis.suggestedToMove.map((t) => (
              <li
                key={t.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-white/80 px-3 py-1.5 text-xs dark:bg-slate-900/80"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {t.priority}
                  </span>
                  <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                    {t.title}
                  </span>
                  <span className="shrink-0 text-slate-500">
                    ({formatMinutes(t.estimatedMinutes)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onMoveToTomorrow(t.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-200 dark:bg-amber-900/60 dark:text-amber-100"
                >
                  Tomorrow <ArrowRight className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
