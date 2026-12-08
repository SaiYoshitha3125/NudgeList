import type { Task } from '../types/models';

export interface CapacityAnalysis {
  totalMinutes: number;
  capacityMinutes: number;
  overloadMinutes: number;
  utilizationPct: number;
  isOverloaded: boolean;
  /** Tasks recommended to defer to tomorrow to bring Today back within capacity */
  suggestedToMove: Task[];
}

const DEFER_PRIORITY_SCORE: Record<Task['priority'], number> = {
  P3: 300, // Defer lowest-priority tasks first
  P2: 200,
  P1: 50, // Protect P1 tasks unless absolutely necessary
};

/**
 * Sum estimated minutes for Today's open tasks and compare against daily capacity.
 * When overloaded, picks a sensible minimal subset of lower-priority tasks to defer.
 */
export function analyzeDailyCapacity(
  todayTasks: Task[],
  dailyCapacityHours: number
): CapacityAnalysis {
  const openToday = todayTasks.filter((t) => t.status === 'open');
  const totalMinutes = openToday.reduce(
    (sum, t) => sum + Math.max(0, t.estimatedMinutes || 0),
    0
  );
  const capacityMinutes = Math.max(30, Math.round(dailyCapacityHours * 60));
  const overloadMinutes = Math.max(0, totalMinutes - capacityMinutes);
  const utilizationPct = Math.round((totalMinutes / capacityMinutes) * 100);
  const isOverloaded = overloadMinutes > 0;

  const suggestedToMove: Task[] = [];

  if (isOverloaded) {
    // Score candidates: prefer deferring P3 > P2 > P1, non-recurring, and larger time blocks
    const ranked = [...openToday]
      .filter((t) => (t.estimatedMinutes || 0) > 0)
      .sort((a, b) => {
        const scoreA =
          DEFER_PRIORITY_SCORE[a.priority] +
          (a.repeatRule ? -25 : 0) +
          Math.min(100, a.estimatedMinutes);
        const scoreB =
          DEFER_PRIORITY_SCORE[b.priority] +
          (b.repeatRule ? -25 : 0) +
          Math.min(100, b.estimatedMinutes);
        return scoreB - scoreA;
      });

    let freed = 0;
    for (const candidate of ranked) {
      if (freed >= overloadMinutes) break;
      suggestedToMove.push(candidate);
      freed += candidate.estimatedMinutes;
    }
  }

  return {
    totalMinutes,
    capacityMinutes,
    overloadMinutes,
    utilizationPct,
    isOverloaded,
    suggestedToMove,
  };
}
