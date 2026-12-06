import { useEffect, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Trash2, X } from 'lucide-react';
import type { CreateTaskInput, UpdateTaskPatch } from '../../context/PlannerContext';
import type { Task } from '../../types/planner';
import { addDays, formatDuration } from '../../utils/date';

const DURATION_OPTIONS = [15, 30, 45, 60, 90, 120];

interface TaskEditModalProps {
  kind: 'todo' | 'event';
  mode: 'create' | 'edit';
  task?: Task;
  initialDate: string;
  initialStartTime?: string;
  todayKey: string;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMovePriority?: (direction: 'up' | 'down') => void;
  onClose: () => void;
  onCreate: (input: CreateTaskInput) => Promise<Task | null>;
  onUpdate: (id: string, patch: UpdateTaskPatch) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function TaskEditModal({
  kind,
  mode,
  task,
  initialDate,
  initialStartTime = '09:00',
  todayKey,
  canMoveUp = false,
  canMoveDown = false,
  onMovePriority,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: TaskEditModalProps) {
  const [title, setTitle] = useState(task?.title ?? '');
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [date, setDate] = useState<string>(task?.date ?? initialDate);
  const [startTime, setStartTime] = useState<string>(
    kind === 'event' ? (task?.startTime ?? initialStartTime) : '',
  );
  const [durationMinutes, setDurationMinutes] = useState<number>(
    task?.durationMinutes ?? 60,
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
    if (kind === 'event' && !startTime) return;

    setIsSaving(true);
    try {
      if (mode === 'create') {
        await onCreate({
          title: trimmed,
          notes: notes.trim() || undefined,
          date,
          startTime: kind === 'event' ? startTime : undefined,
          durationMinutes: kind === 'event' ? durationMinutes : undefined,
        });
      } else if (task) {
        await onUpdate(task.id, {
          title: trimmed,
          notes: notes.trim() || undefined,
          date,
          startTime: kind === 'event' ? startTime : undefined,
          durationMinutes: kind === 'event' ? durationMinutes : undefined,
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

  const heading =
    kind === 'event'
      ? mode === 'create'
        ? 'New event'
        : 'Edit event'
      : 'Edit task';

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
        className="w-full max-w-md rounded-2xl border border-hairline bg-surface shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
          <h2 id="task-modal-title" className="font-serif text-xl text-ink">
            {heading}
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

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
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
              placeholder={kind === 'event' ? 'Meeting or appointment' : 'Task title'}
              className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent"
            />
          </div>

          {kind === 'event' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="event-start-time" className="block text-xs font-medium text-ink-secondary">
                  Start time
                </label>
                <input
                  id="event-start-time"
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:outline-none focus:border-accent"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-ink-secondary">Duration</span>
                <div className="flex flex-wrap gap-1.5">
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
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-ink-secondary">Date</span>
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
              <input
                type="date"
                aria-label="Pick a specific date"
                value={date}
                onChange={(e) => {
                  if (e.target.value) setDate(e.target.value);
                }}
                className="rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="task-notes-input" className="block text-xs font-medium text-ink-secondary">
              Notes
            </label>
            <textarea
              id="task-notes-input"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional details..."
              className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent resize-y"
            />
          </div>

          {kind === 'todo' && onMovePriority && (canMoveUp || canMoveDown) && (
            <div className="flex items-center justify-between pt-2 border-t border-hairline">
              <span className="text-xs text-ink-secondary">Priority order</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!canMoveUp}
                  onClick={() => onMovePriority('up')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-hairline bg-surface-subtle text-xs text-ink-secondary hover:text-ink disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <ArrowUp className="h-3 w-3" />
                  <span>Up</span>
                </button>
                <button
                  type="button"
                  disabled={!canMoveDown}
                  onClick={() => onMovePriority('down')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-hairline bg-surface-subtle text-xs text-ink-secondary hover:text-ink disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <ArrowDown className="h-3 w-3" />
                  <span>Down</span>
                </button>
              </div>
            </div>
          )}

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
                {mode === 'create' ? 'Add' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
