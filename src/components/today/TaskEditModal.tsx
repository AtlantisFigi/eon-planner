import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Calendar as CalendarIcon,
  Repeat,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import {
  usePlanner,
  type CreateTaskInput,
  type UpdateTaskPatch,
} from '../../context/PlannerContext';
import type { RecurrenceFrequency, RecurrenceRule, Task } from '../../types/planner';
import {
  addDays,
  formatDuration,
  formatShortDate,
  getNoteDisplayTitle,
  minutesToTime,
  timeToMinutes,
} from '../../utils/date';
import { MentionTextarea } from '../notes/MentionTextarea';
import { MiniCalendarPopover } from './MiniCalendarPopover';

const REPEAT_OPTIONS: { value: 'none' | RecurrenceFrequency; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

interface TaskEditModalProps {
  kind: 'todo' | 'event';
  mode: 'create' | 'edit';
  task?: Task;
  initialTitle?: string;
  initialDate: string;
  initialStartTime?: string;
  occurrenceDate?: string;
  todayKey: string;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onMovePriority?: (direction: 'up' | 'down') => void;
  onSkipOccurrence?: (id: string, occurrenceDate: string) => Promise<void>;
  onClose: () => void;
  onCreate: (input: CreateTaskInput) => Promise<Task | null>;
  onUpdate: (id: string, patch: UpdateTaskPatch) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function TaskEditModal({
  kind,
  mode,
  task,
  initialTitle = '',
  initialDate,
  initialStartTime = '09:00',
  occurrenceDate,
  todayKey,
  canMoveUp = false,
  canMoveDown = false,
  onMovePriority,
  onSkipOccurrence,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: TaskEditModalProps) {
  const { data, openNote } = usePlanner();
  const [title, setTitle] = useState(task?.title ?? initialTitle);
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [date, setDate] = useState<string>(task?.date ?? initialDate);
  const [allDay, setAllDay] = useState<boolean>(kind === 'event' ? Boolean(task?.allDay) : false);
  const initialStart = kind === 'event' ? (task?.startTime ?? initialStartTime) : '';
  const initialEnd =
    kind === 'event'
      ? minutesToTime(
          Math.min(1439, timeToMinutes(initialStart) + (task?.durationMinutes ?? 60)),
        )
      : '';
  const [startTime, setStartTime] = useState<string>(initialStart);
  const [endTime, setEndTime] = useState<string>(initialEnd);
  const [frequency, setFrequency] = useState<'none' | RecurrenceFrequency>(
    task?.recurrence?.frequency ?? 'none',
  );
  const [endDate, setEndDate] = useState<string>(task?.recurrence?.endDate ?? '');
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [endDatePickerOpen, setEndDatePickerOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const weekStartsOnMonday = data.preferences.weekStartsOnMonday;

  const computedDurationMinutes =
    kind === 'event' && !allDay && startTime && endTime
      ? timeToMinutes(endTime) - timeToMinutes(startTime)
      : 0;
  const isTimeRangeInvalid =
    kind === 'event' && !allDay && (!startTime || !endTime || computedDurationMinutes <= 0);
  const isEndDateInvalid = frequency !== 'none' && Boolean(endDate) && endDate < date;

  const nextRecurrence: RecurrenceRule | undefined =
    frequency === 'none'
      ? undefined
      : {
          frequency,
          ...(endDate ? { endDate } : {}),
        };

  const isExistingRecurring = mode === 'edit' && Boolean(task?.recurrence);

  const handleStartTimeChange = (nextStart: string) => {
    if (nextStart && startTime && endTime) {
      const currentDuration = timeToMinutes(endTime) - timeToMinutes(startTime);
      const preservedDuration = currentDuration > 0 ? currentDuration : 60;
      const nextEndMinutes = Math.min(1439, timeToMinutes(nextStart) + preservedDuration);
      setEndTime(minutesToTime(nextEndMinutes));
    }
    setStartTime(nextStart);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (datePickerOpen) {
          setDatePickerOpen(false);
          return;
        }
        if (endDatePickerOpen) {
          setEndDatePickerOpen(false);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, datePickerOpen, endDatePickerOpen]);

  const tomorrowKey = addDays(todayKey, 1);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || isSaving) return;
    if (isTimeRangeInvalid || isEndDateInvalid) return;

    setIsSaving(true);
    try {
      if (mode === 'create') {
        await onCreate({
          title: trimmed,
          notes: notes.trim() || undefined,
          date,
          allDay: kind === 'event' && allDay ? true : undefined,
          startTime: kind === 'event' && !allDay ? startTime : undefined,
          durationMinutes: kind === 'event' && !allDay ? computedDurationMinutes : undefined,
          recurrence: nextRecurrence,
        });
      } else if (task) {
        await onUpdate(task.id, {
          title: trimmed,
          notes: notes.trim() || undefined,
          date,
          allDay: kind === 'event' ? allDay : undefined,
          startTime: kind === 'event' && !allDay ? startTime : undefined,
          durationMinutes: kind === 'event' && !allDay ? computedDurationMinutes : undefined,
          recurrence: nextRecurrence,
        });
      }
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleSkipDay = async () => {
    if (!task || !occurrenceDate || !onSkipOccurrence || isSaving) return;
    setIsSaving(true);
    try {
      await onSkipOccurrence(task.id, occurrenceDate);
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
      : mode === 'create'
        ? 'New task'
        : 'Edit task';

  const sourceNote =
    mode === 'edit' && task?.sourceNoteId
      ? data.keepNotes.find((n) => n.id === task.sourceNoteId)
      : undefined;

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
          {sourceNote && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-hairline bg-surface-subtle/60 px-3 py-2">
              <span className="flex items-center gap-1.5 min-w-0 text-xs text-ink-secondary">
                <StickyNote className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={1.85} />
                <span className="truncate">
                  From <strong className="font-medium text-ink">{getNoteDisplayTitle(sourceNote)}</strong>
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  openNote(sourceNote.id);
                }}
                className="inline-flex items-center gap-1 shrink-0 text-xs font-medium text-accent hover:text-accent-hover transition-colors cursor-pointer"
              >
                <span>Open note</span>
                <ArrowUpRight className="h-3 w-3" strokeWidth={2} />
              </button>
            </div>
          )}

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
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="event-all-day-toggle"
                  className="text-xs font-medium text-ink-secondary cursor-pointer select-none"
                >
                  All day
                </label>
                <button
                  id="event-all-day-toggle"
                  type="button"
                  role="switch"
                  aria-checked={allDay}
                  onClick={() => setAllDay((prev) => !prev)}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                    allDay
                      ? 'bg-accent-solid border-accent-solid'
                      : 'bg-surface-subtle border-hairline'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-surface shadow-2xs transition-transform ${
                      allDay ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              {!allDay && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="event-start-time"
                        className="block text-xs font-medium text-ink-secondary"
                      >
                        Start
                      </label>
                      <input
                        id="event-start-time"
                        type="time"
                        required
                        value={startTime}
                        onChange={(e) => handleStartTimeChange(e.target.value)}
                        className="w-full rounded-xl border border-hairline bg-canvas px-3 py-2 text-sm text-ink focus:outline-none focus:border-accent"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="event-end-time"
                          className="block text-xs font-medium text-ink-secondary"
                        >
                          End
                        </label>
                        {computedDurationMinutes > 0 && (
                          <span className="text-[11px] tabular-nums text-ink-muted">
                            {formatDuration(computedDurationMinutes)}
                          </span>
                        )}
                      </div>
                      <input
                        id="event-end-time"
                        type="time"
                        required
                        value={endTime}
                        onChange={(e) => setEndTime(e.target.value)}
                        className={`w-full rounded-xl border bg-canvas px-3 py-2 text-sm text-ink focus:outline-none ${
                          isTimeRangeInvalid && startTime && endTime
                            ? 'border-rose-500 focus:border-rose-500'
                            : 'border-hairline focus:border-accent'
                        }`}
                      />
                    </div>
                  </div>

                  {isTimeRangeInvalid && startTime && endTime && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      End time must be after start time.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-ink-secondary">
              {frequency !== 'none' ? 'Start date' : 'Date'}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDate(todayKey);
                  setDatePickerOpen(false);
                }}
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
                onClick={() => {
                  setDate(tomorrowKey);
                  setDatePickerOpen(false);
                }}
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
                aria-label="Pick a specific date"
                aria-expanded={datePickerOpen}
                onClick={() => {
                  setEndDatePickerOpen(false);
                  setDatePickerOpen((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                  datePickerOpen || (date !== todayKey && date !== tomorrowKey)
                    ? 'border-accent/40 bg-accent-soft/50 text-accent font-medium'
                    : 'border-hairline bg-canvas text-ink hover:bg-surface-subtle'
                }`}
              >
                <CalendarIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
                <span className="tabular-nums">{formatShortDate(date)}</span>
              </button>
            </div>

            {datePickerOpen && (
              <MiniCalendarPopover
                inline
                selectedDate={date}
                todayKey={todayKey}
                weekStartsOnMonday={weekStartsOnMonday}
                onSelectDate={(nextDate) => setDate(nextDate)}
                onClose={() => setDatePickerOpen(false)}
              />
            )}
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-ink-secondary">Repeat</span>
            <div className="grid grid-cols-3 sm:flex sm:flex-wrap gap-1.5">
              {REPEAT_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setFrequency(option.value)}
                  className={`px-1 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-[11px] sm:text-xs text-center border transition-colors cursor-pointer truncate ${
                    frequency === option.value
                      ? 'bg-accent-soft text-accent border-accent/30 font-medium'
                      : 'bg-surface-subtle text-ink-secondary border-hairline hover:text-ink'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {frequency !== 'none' && (
              <div className="pt-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-ink-secondary">
                    End date <span className="text-ink-muted">(optional)</span>
                  </span>
                  {endDate && (
                    <button
                      type="button"
                      onClick={() => {
                        setEndDate('');
                        setEndDatePickerOpen(false);
                      }}
                      className="text-[11px] font-medium text-accent hover:text-accent-hover cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Pick recurrence end date"
                  aria-expanded={endDatePickerOpen}
                  onClick={() => {
                    setDatePickerOpen(false);
                    setEndDatePickerOpen((prev) => !prev);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border bg-canvas px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                    isEndDateInvalid
                      ? 'border-rose-500 text-rose-600 dark:text-rose-400'
                      : endDatePickerOpen
                        ? 'border-accent text-accent'
                        : 'border-hairline text-ink hover:bg-surface-subtle'
                  }`}
                >
                  <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.85} />
                  <span className="tabular-nums">
                    {endDate ? formatShortDate(endDate) : 'No end date'}
                  </span>
                </button>
                {endDatePickerOpen && (
                  <MiniCalendarPopover
                    inline
                    selectedDate={endDate || date}
                    todayKey={todayKey}
                    minDate={date}
                    weekStartsOnMonday={weekStartsOnMonday}
                    onSelectDate={(nextEndDate) => setEndDate(nextEndDate)}
                    onClose={() => setEndDatePickerOpen(false)}
                  />
                )}
                {isEndDateInvalid && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    End date cannot be before start date.
                  </p>
                )}
              </div>
            )}

            {isExistingRecurring && (
              <p className="flex items-center gap-1.5 text-[11px] text-ink-muted pt-0.5">
                <Repeat className="h-3 w-3 shrink-0" strokeWidth={1.85} />
                <span>Changes apply to all occurrences.</span>
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="task-notes-input" className="block text-xs font-medium text-ink-secondary">
              Notes
            </label>
            <MentionTextarea
              id="task-notes-input"
              rows={2}
              value={notes}
              onChange={setNotes}
              placeholder="Optional details... Type @ to link a note"
              notes={data.keepNotes}
              onOpenNote={(noteId) => {
                onClose();
                openNote(noteId);
              }}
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

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-hairline">
            <div className="flex items-center gap-1">
              {mode === 'edit' && task && (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{isExistingRecurring ? 'Delete series' : 'Delete'}</span>
                </button>
              )}

              {isExistingRecurring && occurrenceDate && onSkipOccurrence && (
                <button
                  type="button"
                  onClick={() => void handleSkipDay()}
                  disabled={isSaving}
                  className="px-3 py-2 rounded-xl text-xs font-medium text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  Skip this day
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-hairline bg-surface-subtle text-xs font-medium text-ink-secondary hover:text-ink transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!title.trim() || isTimeRangeInvalid || isEndDateInvalid || isSaving}
                className="px-4 py-2 rounded-xl bg-accent-solid text-accent-on-solid text-xs font-medium hover:bg-accent-solid-hover disabled:opacity-50 transition-colors cursor-pointer"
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
