import {
  format,
  parseISO,
  startOfDay,
  subDays,
  isWithinInterval,
} from 'date-fns';
import type { SnoozeEvent, Task } from '../types/models';
import { parseLocalDate, toLocalDateString } from './dateUtils';

export interface PostponedTaskStat {
  taskId: string;
  title: string;
  snoozeCount: number;
  lastReason?: string | null;
}

export interface HeatmapCell {
  date: string; // YYYY-MM-DD
  label: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface WeekdayStat {
  dayIndex: number; // 0 Sun..6 Sat
  shortName: string;
  fullName: string;
  count: number;
}

export interface WeeklyReportData {
  completedLast7Days: number;
  totalActionableLast7Days: number;
  completionRatePct: number;
  currentStreak: number;
  bestStreak: number;
  busiestWeekday: WeekdayStat | null;
  weekdayBreakdown: WeekdayStat[];
  mostPostponed: PostponedTaskStat[];
  heatmap: HeatmapCell[];
  totalCompletedAllTime: number;
}

const WEEKDAY_META = [
  { shortName: 'Sun', fullName: 'Sunday' },
  { shortName: 'Mon', fullName: 'Monday' },
  { shortName: 'Tue', fullName: 'Tuesday' },
  { shortName: 'Wed', fullName: 'Wednesday' },
  { shortName: 'Thu', fullName: 'Thursday' },
  { shortName: 'Fri', fullName: 'Friday' },
  { shortName: 'Sat', fullName: 'Saturday' },
];

/** Compute all Weekly Report metrics and an 84-day (12-week) completion heatmap */
export function computeWeeklyReport(
  tasks: Task[],
  snoozeEvents: SnoozeEvent[],
  now: Date = new Date()
): WeeklyReportData {
  const todayStart = startOfDay(now);
  const weekStart = startOfDay(subDays(todayStart, 6)); // inclusive 7-day window

  // Map YYYY-MM-DD -> completion count across all completed tasks
  const dailyCompletions = new Map<string, number>();
  const completedTasks = tasks.filter((t) => t.status === 'completed' && t.completedAt);

  for (const t of completedTasks) {
    const dayKey = toLocalDateString(parseISO(t.completedAt!));
    dailyCompletions.set(dayKey, (dailyCompletions.get(dayKey) ?? 0) + 1);
  }

  // 1. Completion rate over last 7 days
  const completedLast7Days = completedTasks.filter((t) =>
    isWithinInterval(parseISO(t.completedAt!), { start: weekStart, end: now })
  ).length;

  const openOrDroppedDueLast7Days = tasks.filter((t) => {
    if (t.status === 'completed' || !t.dueDate) return false;
    const due = parseLocalDate(t.dueDate);
    return isWithinInterval(due, { start: weekStart, end: todayStart });
  }).length;

  const totalActionableLast7Days = completedLast7Days + openOrDroppedDueLast7Days;
  const completionRatePct =
    totalActionableLast7Days > 0
      ? Math.round((completedLast7Days / totalActionableLast7Days) * 100)
      : 0;

  // 2. Current streak (consecutive days with >= 1 completion ending today or yesterday)
  let currentStreak = 0;
  const todayKey = toLocalDateString(todayStart);
  let cursor = dailyCompletions.has(todayKey) ? todayStart : subDays(todayStart, 1);
  while (dailyCompletions.get(toLocalDateString(cursor))) {
    currentStreak += 1;
    cursor = subDays(cursor, 1);
  }

  // Best streak across all recorded completion days
  const sortedDoneDays = Array.from(dailyCompletions.keys()).sort();
  let bestStreak = 0;
  let running = 0;
  let prevDay: Date | null = null;
  for (const key of sortedDoneDays) {
    const dt = parseLocalDate(key);
    if (prevDay && Math.round((dt.getTime() - prevDay.getTime()) / 86400000) === 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > bestStreak) bestStreak = running;
    prevDay = dt;
  }

  // 3. Weekday breakdown & busiest weekday (uses all completed tasks for meaningful signal)
  const weekdayCounts = new Array<number>(7).fill(0);
  for (const t of completedTasks) {
    const dow = parseISO(t.completedAt!).getDay();
    weekdayCounts[dow] += 1;
  }
  const weekdayBreakdown: WeekdayStat[] = WEEKDAY_META.map((meta, idx) => ({
    dayIndex: idx,
    shortName: meta.shortName,
    fullName: meta.fullName,
    count: weekdayCounts[idx],
  }));

  const maxWeekdayCount = Math.max(...weekdayCounts);
  const busiestWeekday =
    maxWeekdayCount > 0
      ? weekdayBreakdown.find((w) => w.count === maxWeekdayCount) ?? null
      : null;

  // 4. Most-postponed tasks (merges SnoozeEvent log and task.snoozeCount)
  const postponedMap = new Map<string, PostponedTaskStat>();
  const taskMap = new Map(tasks.map((t) => [t.id, t]));

  for (const ev of snoozeEvents) {
    const existing = postponedMap.get(ev.taskId);
    const liveTask = taskMap.get(ev.taskId);
    if (existing) {
      existing.snoozeCount += 1;
      if (ev.reason) existing.lastReason = ev.reason;
    } else {
      postponedMap.set(ev.taskId, {
        taskId: ev.taskId,
        title: liveTask?.title ?? ev.taskTitle,
        snoozeCount: 1,
        lastReason: ev.reason ?? liveTask?.lastRescheduleReason ?? null,
      });
    }
  }

  for (const t of tasks) {
    if (t.snoozeCount > 0) {
      const existing = postponedMap.get(t.id);
      if (!existing || t.snoozeCount > existing.snoozeCount) {
        postponedMap.set(t.id, {
          taskId: t.id,
          title: t.title,
          snoozeCount: t.snoozeCount,
          lastReason: t.lastRescheduleReason,
        });
      }
    }
  }

  const mostPostponed = Array.from(postponedMap.values())
    .sort((a, b) => b.snoozeCount - a.snoozeCount)
    .slice(0, 6);

  // 5. 12-week (84 days) completion heatmap ending today
  const heatmap: HeatmapCell[] = [];
  for (let i = 83; i >= 0; i--) {
    const day = subDays(todayStart, i);
    const key = toLocalDateString(day);
    const count = dailyCompletions.get(key) ?? 0;
    const level: 0 | 1 | 2 | 3 | 4 =
      count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : count <= 4 ? 3 : 4;
    heatmap.push({
      date: key,
      label: `${format(day, 'MMM d, yyyy')}: ${count} ${count === 1 ? 'task' : 'tasks'} completed`,
      count,
      level,
    });
  }

  return {
    completedLast7Days,
    totalActionableLast7Days,
    completionRatePct,
    currentStreak,
    bestStreak,
    busiestWeekday,
    weekdayBreakdown,
    mostPostponed,
    heatmap,
    totalCompletedAllTime: completedTasks.length,
  };
}
