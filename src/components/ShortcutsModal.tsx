import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUTS = [
  { key: 'Q / N', desc: 'Focus Quick Add box' },
  { key: '/', desc: 'Focus Search bar' },
  { key: '1', desc: 'Go to Today view' },
  { key: '2', desc: 'Go to Upcoming view' },
  { key: '3', desc: 'Go to Overdue view' },
  { key: '4', desc: 'Go to Someday view' },
  { key: '5', desc: 'Go to "Still real?" Decay Review' },
  { key: '6', desc: 'Go to Weekly Report' },
  { key: 'D', desc: 'Toggle Dark / Light mode' },
  { key: '?', desc: 'Toggle this shortcuts help' },
  { key: 'Esc', desc: 'Close modal or clear search' },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ onClose }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-indigo-500" />
            <h2 id="shortcuts-title" className="text-sm font-semibold text-slate-900 dark:text-white">
              Desktop Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="divide-y divide-slate-100 px-5 py-2 dark:divide-slate-800">
          {SHORTCUTS.map((s) => (
            <li key={s.key} className="flex items-center justify-between py-2 text-xs">
              <span className="text-slate-700 dark:text-slate-300">{s.desc}</span>
              <kbd className="rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {s.key}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
