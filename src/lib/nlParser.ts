import * as chrono from 'chrono-node';
import type {
  EnergyLevel,
  ParsedQuickAdd,
  Priority,
  RepeatRule,
} from '../types/models';
import { combineDateAndWallTime, toLocalDateString } from './dateUtils';
import { computeInitialDateForRule, formatRepeatLabel } from './recurrence';

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

const ORDINAL_MAP: Record<string, number> = {
  '1st': 1,
  first: 1,
  '2nd': 2,
  second: 2,
  '3rd': 3,
  third: 3,
  '4th': 4,
  fourth: 4,
  '5th': 5,
  fifth: 5,
  last: -1,
};

/**
 * Extract recurrence rules from natural-language text before passing the remainder
 * to chrono-node for date/time parsing.
 */
function extractRepeatRule(input: string): { rule: RepeatRule | null; remaining: string } {
  let remaining = input;

  // 1. "N days after completion" / "every N days after completion"
  const afterCompRegex = /\b(?:every\s+)?(\d+)\s+days?\s+after\s+completion\b/i;
  const afterCompMatch = remaining.match(afterCompRegex);
  if (afterCompMatch) {
    const interval = Math.max(1, parseInt(afterCompMatch[1], 10));
    const rule: RepeatRule = {
      kind: 'afterCompletion',
      interval,
      label: '',
    };
    rule.label = formatRepeatLabel(rule);
    return { rule, remaining: remaining.replace(afterCompRegex, ' ') };
  }

  // 2. "every 2nd Tuesday" / "every 1st Monday" / "every last Friday"
  const nthWeekdayRegex =
    /\bevery\s+(1st|first|2nd|second|3rd|third|4th|fourth|5th|fifth|last)\s+(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)(?:\s+of\s+(?:the|each)\s+month)?\b/i;
  const nthMatch = remaining.match(nthWeekdayRegex);
  if (nthMatch) {
    const nth = ORDINAL_MAP[nthMatch[1].toLowerCase()] ?? 1;
    const weekday = WEEKDAY_MAP[nthMatch[2].toLowerCase()] ?? 1;
    const rule: RepeatRule = {
      kind: 'nthWeekday',
      interval: 1,
      nth,
      weekday,
      label: '',
    };
    rule.label = formatRepeatLabel(rule);
    return { rule, remaining: remaining.replace(nthWeekdayRegex, ' ') };
  }

  // 3. "every 1st" / "every 15th of the month" / "monthly on the 5th"
  const monthlyDayRegex =
    /\b(?:every|monthly\s+on(?:\s+the)?)\s+(\d{1,2})(?:st|nd|rd|th)(?:\s+of\s+(?:the|each)\s+month)?\b/i;
  const monthlyDayMatch = remaining.match(monthlyDayRegex);
  if (monthlyDayMatch) {
    const dayOfMonth = Math.min(31, Math.max(1, parseInt(monthlyDayMatch[1], 10)));
    const rule: RepeatRule = {
      kind: 'monthly',
      interval: 1,
      dayOfMonth,
      label: '',
    };
    rule.label = formatRepeatLabel(rule);
    return { rule, remaining: remaining.replace(monthlyDayRegex, ' ') };
  }

  // 4. "every Monday" / "every Mon, Wed" / "every weekday"
  const everyWeekdayListRegex =
    /\bevery\s+((?:(?:sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)(?:\s*(?:,|and)\s*)?)+)\b/i;
  const weekdayMatch = remaining.match(everyWeekdayListRegex);
  if (weekdayMatch) {
    const tokens = weekdayMatch[1]
      .toLowerCase()
      .split(/[\s,]+/)
      .filter((t) => t && t !== 'and');
    const days = Array.from(
      new Set(tokens.map((t) => WEEKDAY_MAP[t]).filter((d): d is number => d !== undefined))
    ).sort((a, b) => a - b);

    if (days.length > 0) {
      const rule: RepeatRule = {
        kind: 'weekly',
        interval: 1,
        daysOfWeek: days,
        label: '',
      };
      rule.label = formatRepeatLabel(rule);
      return { rule, remaining: remaining.replace(everyWeekdayListRegex, ' ') };
    }
  }

  // 5. "every weekday" / "weekdays"
  const weekdaysRegex = /\bevery\s+weekday\b/i;
  if (weekdaysRegex.test(remaining)) {
    const rule: RepeatRule = {
      kind: 'weekly',
      interval: 1,
      daysOfWeek: [1, 2, 3, 4, 5],
      label: '',
    };
    rule.label = formatRepeatLabel(rule);
    return { rule, remaining: remaining.replace(weekdaysRegex, ' ') };
  }

  // 6. "every N days" / "every day" / "daily"
  const dailyRegex = /\b(?:every\s+(?:(\d+)\s+)?days?|daily)\b/i;
  const dailyMatch = remaining.match(dailyRegex);
  if (dailyMatch) {
    const interval = dailyMatch[1] ? Math.max(1, parseInt(dailyMatch[1], 10)) : 1;
    const rule: RepeatRule = { kind: 'daily', interval, label: '' };
    rule.label = formatRepeatLabel(rule);
    return { rule, remaining: remaining.replace(dailyRegex, ' ') };
  }

  // 7. "every N weeks" / "every week" / "weekly"
  const weeklyRegex = /\b(?:every\s+(?:(\d+)\s+)?weeks?|weekly)\b/i;
  const weeklyMatch = remaining.match(weeklyRegex);
  if (weeklyMatch) {
    const interval = weeklyMatch[1] ? Math.max(1, parseInt(weeklyMatch[1], 10)) : 1;
    const rule: RepeatRule = {
      kind: 'weekly',
      interval,
      daysOfWeek: [new Date().getDay()],
      label: '',
    };
    rule.label = formatRepeatLabel(rule);
    return { rule, remaining: remaining.replace(weeklyRegex, ' ') };
  }

  // 8. "every N months" / "every month" / "monthly"
  const monthlyRegex = /\b(?:every\s+(?:(\d+)\s+)?months?|monthly)\b/i;
  const monthlyMatch = remaining.match(monthlyRegex);
  if (monthlyMatch) {
    const interval = monthlyMatch[1] ? Math.max(1, parseInt(monthlyMatch[1], 10)) : 1;
    const rule: RepeatRule = {
      kind: 'monthly',
      interval,
      dayOfMonth: new Date().getDate(),
      label: '',
    };
    rule.label = formatRepeatLabel(rule);
    return { rule, remaining: remaining.replace(monthlyRegex, ' ') };
  }

  return { rule: null, remaining };
}

/**
 * Parse a natural-language task string into structured fields:
 * - title, dueDate, reminderTime, repeatRule
 * - optional inline tokens: !P1/P2/P3, #tag, @project, ~30m / 1h, high/low energy
 */
export function parseQuickAdd(
  rawInput: string,
  referenceDate: Date = new Date()
): ParsedQuickAdd {
  let working = rawInput.trim();

  // Extract #tags
  const tags: string[] = [];
  working = working.replace(/(^|\s)#([a-z0-9_-]+)/gi, (_match, prefix, tag) => {
    tags.push(tag.toLowerCase());
    return prefix;
  });

  // Extract @project
  let projectName: string | null = null;
  working = working.replace(/(^|\s)@([a-z0-9_-]+)/i, (_match, prefix, proj) => {
    projectName = proj;
    return prefix;
  });

  // Extract priority (!p1, p1, !p2, !p3)
  let priority: Priority = 'P2';
  working = working.replace(/(^|\s)!?(p[123])\b/i, (_match, prefix, p) => {
    priority = p.toUpperCase() as Priority;
    return prefix;
  });

  // Extract estimated duration (~30m, ~1h, 45min, 2hrs)
  let estimatedMinutes = 30;
  working = working.replace(
    /(^|\s)(?:~(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins)|(\d+)\s*(min|mins|minutes))\b/i,
    (_match, prefix, tildeVal, tildeUnit, plainMin) => {
      if (tildeVal) {
        const num = parseFloat(tildeVal);
        estimatedMinutes = /^h/i.test(tildeUnit) ? Math.round(num * 60) : Math.round(num);
      } else if (plainMin) {
        estimatedMinutes = parseInt(plainMin, 10);
      }
      return prefix;
    }
  );

  // Extract energy level ("high energy" / "low energy")
  let energyLevel: EnergyLevel = 'low';
  working = working.replace(/\b(high|low)\s+energy\b/i, (_match, level) => {
    energyLevel = level.toLowerCase() as EnergyLevel;
    return ' ';
  });

  // Extract recurrence rule before chrono parses date/time
  const { rule: repeatRule, remaining: afterRepeat } = extractRepeatRule(working);
  working = afterRepeat;

  // Parse remaining date & time expressions with chrono-node (forwardDate ensures "6pm" or "Friday" means upcoming)
  const chronoResults = chrono.parse(working, referenceDate, { forwardDate: true });

  let dueDate: string | null = null;
  let reminderWallTime: string | null = null;
  let reminderTime: string | null = null;

  if (chronoResults.length > 0) {
    const first = chronoResults[0];
    const parsedDate = first.start.date();
    const hasExplicitDate =
      first.start.isCertain('day') ||
      first.start.isCertain('month') ||
      first.start.isCertain('weekday');
    const hasExplicitTime = first.start.isCertain('hour');

    if (hasExplicitDate) {
      dueDate = toLocalDateString(parsedDate);
    }

    if (hasExplicitTime) {
      const hh = String(parsedDate.getHours()).padStart(2, '0');
      const mm = String(parsedDate.getMinutes()).padStart(2, '0');
      reminderWallTime = `${hh}:${mm}`;
      // If user said "pay rent every 1st at 9am", dueDate comes from repeatRule below
      if (!dueDate && !repeatRule) {
        dueDate = toLocalDateString(parsedDate);
      }
    }

    // Remove the matched date/time phrase (and optional dangling "at"/"on"/"by") from title
    const before = working.slice(0, first.index);
    const after = working.slice(first.index + first.text.length);
    working = `${before.replace(/\b(at|on|by|for)\s*$/i, '')} ${after}`;
  }

  // If a recurrence rule was found without an explicit due date, compute its first upcoming date
  if (repeatRule && !dueDate) {
    dueDate = computeInitialDateForRule(repeatRule, referenceDate);
  }

  if (dueDate && reminderWallTime) {
    reminderTime = combineDateAndWallTime(dueDate, reminderWallTime);
  }

  // Clean up whitespace and capitalize first letter nicely
  const cleaned = working
    .replace(/\s+/g, ' ')
    .replace(/^[\s,-]+|[\s,-]+$/g, '')
    .trim();

  const title = cleaned
    ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
    : rawInput.trim();

  return {
    rawInput,
    title,
    dueDate,
    reminderTime,
    reminderWallTime,
    repeatRule,
    priority,
    tags: Array.from(new Set(tags)),
    projectName,
    estimatedMinutes,
    energyLevel,
  };
}
