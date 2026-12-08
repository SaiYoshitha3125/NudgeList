import React, { useMemo } from 'react';
import { AlarmClock, Award, Calendar, Flame, TrendingUp } from 'lucide-react';
import type { SnoozeEvent, Task } from '../types/models';
import { computeWeeklyReport } from '../lib/analytics';

interface WeeklyReportViewProps {
  tasks: Task[];
  snoozeEvents: SnoozeEvent[];
}

const HEATMAP_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-slate-100 dark:bg-slate-800/80',
  1: 'bg-emerald-200 dark:bg-emerald-900/80',
  2: 'bg-emerald-400 dark:bg-emerald-700',
  3: 'bg-emerald-500 dark:bg-emerald-500',
  4: 'bg-emerald-700 dark:bg-emerald-400',
};

export const WeeklyReportView: React.FC<WeeklyReportViewProps> = ({
  tasks,
  snoozeEvents,
}) => {
  const report = useMemo(() => computeWeeklyReport(tasks, snoozeEvents), [tasks, snoozeEvents]);

  const maxDayCount = Math.max(1, ...report.weekdayBreakdown.map((d) => d.count));

  // Organize 84 heatmap cells into 12 weekly columns of 7 days
  const weeks = useMemo(() => {
    const cols: typeof report.heatmap[] = [];
    for (let i = 0; i < report.heatmap.length; i += 7) {
      cols.push(report.heatmap.slice(i, i + 7));
    }
    return cols;
  }, [report.heatmap]);

  return (
    <div className="space-y-5">
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              7-Day Completion Rate
            </span>
            <TrendingUp className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {report.completionRatePct}%
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {report.completedLast7Days} of {report.totalActionableLast7Days} tasks done
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Current Streak
            </span>
            <Flame className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {report.currentStreak} {report.currentStreak === 1 ? 'day' : 'days'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Best streak: {report.bestStreak} days
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Busiest Weekday
            </span>
            <Calendar className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {report.busiestWeekday ? report.busiestWeekday.fullName : '—'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {report.busiestWeekday
              ? `${report.busiestWeekday.count} tasks completed`
              : 'Complete tasks to see trends'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Completed
            </span>
            <Award className="h-4 w-4 text-violet-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {report.totalCompletedAllTime}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">All-time completions</p>
        </div>
      </div>

      {/* Completion Heatmap (Last 12 Weeks) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Completion Heatmap (Last 12 Weeks)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Hover or focus any day square to see exact completions
            </p>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>Less</span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span
                key={lvl}
                className={`inline-block h-3 w-3 rounded-[3px] ${HEATMAP_COLORS[lvl]}`}
              />
            ))}
            <span>More</span>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex gap-1.5" role="grid" aria-label="12-week completion heatmap">
            {weeks.map((week, wIdx) => (
              <div key={wIdx} className="flex flex-col gap-1.5" role="row">
                {week.map((cell) => (
                  <div
                    key={cell.date}
                    role="gridcell"
                    tabIndex={0}
                    title={cell.label}
                    aria-label={cell.label}
                    className={`h-4 w-4 rounded-[4px] transition-transform hover:scale-125 sm:h-5 sm:w-5 ${HEATMAP_COLORS[cell.level]}`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom 2-Column Grid: Weekday Breakdown & Most Postponed */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Weekday Activity Chart */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Completions by Weekday
          </h3>
          <div className="mt-4 flex h-40 items-end justify-between gap-2">
            {report.weekdayBreakdown.map((day) => {
              const heightPct = Math.max(8, Math.round((day.count / maxDayCount) * 100));
              const isBusiest = report.busiestWeekday?.dayIndex === day.dayIndex;
              return (
                <div key={day.shortName} className="flex flex-1 flex-col items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {day.count}
                  </span>
                  <div className="flex h-28 w-full items-end justify-center">
                    <div
                      className={`w-full max-w-[34px] rounded-t-lg transition-all ${
                        isBusiest
                          ? 'bg-indigo-600 dark:bg-indigo-500'
                          : 'bg-indigo-200 dark:bg-indigo-900/70'
                      }`}
                      style={{ height: `${day.count === 0 ? 6 : heightPct}%` }}
                    />
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {day.shortName}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Most-Postponed Tasks */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Most-Postponed Tasks
            </h3>
            <AlarmClock className="h-4 w-4 text-amber-500" />
          </div>

          {report.mostPostponed.length === 0 ? (
            <p className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No snoozed tasks yet — great follow-through!
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {report.mostPostponed.map((item) => (
                <li
                  key={item.taskId}
                  className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-950"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {item.title}
                    </p>
                    {item.lastReason && (
                      <p className="mt-0.5 text-[11px] italic text-slate-500 dark:text-slate-400">
                        Reason: “{item.lastReason}”
                      </p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                      item.snoozeCount >= 3
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                    }`}
                  >
                    {item.snoozeCount}×
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
