import {
  format,
  isToday,
  isTomorrow,
  isYesterday,
  parseISO,
  startOfDay,
  addDays,
  isBefore,
  isAfter,
  differenceInCalendarDays,
} from 'date-fns';

/**
 * Date and time helpers using date-fns.
 * Due dates are stored as local YYYY-MM-DD strings so tasks do not drift
 * across calendar days when the user travels between timezones.
 */

export function toLocalDateString(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

export function todayDateString(now: Date = new Date()): string {
  return toLocalDateString(now);
}

export function tomorrowDateString(now: Date = new Date()): string {
  return toLocalDateString(addDays(now, 1));
}

/** Parse a local YYYY-MM-DD string into a Date at local midnight */
export function parseLocalDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

/** Combine a local YYYY-MM-DD date and HH:mm wall-clock time into an ISO UTC string */
export function combineDateAndWallTime(dateStr: string, wallTime: string): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hours, minutes] = wallTime.split(':').map(Number);
  const local = new Date(year, month - 1, day, hours || 0, minutes || 0, 0, 0);
  return local.toISOString();
}

/** Extract local HH:mm from an ISO timestamp */
export function isoToWallTime(iso: string): string {
  return format(parseISO(iso), 'HH:mm');
}

/** Extract local YYYY-MM-DD from an ISO timestamp */
export function isoToLocalDate(iso: string): string {
  return format(parseISO(iso), 'yyyy-MM-dd');
}

/** Friendly human label for a YYYY-MM-DD due date */
export function formatFriendlyDate(dateStr: string | null, now: Date = new Date()): string {
  if (!dateStr) return 'No date';
  const date = parseLocalDate(dateStr);
  const today = startOfDay(now);
  const diff = differenceInCalendarDays(date, today);

  if (diff === 0 || isToday(date)) return 'Today';
  if (diff === 1 || isTomorrow(date)) return 'Tomorrow';
  if (diff === -1 || isYesterday(date)) return 'Yesterday';
  if (diff > 1 && diff <= 6) return format(date, 'EEE, MMM d');
  if (date.getFullYear() === now.getFullYear()) return format(date, 'MMM d');
  return format(date, 'MMM d, yyyy');
}

/** Friendly time formatting from ISO string (e.g., "6:00 PM") */
export function formatReminderTime(iso: string | null): string {
  if (!iso) return '';
  try {
    return format(parseISO(iso), 'h:mm a');
  } catch {
    return '';
  }
}

/** Friendly date + time formatting from ISO string */
export function formatReminderDateTime(iso: string | null): string {
  if (!iso) return '';
  try {
    const dt = parseISO(iso);
    if (isToday(dt)) return `Today ${format(dt, 'h:mm a')}`;
    if (isTomorrow(dt)) return `Tomorrow ${format(dt, 'h:mm a')}`;
    return format(dt, 'MMM d, h:mm a');
  } catch {
    return '';
  }
}

/** Check whether a YYYY-MM-DD dueDate is strictly before today */
export function isDateOverdue(dateStr: string | null, now: Date = new Date()): boolean {
  if (!dateStr) return false;
  return isBefore(parseLocalDate(dateStr), startOfDay(now));
}

/** Check whether a YYYY-MM-DD dueDate is strictly after today */
export function isDateUpcoming(dateStr: string | null, now: Date = new Date()): boolean {
  if (!dateStr) return false;
  return isAfter(parseLocalDate(dateStr), startOfDay(now));
}

/** Format minutes into concise duration ("45m", "1h 30m", "2h") */
export function formatMinutes(minutes: number): string {
  if (!minutes || minutes <= 0) return '0m';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

/** Current browser IANA timezone identifier */
export function getCurrentTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
