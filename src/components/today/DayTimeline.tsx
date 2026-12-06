import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Check, Clock, Plus } from 'lucide-react';
import { getCategoryPalette } from '../../theme/categories';
import type { Category, Task } from '../../types/planner';
import {
  formatDuration,
  formatHourLabel,
  formatTimeRange,
  minutesToTime,
} from '../../utils/date';
import {
  DEFAULT_DURATION_MINUTES,
  getTimelineBounds,
  HOUR_HEIGHT,
  layoutTimelineTasks,
} from '../../utils/timeline';

interface DayTimelineProps {
  selectedDate: string;
  todayKey: string;
  timedTasks: Task[];
  categories: Category[];
  onCreateAtTime: (startTime: string) => void;
  onEditTask: (task: Task) => void;
  onToggleCompleted: (taskId: string) => Promise<void>;
  onDropTask: (taskId: string, startTime: string) => Promise<void>;
}

function getCurrentMinutes(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

export function DayTimeline({
  selectedDate,
  todayKey,
  timedTasks,
  categories,
  onCreateAtTime,
  onEditTask,
  onToggleCompleted,
  onDropTask,
}: DayTimelineProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const slotContainerRef = useRef<HTMLDivElement | null>(null);
  const [dropPreviewMinutes, setDropPreviewMinutes] = useState<number | null>(null);
  const [nowMinutes, setNowMinutes] = useState<number>(() => getCurrentMinutes());

  const { startHour, endHour } = useMemo(() => getTimelineBounds(timedTasks), [timedTasks]);
  const positionedTasks = useMemo(() => layoutTimelineTasks(timedTasks), [timedTasks]);
  const categoryMap = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  );

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, idx) => startHour + idx),
    [startHour, endHour],
  );

  const totalHeight = hours.length * HOUR_HEIGHT;
  const totalScheduledMinutes = timedTasks.reduce(
    (sum, task) => sum + Math.max(15, task.durationMinutes ?? DEFAULT_DURATION_MINUTES),
    0,
  );

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMinutes(getCurrentMinutes());
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const focusHour =
      selectedDate === todayKey
        ? Math.max(startHour, Math.min(endHour - 4, Math.floor(getCurrentMinutes() / 60) - 2))
        : Math.max(startHour, 8);
    container.scrollTop = Math.max(0, (focusHour - startHour) * HOUR_HEIGHT);
  }, [selectedDate, todayKey, startHour, endHour]);

  const computeSnappedMinutes = (clientY: number): number | null => {
    const el = slotContainerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const offsetY = clientY - rect.top;
    const rawMinutes = startHour * 60 + offsetY;
    const snapped = Math.floor(rawMinutes / 30) * 30;
    const minMinutes = startHour * 60;
    const maxMinutes = endHour * 60 - 30;
    return Math.max(minMinutes, Math.min(maxMinutes, snapped));
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const snapped = computeSnappedMinutes(event.clientY);
    if (snapped !== null) {
      setDropPreviewMinutes(snapped);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDropPreviewMinutes(null);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const taskId =
      event.dataTransfer.getData('application/x-eon-task-id') ||
      event.dataTransfer.getData('text/plain');
    const snapped = computeSnappedMinutes(event.clientY);
    setDropPreviewMinutes(null);

    if (taskId && snapped !== null) {
      void onDropTask(taskId, minutesToTime(snapped));
    }
  };

  const showNowLine =
    selectedDate === todayKey &&
    nowMinutes >= startHour * 60 &&
    nowMinutes <= endHour * 60;

  return (
    <section className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-medium text-ink">Day Timeline</h2>
          <p className="text-xs text-ink-muted">
            {timedTasks.length === 0
              ? 'Click a slot or drag a task here'
              : `${timedTasks.length} ${timedTasks.length === 1 ? 'block' : 'blocks'} · ${formatDuration(totalScheduledMinutes)}`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onCreateAtTime('09:00')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:text-accent hover:border-accent/40 transition-colors cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add block</span>
        </button>
      </div>

      <div
        ref={scrollContainerRef}
        className="max-h-[520px] lg:max-h-[680px] overflow-y-auto pr-1 -mr-1"
      >
        <div className="relative flex" style={{ height: `${totalHeight}px` }}>
          {/* Hour labels gutter */}
          <div className="w-13 shrink-0 select-none">
            {hours.map((hour) => (
              <div
                key={hour}
                style={{ height: `${HOUR_HEIGHT}px` }}
                className="relative pr-2.5 text-right"
              >
                <span className="-top-2 relative text-[11px] font-medium tabular-nums text-ink-muted">
                  {formatHourLabel(hour)}
                </span>
              </div>
            ))}
          </div>

          {/* Interactive slots & blocks */}
          <div
            ref={slotContainerRef}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className="relative flex-1 min-w-0 border-l border-hairline"
          >
            {hours.map((hour) => (
              <div
                key={hour}
                style={{ height: `${HOUR_HEIGHT}px` }}
                className="relative border-t border-hairline flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => onCreateAtTime(formatHourLabel(hour))}
                  aria-label={`Add time block at ${formatHourLabel(hour)}`}
                  className="h-1/2 w-full text-left hover:bg-accent-soft/25 transition-colors cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => onCreateAtTime(`${String(hour).padStart(2, '0')}:30`)}
                  aria-label={`Add time block at ${String(hour).padStart(2, '0')}:30`}
                  className="h-1/2 w-full border-t border-dashed border-hairline/55 text-left hover:bg-accent-soft/25 transition-colors cursor-pointer"
                />
              </div>
            ))}

            {/* Bottom closing border */}
            <div className="absolute bottom-0 inset-x-0 border-b border-hairline pointer-events-none" />

            {/* Drop preview */}
            {dropPreviewMinutes !== null && (
              <div
                style={{
                  top: `${dropPreviewMinutes - startHour * 60}px`,
                  height: `${HOUR_HEIGHT}px`,
                }}
                className="absolute inset-x-1 z-10 rounded-xl border border-dashed border-accent bg-accent-soft/55 px-3 py-1.5 pointer-events-none flex items-start gap-1.5"
              >
                <Clock className="h-3.5 w-3.5 text-accent mt-0.5 shrink-0" />
                <span className="text-xs font-medium text-accent">
                  Schedule at {minutesToTime(dropPreviewMinutes)}
                </span>
              </div>
            )}

            {/* Current time indicator */}
            {showNowLine && (
              <div
                style={{ top: `${nowMinutes - startHour * 60}px` }}
                className="absolute inset-x-0 z-20 pointer-events-none flex items-center"
              >
                <span className="-ml-1.5 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-surface" />
                <div className="flex-1 h-[1.5px] bg-accent" />
              </div>
            )}

            {/* Scheduled time blocks */}
            {positionedTasks.map((item) => {
              const { task, startMinutes, endMinutes, column, totalColumns } = item;
              const duration = endMinutes - startMinutes;
              const blockHeight = Math.max(28, duration);
              const top = startMinutes - startHour * 60;
              const category = task.categoryId ? categoryMap.get(task.categoryId) : undefined;
              const palette = category ? getCategoryPalette(category.color) : null;
              const isCompact = blockHeight < 46;

              return (
                <div
                  key={task.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-eon-task-id', task.id);
                    e.dataTransfer.setData('text/plain', task.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={() => onEditTask(task)}
                  style={{
                    top: `${top + 1}px`,
                    height: `${blockHeight - 2}px`,
                    left: `calc(${(column / totalColumns) * 100}% + 3px)`,
                    width: `calc(${(1 / totalColumns) * 100}% - 6px)`,
                  }}
                  className={`absolute z-10 rounded-xl border px-2.5 py-1.5 shadow-2xs overflow-hidden cursor-pointer transition-opacity ${
                    palette
                      ? `${palette.bg} ${palette.border} ${palette.text}`
                      : 'bg-surface-subtle border-hairline-strong text-ink'
                  } ${task.completed ? 'opacity-55' : 'hover:brightness-[0.98] dark:hover:brightness-110'}`}
                >
                  <div className="flex items-start gap-2 h-full">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void onToggleCompleted(task.id);
                      }}
                      aria-label={
                        task.completed
                          ? `Mark "${task.title}" as incomplete`
                          : `Mark "${task.title}" as completed`
                      }
                      className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors cursor-pointer ${
                        task.completed
                          ? 'bg-accent border-accent text-white'
                          : 'bg-surface/85 border-hairline-strong text-transparent hover:border-accent'
                      }`}
                    >
                      <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                    </button>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs font-medium leading-tight truncate ${
                          task.completed ? 'line-through' : ''
                        }`}
                      >
                        {task.title}
                      </p>
                      {!isCompact && task.startTime && (
                        <p className="mt-0.5 text-[11px] opacity-75 truncate tabular-nums">
                          {formatTimeRange(
                            task.startTime,
                            task.durationMinutes ?? DEFAULT_DURATION_MINUTES,
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
