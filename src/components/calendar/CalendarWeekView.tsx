import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Plus, Repeat } from 'lucide-react';
import type { Task } from '../../types/planner';
import {
  formatHourLabel,
  formatShortDate,
  formatTimeRange,
  formatWeekdayLong,
  formatWeekdayShort,
  getDayNumber,
  minutesToTime,
} from '../../utils/date';
import { getEventsForDate } from '../../utils/recurrence';
import {
  DEFAULT_DURATION_MINUTES,
  getTimelineBounds,
  HOUR_HEIGHT,
  layoutTimelineTasks,
} from '../../utils/timeline';

const WEEK_EVENT_DRAG_KEY = 'application/x-eon-week-event-move';

interface CalendarWeekViewProps {
  weekDates: string[];
  todayKey: string;
  tasks: Task[];
  onSelectDay: (dateKey: string) => void;
  onCreateAtSlot: (dateKey: string, startTime: string) => void;
  onEditEvent: (task: Task, occurrenceDate: string) => void;
  onMoveEvent: (taskId: string, nextDate: string, nextStartTime: string) => Promise<void>;
}

function getCurrentMinutes(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

export function CalendarWeekView({
  weekDates,
  todayKey,
  tasks,
  onSelectDay,
  onCreateAtSlot,
  onEditEvent,
  onMoveEvent,
}: CalendarWeekViewProps) {
  const columnRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [dropPreview, setDropPreview] = useState<{ dateKey: string; minutes: number } | null>(null);
  const [nowMinutes, setNowMinutes] = useState<number>(() => getCurrentMinutes());

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMinutes(getCurrentMinutes());
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const weekEventsByDate = useMemo(() => {
    const map: Record<string, Task[]> = {};
    for (const dateKey of weekDates) {
      map[dateKey] = getEventsForDate(tasks, dateKey);
    }
    return map;
  }, [tasks, weekDates]);

  const allWeekEvents = useMemo(
    () => weekDates.flatMap((dateKey) => weekEventsByDate[dateKey] ?? []),
    [weekDates, weekEventsByDate],
  );

  const { startHour, endHour } = useMemo(
    () => getTimelineBounds(allWeekEvents),
    [allWeekEvents],
  );

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, idx) => startHour + idx),
    [startHour, endHour],
  );

  const totalHeight = hours.length * HOUR_HEIGHT;

  const computeSnappedMinutes = (dateKey: string, clientY: number): number | null => {
    const el = columnRefs.current[dateKey];
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const offsetY = clientY - rect.top;
    const rawMinutes = startHour * 60 + offsetY;
    const snapped = Math.floor(rawMinutes / 30) * 30;
    const minMinutes = startHour * 60;
    const maxMinutes = endHour * 60 - 30;
    return Math.max(minMinutes, Math.min(maxMinutes, snapped));
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>, dateKey: string) => {
    if (!event.dataTransfer.types.includes(WEEK_EVENT_DRAG_KEY)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const snapped = computeSnappedMinutes(dateKey, event.clientY);
    if (snapped !== null) {
      setDropPreview((prev) =>
        prev && prev.dateKey === dateKey && prev.minutes === snapped
          ? prev
          : { dateKey, minutes: snapped },
      );
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>, dateKey: string) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDropPreview((prev) => (prev?.dateKey === dateKey ? null : prev));
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>, dateKey: string) => {
    const taskId = event.dataTransfer.getData(WEEK_EVENT_DRAG_KEY);
    setDropPreview(null);
    if (!taskId) return;

    event.preventDefault();
    const snapped = computeSnappedMinutes(dateKey, event.clientY);
    if (snapped !== null) {
      void onMoveEvent(taskId, dateKey, minutesToTime(snapped));
    }
  };

  const showNowLineBase =
    nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60;

  return (
    <div>
      {/* Desktop: 7-column hourly time-grid */}
      <div className="hidden lg:block">
        <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b border-hairline pb-2.5">
          <div aria-hidden="true" />
          {weekDates.map((dateKey) => {
            const isToday = dateKey === todayKey;
            return (
              <button
                key={dateKey}
                type="button"
                onClick={() => onSelectDay(dateKey)}
                className="flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                <span
                  className={`text-[11px] font-medium uppercase tracking-wider ${
                    isToday ? 'text-accent' : 'text-ink-muted'
                  }`}
                >
                  {formatWeekdayShort(dateKey)}
                </span>
                <span
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-sm tabular-nums ${
                    isToday ? 'bg-accent text-white font-medium' : 'text-ink font-normal'
                  }`}
                >
                  {getDayNumber(dateKey)}
                </span>
              </button>
            );
          })}
        </div>

        <div
          className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] pt-2"
          style={{ height: `${totalHeight + 8}px` }}
        >
          <div className="select-none">
            {hours.map((hour) => (
              <div
                key={hour}
                style={{ height: `${HOUR_HEIGHT}px` }}
                className="relative pr-2.5 text-right"
              >
                <span className="-top-2 relative text-[11px] tabular-nums text-ink-muted/85">
                  {formatHourLabel(hour)}
                </span>
              </div>
            ))}
          </div>

          {weekDates.map((dateKey) => {
            const isToday = dateKey === todayKey;
            const dayEvents = weekEventsByDate[dateKey] ?? [];
            const positionedEvents = layoutTimelineTasks(dayEvents);
            const showNowLine = isToday && showNowLineBase;

            return (
              <div
                key={dateKey}
                ref={(el) => {
                  columnRefs.current[dateKey] = el;
                }}
                onDragOver={(e) => handleDragOver(e, dateKey)}
                onDragLeave={(e) => handleDragLeave(e, dateKey)}
                onDrop={(e) => handleDrop(e, dateKey)}
                className={`relative border-l border-hairline/60 min-w-0 ${
                  isToday ? 'bg-accent-soft/15' : ''
                }`}
              >
                {hours.map((hour) => (
                  <div
                    key={hour}
                    style={{ height: `${HOUR_HEIGHT}px` }}
                    className="relative border-t border-hairline/60 flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => onCreateAtSlot(dateKey, formatHourLabel(hour))}
                      aria-label={`Add event on ${formatShortDate(dateKey)} at ${formatHourLabel(hour)}`}
                      className="h-1/2 w-full text-left hover:bg-accent-soft/25 transition-colors cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onCreateAtSlot(dateKey, `${String(hour).padStart(2, '0')}:30`)
                      }
                      aria-label={`Add event on ${formatShortDate(dateKey)} at ${String(hour).padStart(2, '0')}:30`}
                      className="h-1/2 w-full text-left border-t border-dashed border-hairline/30 hover:bg-accent-soft/25 transition-colors cursor-pointer"
                    />
                  </div>
                ))}

                <div className="absolute bottom-0 inset-x-0 border-b border-hairline/60 pointer-events-none" />

                {dropPreview?.dateKey === dateKey && (
                  <div
                    style={{
                      top: `${dropPreview.minutes - startHour * 60}px`,
                      height: `${HOUR_HEIGHT}px`,
                    }}
                    className="absolute inset-x-1 z-10 rounded-lg border border-dashed border-accent bg-accent-soft/45 px-2 py-1 pointer-events-none"
                  >
                    <span className="text-[11px] font-medium text-accent">
                      {minutesToTime(dropPreview.minutes)}
                    </span>
                  </div>
                )}

                {showNowLine && (
                  <div
                    style={{ top: `${nowMinutes - startHour * 60}px` }}
                    className="absolute inset-x-0 z-20 pointer-events-none flex items-center"
                  >
                    <span className="-ml-1 h-2 w-2 rounded-full bg-accent ring-2 ring-canvas" />
                    <div className="flex-1 h-[1.5px] bg-accent/85" />
                  </div>
                )}

                {positionedEvents.map((item) => {
                  const { task, startMinutes, endMinutes, column, totalColumns } = item;
                  const duration = endMinutes - startMinutes;
                  const blockHeight = Math.max(24, duration);
                  const top = startMinutes - startHour * 60;
                  const isCompact = blockHeight < 42;

                  return (
                    <div
                      key={`${dateKey}-${task.id}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(WEEK_EVENT_DRAG_KEY, task.id);
                        e.dataTransfer.setData('text/plain', task.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onClick={() => onEditEvent(task, dateKey)}
                      style={{
                        top: `${top + 1}px`,
                        height: `${blockHeight - 2}px`,
                        left: `calc(${(column / totalColumns) * 100}% + 2px)`,
                        width: `calc(${(1 / totalColumns) * 100}% - 4px)`,
                      }}
                      className="absolute z-10 rounded-lg border border-hairline border-l-2 border-l-accent/75 bg-surface px-2 py-1 shadow-2xs overflow-hidden cursor-pointer hover:bg-surface-subtle transition-colors"
                    >
                      <div className="flex items-center gap-1 min-w-0">
                        <p className="text-[11px] font-medium text-ink leading-tight truncate">
                          {task.title}
                        </p>
                        {task.recurrence && (
                          <Repeat
                            className="h-2.5 w-2.5 shrink-0 text-ink-muted"
                            strokeWidth={1.85}
                            aria-label="Recurring event"
                          />
                        )}
                      </div>
                      {!isCompact && task.startTime && (
                        <p className="mt-0.5 text-[10px] text-ink-muted truncate tabular-nums">
                          {task.startTime}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Mobile: vertical 7-day chronological agenda */}
      <div className="lg:hidden divide-y divide-hairline/70">
        {weekDates.map((dateKey) => {
          const isToday = dateKey === todayKey;
          const dayEvents = weekEventsByDate[dateKey] ?? [];

          return (
            <section key={dateKey} className="py-4 first:pt-1 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectDay(dateKey)}
                  className="inline-flex items-center gap-2 text-left cursor-pointer group"
                >
                  {isToday && <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" />}
                  <span
                    className={`text-sm font-medium ${
                      isToday ? 'text-accent' : 'text-ink group-hover:text-accent'
                    }`}
                  >
                    {isToday ? 'Today' : formatWeekdayLong(dateKey)}
                  </span>
                  <span className="text-xs text-ink-muted">{formatShortDate(dateKey)}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onCreateAtSlot(dateKey, '09:00')}
                  aria-label={`Add event on ${formatShortDate(dateKey)}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-accent hover:bg-accent-soft/50 transition-colors cursor-pointer"
                >
                  <Plus className="h-4 w-4" strokeWidth={1.85} />
                </button>
              </div>

              {dayEvents.length === 0 ? (
                <p className="text-xs text-ink-muted/75 pl-0.5">No events</p>
              ) : (
                <ul className="space-y-1.5">
                  {dayEvents.map((event) => (
                    <li key={`${dateKey}-${event.id}`}>
                      <button
                        type="button"
                        onClick={() => onEditEvent(event, dateKey)}
                        className="w-full flex items-center justify-between gap-3 rounded-xl border border-hairline border-l-2 border-l-accent/75 bg-surface px-3 py-2.5 text-left hover:bg-surface-subtle transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-sm font-medium text-ink truncate">
                            {event.title}
                          </span>
                          {event.recurrence && (
                            <Repeat
                              className="h-3 w-3 shrink-0 text-ink-muted"
                              strokeWidth={1.85}
                              aria-label="Recurring event"
                            />
                          )}
                        </div>
                        {event.startTime && (
                          <span className="text-xs text-ink-muted tabular-nums shrink-0">
                            {formatTimeRange(
                              event.startTime,
                              event.durationMinutes ?? DEFAULT_DURATION_MINUTES,
                            )}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
