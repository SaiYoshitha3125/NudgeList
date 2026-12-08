import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { subDays } from 'date-fns';
import { NudgeListDB, initializeDatabase } from '../db/database';
import {
  createProject,
  createTask,
  deleteTask,
  toggleSubtask,
  toggleTaskComplete,
  updateTask,
} from '../db/taskService';
import { exportAllData, importAllData } from '../db/exportImport';
import { parseQuickAdd } from '../lib/nlParser';
import { computeNextOccurrence, getNthWeekdayOfMonth } from '../lib/recurrence';
import {
  processDueReminders,
  reconcileMissedReminders,
} from '../lib/notifications';
import {
  getSmartSnoozeOptions,
  isSnoozeBlocked,
  rescheduleWithReason,
  snoozeTask,
} from '../lib/snooze';
import { getDecayedTasks } from '../lib/decay';
import { analyzeDailyCapacity } from '../lib/capacity';
import { computeWeeklyReport } from '../lib/analytics';
import { filterTasksForView } from '../lib/viewFilters';
import { toLocalDateString } from '../lib/dateUtils';

let testDb: NudgeListDB;

beforeEach(async () => {
  testDb = new NudgeListDB(`NudgeListTest_${Math.random().toString(36).slice(2)}`);
  await initializeDatabase(testDb);
});

describe('Stage 1 & 2: Data model, IndexedDB indexes, CRUD, and JSON backup', () => {
  it('stores tasks with dueDate, status, projectId, and multi-entry *tags indexes', async () => {
    const project = await createProject('Health', '#10b981', testDb);
    const created = await createTask(
      {
        title: 'Book annual physical',
        dueDate: '2026-12-10',
        priority: 'P1',
        tags: ['health', 'errands'],
        projectId: project.id,
        estimatedMinutes: 25,
        energyLevel: 'low',
        subtasks: [
          { id: 'st-1', title: 'Find clinic phone', completed: false, createdAt: new Date().toISOString() },
        ],
      },
      testDb
    );

    const byDue = await testDb.tasks.where('dueDate').equals('2026-12-10').toArray();
    const byStatus = await testDb.tasks.where('status').equals('open').toArray();
    const byProject = await testDb.tasks.where('projectId').equals(project.id).toArray();
    const byTag = await testDb.tasks.where('tags').equals('errands').toArray();

    expect(byDue).toHaveLength(1);
    expect(byStatus).toHaveLength(1);
    expect(byProject).toHaveLength(1);
    expect(byTag).toHaveLength(1);
    expect(byTag[0].id).toBe(created.id);

    const toggled = await toggleSubtask(created.id, 'st-1', testDb);
    expect(toggled?.subtasks[0].completed).toBe(true);

    // Export and import round-trip
    const snapshot = await exportAllData(testDb);
    expect(snapshot.app).toBe('NudgeList');
    expect(snapshot.data.tasks).toHaveLength(1);

    await deleteTask(created.id, testDb);
    expect(await testDb.tasks.count()).toBe(0);

    await importAllData(JSON.stringify(snapshot), 'replace', testDb);
    expect(await testDb.tasks.count()).toBe(1);
  });
});

describe('Stage 3: Views & search filtering', () => {
  it('filters Today, Upcoming, Overdue, Someday, and global search accurately', async () => {
    const ref = new Date(2026, 11, 8, 10, 0, 0); // Dec 8, 2026
    await createTask({ title: 'Today task', dueDate: '2026-12-08', tags: ['focus'] }, testDb);
    await createTask({ title: 'Future task', dueDate: '2026-12-12' }, testDb);
    await createTask({ title: 'Late task', dueDate: '2026-12-06' }, testDb);
    await createTask({ title: 'Someday idea', dueDate: null, someday: true }, testDb);

    const all = await testDb.tasks.toArray();
    const baseOpts = {
      selectedProjectId: null,
      selectedTag: null,
      searchQuery: '',
      showCompleted: false,
      decayDays: 14,
      now: ref,
    };

    expect(filterTasksForView(all, { ...baseOpts, view: 'today' }).map((t) => t.title)).toEqual([
      'Today task',
    ]);
    expect(filterTasksForView(all, { ...baseOpts, view: 'upcoming' }).map((t) => t.title)).toEqual([
      'Future task',
    ]);
    expect(filterTasksForView(all, { ...baseOpts, view: 'overdue' }).map((t) => t.title)).toEqual([
      'Late task',
    ]);
    expect(filterTasksForView(all, { ...baseOpts, view: 'someday' }).map((t) => t.title)).toEqual([
      'Someday idea',
    ]);
    expect(
      filterTasksForView(all, { ...baseOpts, view: 'today', searchQuery: 'focus' }).map(
        (t) => t.title
      )
    ).toEqual(['Today task']);
  });
});

describe('Stage 4: Natural-language quick-add parser', () => {
  const ref = new Date(2026, 11, 8, 10, 0, 0); // Tue Dec 8, 2026 10:00

  it('parses "call mom tomorrow 6pm"', () => {
    const parsed = parseQuickAdd('call mom tomorrow 6pm', ref);
    expect(parsed.title).toBe('Call mom');
    expect(parsed.dueDate).toBe('2026-12-09');
    expect(parsed.reminderWallTime).toBe('18:00');
    expect(parsed.reminderTime).not.toBeNull();
  });

  it('parses "pay rent every 1st at 9am"', () => {
    const parsed = parseQuickAdd('pay rent every 1st at 9am', ref);
    expect(parsed.title).toBe('Pay rent');
    expect(parsed.dueDate).toBe('2027-01-01');
    expect(parsed.reminderWallTime).toBe('09:00');
    expect(parsed.repeatRule?.kind).toBe('monthly');
    expect(parsed.repeatRule?.dayOfMonth).toBe(1);
  });

  it('parses custom nth weekday, afterCompletion, and inline metadata tokens', () => {
    const nth = parseQuickAdd('hoa meeting every 2nd Tuesday at 7pm !P1 #home ~45m high energy', ref);
    expect(nth.title).toBe('Hoa meeting');
    expect(nth.repeatRule?.kind).toBe('nthWeekday');
    expect(nth.repeatRule?.nth).toBe(2);
    expect(nth.repeatRule?.weekday).toBe(2);
    expect(nth.priority).toBe('P1');
    expect(nth.tags).toEqual(['home']);
    expect(nth.estimatedMinutes).toBe(45);
    expect(nth.energyLevel).toBe('high');

    const afterComp = parseQuickAdd('water plants 5 days after completion @home', ref);
    expect(afterComp.title).toBe('Water plants');
    expect(afterComp.repeatRule?.kind).toBe('afterCompletion');
    expect(afterComp.repeatRule?.interval).toBe(5);
    expect(afterComp.projectName).toBe('home');
  });
});

describe('Stage 5: Recurrence engine', () => {
  it('computes 2nd Tuesday of month and spawns next occurrence on completion', async () => {
    // Jan 2027: Jan 1 is Friday -> 1st Tue is Jan 5, 2nd Tue is Jan 12
    const secondTue = getNthWeekdayOfMonth(2027, 0, 2, 2);
    expect(toLocalDateString(secondTue)).toBe('2027-01-12');

    const task = await createTask(
      {
        title: 'Change water filter',
        dueDate: '2026-12-08',
        repeatRule: {
          kind: 'afterCompletion',
          interval: 10,
          label: '10 days after completion',
        },
      },
      testDb
    );

    const next = computeNextOccurrence(task, new Date(2026, 11, 10, 12, 0));
    expect(next?.dueDate).toBe('2026-12-20');

    const res = await toggleTaskComplete(task.id, testDb);
    expect(res?.task.status).toBe('completed');
    expect(res?.nextOccurrence).not.toBeNull();
    expect(res?.nextOccurrence?.status).toBe('open');
  });

  it('clamps monthly day 31 safely in February', async () => {
    const task = await createTask(
      {
        title: 'Month-end close',
        dueDate: '2027-01-31',
        repeatRule: {
          kind: 'monthly',
          interval: 1,
          dayOfMonth: 31,
          label: 'Every 31st of month',
        },
      },
      testDb
    );
    const next = computeNextOccurrence(task, new Date(2027, 0, 31));
    expect(next?.dueDate).toBe('2027-02-28');
  });
});

describe('Stage 6: Escalating reminders, deduplication, and missed-reminder recovery', () => {
  it('creates 3 escalating reminder records (T+0, +10m, +30m) and reconciles missed ones', async () => {
    const now = new Date('2026-12-08T15:00:00.000Z');
    const dueNowIso = '2026-12-08T14:59:30.000Z';

    const task = await createTask(
      {
        title: 'Join standup',
        dueDate: '2026-12-08',
        reminderTime: dueNowIso,
      },
      testDb
    );

    const reminders = await testDb.reminders.where('taskId').equals(task.id).toArray();
    expect(reminders).toHaveLength(3);
    expect(reminders.map((r) => r.escalationLevel).sort()).toEqual([0, 1, 2]);

    // First due check fires Level 0 once; second immediate check produces 0 duplicates
    const firstAlerts = await processDueReminders(now, testDb);
    const duplicateCheck = await processDueReminders(now, testDb);
    expect(firstAlerts).toHaveLength(1);
    expect(duplicateCheck).toHaveLength(0);

    // Simulate app reopened 1 hour later -> remaining +10m and +30m reminders are reconciled as missed
    const missed = await reconcileMissedReminders(
      new Date('2026-12-08T16:30:00.000Z'),
      testDb
    );
    expect(missed).toHaveLength(1);
    expect(missed[0].task.id).toBe(task.id);
  });
});

describe('Stage 7: Smart snooze presets and 3-snooze limit enforcement', () => {
  it('computes smart snooze presets and blocks snoozing after 3 snoozes', async () => {
    const morning = new Date(2026, 11, 8, 10, 0, 0);
    const opts = getSmartSnoozeOptions(morning);
    expect(opts.map((o) => o.preset)).toEqual([
      '15min',
      'afterLunch',
      'tonight',
      'tomorrow9am',
    ]);
    expect(opts[1].targetDate.getHours()).toBe(13);
    expect(opts[2].targetDate.getHours()).toBe(19);
    expect(opts[3].targetDate.getHours()).toBe(9);

    const task = await createTask({ title: 'File expense report', dueDate: '2026-12-08' }, testDb);

    await snoozeTask(task.id, new Date(2026, 11, 8, 11, 0), '15min', 3, testDb);
    await snoozeTask(task.id, new Date(2026, 11, 8, 13, 0), 'afterLunch', 3, testDb);
    const third = await snoozeTask(task.id, new Date(2026, 11, 8, 19, 0), 'tonight', 3, testDb);

    expect(third.task.snoozeCount).toBe(3);
    expect(isSnoozeBlocked(third.task, 3)).toBe(true);

    // 4th snooze MUST throw
    await expect(
      snoozeTask(task.id, new Date(2026, 11, 9, 9, 0), 'tomorrow9am', 3, testDb)
    ).rejects.toThrow(/Snooze limit/i);

    // Reschedule with written reason succeeds and records reason
    const rescheduled = await rescheduleWithReason(
      task.id,
      new Date(2026, 11, 10, 9, 0),
      'Waiting for hotel receipt PDF',
      testDb
    );
    expect(rescheduled.task.lastRescheduleReason).toBe('Waiting for hotel receipt PDF');
    expect(rescheduled.event.reason).toBe('Waiting for hotel receipt PDF');
  });
});

describe('Stage 8: Task decay (14 days) and daily capacity overload suggestions', () => {
  it('flags open tasks untouched for >= 14 days', async () => {
    const now = new Date('2026-12-08T12:00:00.000Z');
    const fresh = await createTask({ title: 'Fresh task' }, testDb);
    const stale = await createTask({ title: 'Old forgotten idea' }, testDb);
    await updateTask(
      stale.id,
      { lastTouchedAt: subDays(now, 15).toISOString() },
      testDb
    );

    const all = await testDb.tasks.toArray();
    const decayed = getDecayedTasks(all, 14, now);
    expect(decayed.map((t) => t.id)).toEqual([stale.id]);
    expect(decayed.map((t) => t.id)).not.toContain(fresh.id);
  });

  it('detects daily overload and suggests deferring lower-priority tasks first', async () => {
    const t1 = await createTask(
      { title: 'Critical launch fix', dueDate: '2026-12-08', priority: 'P1', estimatedMinutes: 120 },
      testDb
    );
    const t2 = await createTask(
      { title: 'Organize bookmarks', dueDate: '2026-12-08', priority: 'P3', estimatedMinutes: 90 },
      testDb
    );
    const t3 = await createTask(
      { title: 'Draft newsletter', dueDate: '2026-12-08', priority: 'P2', estimatedMinutes: 60 },
      testDb
    );

    // Total = 270m (4.5h) vs 3h (180m) capacity -> overloaded by 90m
    const analysis = analyzeDailyCapacity([t1, t2, t3], 3);
    expect(analysis.isOverloaded).toBe(true);
    expect(analysis.overloadMinutes).toBe(90);
    expect(analysis.suggestedToMove[0].id).toBe(t2.id); // P3 suggested first
  });
});

describe('Stage 9: Weekly report analytics & completion heatmap', () => {
  it('computes completion rate, streak, busiest weekday, most postponed, and 84-day heatmap', async () => {
    const now = new Date(2026, 11, 8, 18, 0, 0);
    const doneToday = await createTask({ title: 'Done today', dueDate: '2026-12-08' }, testDb);
    const doneYesterday = await createTask({ title: 'Done yesterday', dueDate: '2026-12-07' }, testDb);
    const openToday = await createTask({ title: 'Still open', dueDate: '2026-12-08' }, testDb);

    await testDb.tasks.update(doneToday.id, {
      status: 'completed',
      completedAt: now.toISOString(),
    });
    await testDb.tasks.update(doneYesterday.id, {
      status: 'completed',
      completedAt: subDays(now, 1).toISOString(),
    });
    // Snooze to later tonight (still due today 2026-12-08)
    await snoozeTask(openToday.id, new Date(2026, 11, 8, 21, 0, 0), 'tonight', 3, testDb);

    const allTasks = await testDb.tasks.toArray();
    const allSnoozes = await testDb.snoozeEvents.toArray();
    const report = computeWeeklyReport(allTasks, allSnoozes, now);

    expect(report.completedLast7Days).toBe(2);
    expect(report.completionRatePct).toBe(67); // 2 of 3
    expect(report.currentStreak).toBe(2);
    expect(report.busiestWeekday).not.toBeNull();
    expect(report.mostPostponed[0].taskId).toBe(openToday.id);
    expect(report.heatmap).toHaveLength(84);
  });
});
