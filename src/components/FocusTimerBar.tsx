import React, { useEffect, useState } from 'react';
import { Check, Pause, Play, X } from 'lucide-react';
import type { Task } from '../types/models';

interface FocusTimerBarProps {
  task: Task;
  onComplete: (task: Task) => Promise<void>;
  onStop: () => void;
}

/**
 * Active "Do Now" focus bar launched either from a task card or when
 * the 3-snooze limit prompts the user to tackle a task immediately.
 */
export const FocusTimerBar: React.FC<FocusTimerBarProps> = ({
  task,
  onComplete,
  onStop,
}) => {
  const initialSeconds = Math.max(5, task.estimatedMinutes || 15) * 60;
  const [remainingSeconds, setRemainingSeconds] = useState(initialSeconds);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setRemainingSeconds(Math.max(5, task.estimatedMinutes || 15) * 60);
    setPaused(false);
  }, [task.id, task.estimatedMinutes]);

  useEffect(() => {
    if (paused || remainingSeconds <= 0) return;
    const id = window.setInterval(() => {
      setRemainingSeconds((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [paused, remainingSeconds]);

  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-indigo-600 px-4 py-3 text-white shadow-md"
    >
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-200">
          Do Now · Focus Session
        </p>
        <p className="truncate text-sm font-semibold">{task.title}</p>
      </div>

      <div className="flex items-center gap-2">
        <span className="rounded-lg bg-indigo-800/70 px-3 py-1 font-mono text-base font-bold tabular-nums">
          {formatted}
        </span>

        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? 'Resume timer' : 'Pause timer'}
          className="rounded-lg bg-white/15 p-2 hover:bg-white/25"
        >
          {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={async () => {
            await onComplete(task);
            onStop();
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"
        >
          <Check className="h-4 w-4" /> Done
        </button>

        <button
          type="button"
          onClick={onStop}
          aria-label="Stop focus session"
          className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
