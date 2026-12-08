import {
  addDays,
  addMonths,
  addWeeks,
  getDaysInMonth,
  isBefore,
  startOfDay,
  startOfMonth,
} from 'date-fns';
import type { RepeatRule, Task } from '../types/models';
import { combineDateAndWallTime, parseLocalDate, toLocalDateString } from './dateUtils';

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function ordinal(n: number): string {
  if (n === -1) return 'last';
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/** Generate a clear, concise human-readable label for any RepeatRule */
export function formatRepeatLabel(rule: RepeatRule): string {
  const interval = Math.max(1, rule.interval || 1);

  switch (rule.kind) {
    case 'daily':
      return interval === 1 ? 'Every day' : `Every ${interval} days`;

    case 'weekly': {
      const days = rule.daysOfWeek ?? [];
      if (days.length === 5 && [1, 2, 3, 4, 5].every((d) => days.includes(d))) {
        return 'Every weekday';
      }
      const dayLabel =
        days.length > 0 ? days.map((d) => SHORT_WEEKDAYS[d]).join(', ') : '';
      if (interval === 1) {
        return dayLabel ? `Every ${dayLabel}` : 'Every week';
      }
      return dayLabel ? `Every ${interval} wks (${dayLabel})` : `Every ${interval} weeks`;
    }

    case 'monthly': {
      const dom = rule.dayOfMonth ?? 1;
      return interval === 1
        ? `Every ${ordinal(dom)} of month`
        : `Every ${interval} mos on ${ordinal(dom)}`;
    }

    case 'nthWeekday': {
      const nthStr = ordinal(rule.nth ?? 1);
      const dayStr = WEEKDAY_NAMES[rule.weekday ?? 1];
      return `Every ${nthStr} ${dayStr}`;
    }

    case 'afterCompletion':
      return `${interval} ${interval === 1 ? 'day' : 'days'} after completion`;
  }
}

/**
 * Compute the exact date of the Nth weekday (e.g., 2nd Tuesday or last Friday)
 * in a given (year, monthIndex 0..11).
 */
export function getNthWeekdayOfMonth(
  year: number,
  monthIndex: number,
  nth: number,
  weekday: number
): Date {
  const daysInMonth = getDaysInMonth(new Date(year, monthIndex, 1));

  if (nth === -1) {
    // Walk backwards from end of month to find the last matching weekday
    for (let day = daysInMonth; day >= 1; day--) {
      const candidate = new Date(year, monthIndex, day);
      if (candidate.getDay() === weekday) return candidate;
    }
  }

  let count = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const candidate = new Date(year, monthIndex, day);
    if (candidate.getDay() === weekday) {
      count += 1;
      if (count === nth) return candidate;
    }
  }

  // Fallback if 5th weekday doesn't exist in this month: return last occurrence
  return getNthWeekdayOfMonth(year, monthIndex, -1, weekday);
}

/** Clamp dayOfMonth safely (e.g. day 31 in February becomes Feb 28/29) */
function makeClampedMonthDate(year: number, monthIndex: number, dayOfMonth: number): Date {
  const maxDay = getDaysInMonth(new Date(year, monthIndex, 1));
  return new Date(year, monthIndex, Math.min(dayOfMonth, maxDay));
}

/**
 * Compute the first upcoming YYYY-MM-DD date matching a RepeatRule when
 * the user creates a recurring task without specifying an explicit date.
 */
export function computeInitialDateForRule(
  rule: RepeatRule,
  referenceDate: Date = new Date()
): string {
  const today = startOfDay(referenceDate);

  switch (rule.kind) {
    case 'daily':
    case 'afterCompletion':
      return toLocalDateString(today);

    case 'weekly': {
      const days = rule.daysOfWeek && rule.daysOfWeek.length > 0 ? rule.daysOfWeek : [today.getDay()];
      for (let offset = 0; offset < 7; offset++) {
        const candidate = addDays(today, offset);
        if (days.includes(candidate.getDay())) {
          return toLocalDateString(candidate);
        }
      }
      return toLocalDateString(today);
    }

    case 'monthly': {
      const dom = rule.dayOfMonth ?? today.getDate();
      const thisMonth = makeClampedMonthDate(today.getFullYear(), today.getMonth(), dom);
      if (!isBefore(thisMonth, today)) {
        return toLocalDateString(thisMonth);
      }
      const nextMonth = addMonths(startOfMonth(today), 1);
      return toLocalDateString(
        makeClampedMonthDate(nextMonth.getFullYear(), nextMonth.getMonth(), dom)
      );
    }

    case 'nthWeekday': {
      const nth = rule.nth ?? 1;
      const weekday = rule.weekday ?? 1;
      const thisMonth = getNthWeekdayOfMonth(today.getFullYear(), today.getMonth(), nth, weekday);
      if (!isBefore(thisMonth, today)) {
        return toLocalDateString(thisMonth);
      }
      const nextMonth = addMonths(startOfMonth(today), 1);
      return toLocalDateString(
        getNthWeekdayOfMonth(nextMonth.getFullYear(), nextMonth.getMonth(), nth, weekday)
      );
    }
  }
}

/**
 * Compute the next occurrence { dueDate, reminderTime } when a recurring task is completed.
 * - For `afterCompletion`: anchors to `completedAt` + interval days.
 * - For calendar rules: advances strictly beyond the task's base date (or today if overdue).
 */
export function computeNextOccurrence(
  task: Task,
  completedAt: Date = new Date()
): { dueDate: string; reminderTime: string | null } | null {
  const rule = task.repeatRule;
  if (!rule) return null;

  const interval = Math.max(1, rule.interval || 1);
  const completedDay = startOfDay(completedAt);
  const anchor = task.dueDate ? parseLocalDate(task.dueDate) : completedDay;
  // Ensure next calendar occurrence is never stuck in the past if completed late
  const base = isBefore(anchor, completedDay) ? completedDay : anchor;

  let nextDate: Date;

  switch (rule.kind) {
    case 'daily':
      nextDate = addDays(base, interval);
      break;

    case 'afterCompletion':
      nextDate = addDays(completedDay, interval);
      break;

    case 'weekly': {
      const days =
        rule.daysOfWeek && rule.daysOfWeek.length > 0
          ? [...rule.daysOfWeek].sort((a, b) => a - b)
          : [base.getDay()];

      // Check if there's another scheduled weekday later in the same week (only when interval === 1)
      const currentDow = base.getDay();
      const laterInSameWeek = interval === 1 ? days.find((d) => d > currentDow) : undefined;
      if (laterInSameWeek !== undefined) {
        nextDate = addDays(base, laterInSameWeek - currentDow);
      } else {
        // Jump `interval` weeks forward to the first scheduled weekday in that target week
        const startOfTargetWeek = addDays(addWeeks(base, interval), -currentDow);
        nextDate = addDays(startOfTargetWeek, days[0]);
      }
      break;
    }

    case 'monthly': {
      const dom = rule.dayOfMonth ?? base.getDate();
      const targetMonth = addMonths(startOfMonth(base), interval);
      nextDate = makeClampedMonthDate(targetMonth.getFullYear(), targetMonth.getMonth(), dom);
      break;
    }

    case 'nthWeekday': {
      const nth = rule.nth ?? 1;
      const weekday = rule.weekday ?? 1;
      const targetMonth = addMonths(startOfMonth(base), interval);
      nextDate = getNthWeekdayOfMonth(
        targetMonth.getFullYear(),
        targetMonth.getMonth(),
        nth,
        weekday
      );
      break;
    }
  }

  const nextDueDate = toLocalDateString(nextDate);
  const nextReminderTime = task.reminderWallTime
    ? combineDateAndWallTime(nextDueDate, task.reminderWallTime)
    : null;

  return {
    dueDate: nextDueDate,
    reminderTime: nextReminderTime,
  };
}
