import { useEffect, useState, type FormEvent } from 'react';
import { Clock, X } from 'lucide-react';
import type { Task } from '../../types/planner';
import { formatDuration, minutesToTime } from '../../utils/date';

const QUICK_TIMES = ['08:00', '09:00', '10:00', '11:00', '13:00', '14:00', '16:00', '18:00'];
const QUICK_DURATIONS = [15, 30, 45, 60, 90, 120];

function getDefaultStartTime(task: Task): string {
  if (task.startTime) return task.startTime;
  const now = new Date();
  const nextHalfHour = Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / 30) * 30;
  if (nextHalfHour >= 22 * 60 || nextHalfHour < 7 * 60) {
    return '09:00';
  }
  return minutesToTime(nextHalfHour);
}

interface QuickTimePickerModalProps {
  task: Task;
  targetDate: string;
  onClose: () => void;
  onSchedule: (taskId: string, date: string, startTime: string, durationMinutes: number) => Promise<void>;
  onClearTime: (taskId: string) => Promise<void>;
}

export function QuickTimePickerModal({
  task,
  targetDate,
  onClose,
  onSchedule,
  onClearTime,
}: QuickTimePickerModalProps) {
  const [startTime, setStartTime] = useState<string>(() => getDefaultStartTime(task));
  const [durationMinutes, setDurationMinutes] = useState<number>(task.durationMinutes ?? 60);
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

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!startTime || isSaving) return;
    setIsSaving(true);
    try {
      await onSchedule(task.id, task.date ?? targetDate, startTime, durationMinutes);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleClear = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await onClearTime(task.id);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/35 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-time-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-hairline bg-surface shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="h-4 w-4 text-accent shrink-0" strokeWidth={1.85} />
            <h2 id="quick-time-title" className="text-sm font-medium text-ink truncate">
              Timeblock · {task.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close time picker"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div className="space-y-2">
            <label htmlFor="quick-start-time" className="block text-xs font-medium text-ink-secondary">
              Start time
            </label>
            <input
              id="quick-start-time"
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full rounded-xl border border-hairline bg-canvas px-3.5 py-2 text-sm text-ink focus:outline-none focus:border-accent"
            />
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {QUICK_TIMES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setStartTime(preset)}
                  className={`py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
                    startTime === preset
                      ? 'bg-accent-soft text-accent border-accent/30 font-medium'
                      : 'bg-surface-subtle text-ink-secondary border-hairline hover:text-ink'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-ink-secondary">Duration</span>
            <div className="grid grid-cols-3 gap-1.5">
              {QUICK_DURATIONS.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => setDurationMinutes(minutes)}
                  className={`py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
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

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-hairline">
            <div>
              {task.startTime && (
                <button
                  type="button"
                  onClick={() => void handleClear()}
                  disabled={isSaving}
                  className="px-3 py-2 rounded-xl text-xs font-medium text-ink-secondary hover:text-accent hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  Remove time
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
                disabled={!startTime || isSaving}
                className="px-4 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-50 transition-colors cursor-pointer"
              >
                Schedule
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
