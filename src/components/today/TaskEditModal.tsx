import { useEffect, useState, type FormEvent } from 'react';
import { Trash2, X } from 'lucide-react';
import type { CreateTaskInput, UpdateTaskPatch } from '../../context/PlannerContext';
import { getCategoryPalette } from '../../theme/categories';
import type { Category, Task } from '../../types/planner';
import { addDays, formatDuration } from '../../utils/date';

const TIME_PRESETS = ['09:00', '11:00', '13:00', '15:00', '17:00'];
const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120];

interface TaskEditModalProps {
  mode: 'create' | 'edit';
  task?: Task;
  initialDate: string | null;
  initialStartTime?: string;
  initialDurationMinutes?: number;
  todayKey: string;
  categories: Category[];
  onClose: () => void;
  onCreate: (input: CreateTaskInput) => Promise<Task | null>;
  onUpdate: (id: string, patch: UpdateTaskPatch) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function TaskEditModal({
  mode,
  task,
  initialDate,
  initialStartTime = '',
  initialDurationMinutes = 60,
  todayKey,
  categories,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: TaskEditModalProps) {
  const [title, setTitle] = useState(task?.title ?? '');
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [date, setDate] = useState<string | null>(
    task !== undefined ? task.date : initialDate,
  );
  const [categoryId, setCategoryId] = useState<string>(task?.categoryId ?? '');
  const [startTime, setStartTime] = useState<string>(task?.startTime ?? initialStartTime);
  const [durationMinutes, setDurationMinutes] = useState<number>(
    task?.durationMinutes ?? initialDurationMinutes,
  );
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const tomorrowKey = addDays(todayKey, 1);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || isSaving) return;

    setIsSaving(true);
    try {
      if (mode === 'create') {
        await onCreate({
          title: trimmed,
          notes: notes.trim() || undefined,
          date,
          categoryId: categoryId || undefined,
          startTime: startTime || undefined,
          durationMinutes: startTime ? durationMinutes : undefined,
        });
      } else if (task) {
        await onUpdate(task.id, {
          title: trimmed,
          notes: notes.trim() || undefined,
          date,
          categoryId: categoryId || undefined,
          startTime: startTime || undefined,
          durationMinutes: startTime ? durationMinutes : undefined,
        });
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!task || isSaving) return;
    setIsSaving(true);
    try {
      await onDelete(task.id);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleStartTimeChange = (nextTime: string) => {
    setStartTime(nextTime);
    if (nextTime && !durationMinutes) {
      setDurationMinutes(60);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-hairline bg-surface shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
          <h2 id="task-modal-title" className="font-serif text-xl text-ink">
            {mode === 'create' ? 'New time block' : 'Edit task'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="space-y-1.5">
            <label htmlFor="task-title-input" className="block text-xs font-medium text-ink-secondary">
              Title
            </label>
            <input
              id="task-title-input"
              type="text"
              autoFocus
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What needs your focus?"
              className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="task-notes-input" className="block text-xs font-medium text-ink-secondary">
              Notes (optional)
            </label>
            <textarea
              id="task-notes-input"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Context, links, or small details..."
              className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent resize-y"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-ink-secondary">Schedule date</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setDate(todayKey)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  date === todayKey
                    ? 'bg-accent-soft text-accent border-accent/30'
                    : 'bg-surface-subtle text-ink-secondary border-hairline hover:text-ink'
                }`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setDate(tomorrowKey)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  date === tomorrowKey
                    ? 'bg-accent-soft text-accent border-accent/30'
                    : 'bg-surface-subtle text-ink-secondary border-hairline hover:text-ink'
                }`}
              >
                Tomorrow
              </button>
              <button
                type="button"
                onClick={() => {
                  setDate(null);
                  setStartTime('');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  date === null
                    ? 'bg-accent-soft text-accent border-accent/30'
                    : 'bg-surface-subtle text-ink-secondary border-hairline hover:text-ink'
                }`}
              >
                Inbox / Someday
              </button>
              <input
                type="date"
                aria-label="Pick a specific date"
                value={date ?? ''}
                onChange={(e) => setDate(e.target.value || null)}
                className="rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-ink-secondary">Category</span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setCategoryId('')}
                className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                  categoryId === ''
                    ? 'bg-ink text-canvas border-ink'
                    : 'bg-surface-subtle text-ink-secondary border-hairline hover:text-ink'
                }`}
              >
                None
              </button>
              {categories.map((category) => {
                const palette = getCategoryPalette(category.color);
                const isSelected = categoryId === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => setCategoryId(category.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-all cursor-pointer ${
                      palette.bg
                    } ${palette.text} ${palette.border} ${
                      isSelected ? 'ring-2 ring-accent/50' : 'opacity-80 hover:opacity-100'
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${palette.dot}`} />
                    <span>{category.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-hairline">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-ink-secondary">
                Timeblock {date === null ? '(pick a date to timeblock)' : '(optional)'}
              </span>
              {startTime && (
                <button
                  type="button"
                  onClick={() => setStartTime('')}
                  className="text-xs text-ink-muted hover:text-accent transition-colors cursor-pointer"
                >
                  Clear time
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="time"
                aria-label="Start time"
                disabled={date === null}
                value={startTime}
                onChange={(e) => handleStartTimeChange(e.target.value)}
                className="rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink disabled:opacity-50 focus:outline-none focus:border-accent"
              />
              {TIME_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={date === null}
                  onClick={() => handleStartTimeChange(preset)}
                  className={`px-2.5 py-1 rounded-lg text-xs border transition-colors disabled:opacity-40 cursor-pointer ${
                    startTime === preset
                      ? 'bg-accent-soft text-accent border-accent/30 font-medium'
                      : 'bg-surface-subtle text-ink-secondary border-hairline hover:text-ink'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            {startTime && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-ink-muted mr-1">Duration:</span>
                {DURATION_OPTIONS.map((minutes) => (
                  <button
                    key={minutes}
                    type="button"
                    onClick={() => setDurationMinutes(minutes)}
                    className={`px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer ${
                      durationMinutes === minutes
                        ? 'bg-accent-soft text-accent border-accent/30 font-medium'
                        : 'bg-surface-subtle text-ink-secondary border-hairline hover:text-ink'
                    }`}
                  >
                    {formatDuration(minutes)}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-hairline">
            <div>
              {mode === 'edit' && task && (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-hairline bg-surface-subtle text-xs font-medium text-ink-secondary hover:text-ink transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!title.trim() || isSaving}
                className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-50 transition-colors cursor-pointer"
              >
                {mode === 'create' ? 'Add block' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
