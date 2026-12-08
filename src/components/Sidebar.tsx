import React, { useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Folder,
  HelpCircle,
  Inbox,
  Plus,
  Settings,
  Sun,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { Project, ViewType } from '../types/models';

interface SidebarProps {
  activeView: ViewType;
  selectedProjectId: string | null;
  selectedTag: string | null;
  projects: Project[];
  counts: {
    today: number;
    upcoming: number;
    overdue: number;
    someday: number;
    decay: number;
    projectCounts: Record<string, number>;
    tagCounts: Record<string, number>;
  };
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectView: (view: ViewType, payload?: string) => void;
  onCreateProject: (name: string, color: string) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
  onOpenSettings: () => void;
}

const PROJECT_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444'];

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  selectedProjectId,
  selectedTag,
  projects,
  counts,
  mobileOpen,
  onCloseMobile,
  onSelectView,
  onCreateProject,
  onDeleteProject,
  onOpenSettings,
}) => {
  const [addingProject, setAddingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectColor, setNewProjectColor] = useState(PROJECT_COLORS[0]);

  const sortedTags = Object.entries(counts.tagCounts).sort((a, b) => b[1] - a[1]);

  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    await onCreateProject(newProjectName.trim(), newProjectColor);
    setNewProjectName('');
    setAddingProject(false);
  };

  const navItems: Array<{
    id: ViewType;
    label: string;
    icon: React.ReactNode;
    count?: number;
    badgeTone?: 'danger' | 'warn' | 'neutral';
    shortcut: string;
  }> = [
    {
      id: 'today',
      label: 'Today',
      icon: <Sun className="h-4 w-4 text-amber-500" />,
      count: counts.today,
      shortcut: '1',
    },
    {
      id: 'upcoming',
      label: 'Upcoming',
      icon: <CalendarClock className="h-4 w-4 text-indigo-500" />,
      count: counts.upcoming,
      shortcut: '2',
    },
    {
      id: 'overdue',
      label: 'Overdue',
      icon: <AlertCircle className="h-4 w-4 text-rose-500" />,
      count: counts.overdue,
      badgeTone: counts.overdue > 0 ? 'danger' : 'neutral',
      shortcut: '3',
    },
    {
      id: 'someday',
      label: 'Someday',
      icon: <Inbox className="h-4 w-4 text-sky-500" />,
      count: counts.someday,
      shortcut: '4',
    },
    {
      id: 'decay',
      label: 'Still real?',
      icon: <HelpCircle className="h-4 w-4 text-violet-500" />,
      count: counts.decay,
      badgeTone: counts.decay > 0 ? 'warn' : 'neutral',
      shortcut: '5',
    },
    {
      id: 'report',
      label: 'Weekly Report',
      icon: <BarChart3 className="h-4 w-4 text-emerald-500" />,
      shortcut: '6',
    },
  ];

  const selectAndClose = (view: ViewType, payload?: string) => {
    onSelectView(view, payload);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              NudgeList
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Offline-first PWA</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Main Views */}
      <nav aria-label="Primary views" className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        <ul className="space-y-1">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => selectAndClose(item.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-200'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    {item.count !== undefined && item.count > 0 && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          item.badgeTone === 'danger'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                            : item.badgeTone === 'warn'
                              ? 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                    <kbd className="hidden rounded border border-slate-200 px-1 text-[10px] text-slate-400 lg:inline dark:border-slate-700">
                      {item.shortcut}
                    </kbd>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {/* Projects */}
        <div>
          <div className="mb-1.5 flex items-center justify-between px-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Projects
            </span>
            <button
              type="button"
              onClick={() => setAddingProject((v) => !v)}
              aria-label="Add project"
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {addingProject && (
            <form onSubmit={handleAddProject} className="mb-2 space-y-2 rounded-xl bg-slate-50 p-2.5 dark:bg-slate-950">
              <input
                type="text"
                autoFocus
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="Project name..."
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <div className="flex items-center justify-between">
                <div className="flex gap-1">
                  {PROJECT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewProjectColor(c)}
                      aria-label={`Select color ${c}`}
                      className={`h-4 w-4 rounded-full ${
                        newProjectColor === c ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-950' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Add
                </button>
              </div>
            </form>
          )}

          <ul className="space-y-0.5">
            {projects.map((p) => {
              const active = activeView === 'project' && selectedProjectId === p.id;
              return (
                <li key={p.id} className="group flex items-center">
                  <button
                    type="button"
                    onClick={() => selectAndClose('project', p.id)}
                    className={`flex flex-1 items-center justify-between rounded-xl px-3 py-1.5 text-sm transition-colors ${
                      active
                        ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-200'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Folder className="h-3.5 w-3.5 shrink-0" style={{ color: p.color }} />
                      <span className="truncate">{p.name}</span>
                    </span>
                    {(counts.projectCounts[p.id] ?? 0) > 0 && (
                      <span className="text-xs text-slate-400">{counts.projectCounts[p.id]}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(p.id)}
                    aria-label={`Delete project ${p.name}`}
                    className="mr-1 rounded p-1 text-slate-400 opacity-0 hover:text-rose-500 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Tags */}
        {sortedTags.length > 0 && (
          <div>
            <div className="mb-1.5 px-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Tags
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 px-3">
              {sortedTags.map(([tag, count]) => {
                const active = activeView === 'tag' && selectedTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => selectAndClose('tag', tag)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-indigo-950/70'
                    }`}
                  >
                    <Tag className="h-2.5 w-2.5" />
                    {tag}
                    <span className="opacity-70">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* Footer Settings Button */}
      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Settings className="h-4 w-4" />
          <span>Settings & Backup</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Static Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 lg:block dark:border-slate-800">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] shadow-2xl">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
};
