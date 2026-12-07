import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Plus, Repeat } from 'lucide-react';
import {
  createEdgeAutoScroller,
  startTimelinePointerDrag,
  useSuppressClickAfterDrag,
} from '../../hooks/usePointerDrag';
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

interface CalendarWeekViewProps {
  weekDates: string[];
  todayKey: string;
  tasks: Task[];
  onSelectDay: (dateKey: string) => void;
  onCreateAtSlot: (dateKey: string, startTime: string) => void;
  onEditEvent: (task: Task, occurrenceDate: string) => void;
  onMoveEvent: (taskId: string, nextDate: string, nextStartTime: string) => Promise<void>;
}

interface WeekDragPreviewState {
  taskId: string;
  sourceDateKey: string;
  title: string;
  dateKey: string;
  minutes: number;
  durationMinutes: number;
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
  const [dragPreview, setDragPreview] = useState<WeekDragPreviewState | null>(null);
  const [nowMinutes, setNowMinutes] = useState<number>(() => getCurrentMinutes());

  const dragPreviewRef = useRef<WeekDragPreviewState | null>(null);
  const activeCleanupRef = useRef<(() => void) | null>(null);
  const { markDragEnded, shouldSuppressClick } = useSuppressClickAfterDrag();

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMinutes(getCurrentMinutes());
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    return () => {
      activeCleanupRef.current?.();
      activeCleanupRef.current = null;
    };
  }, []);

  const weekEventsByDate = useMemo(() => {
    const map: Record<string, Task[]> = {};
    for (const dateKey of weekDates) {
      map[dateKey] = getEventsForDate(tasks, dateKey);
    }
    return map;
  }, [tasks, weekDates]);

  const allWeekTimedEvents = useMemo(
    () =>
      weekDates.flatMap((dateKey) =>
        (weekEventsByDate[dateKey] ?? []).filter((event) => !event.allDay),
      ),
    [weekDates, weekEventsByDate],
  );

  const hasAnyAllDayEvents = useMemo(
    () =>
      weekDates.some((dateKey) =>
        (weekEventsByDate[dateKey] ?? []).some((event) => Boolean(event.allDay)),
      ),
    [weekDates, weekEventsByDate],
  );

  const { startHour, endHour } = useMemo(
    () => getTimelineBounds(allWeekTimedEvents),
    [allWeekTimedEvents],
  );

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, idx) => startHour + idx),
    [startHour, endHour],
  );

  const boundsRef = useRef({ startHour, endHour });
  boundsRef.current = { startHour, endHour };
  const weekDatesRef = useRef(weekDates);
  weekDatesRef.current = weekDates;

  const totalHeight = hours.length * HOUR_HEIGHT;

  const findColumnByX = (clientX: number, fallbackDateKey: string): string => {
    const dates = weekDatesRef.current;
    let firstKey: string | null = null;
    let firstRect: DOMRect | null = null;
    let lastKey: string | null = null;

    for (const dateKey of dates) {
      const el = columnRefs.current[dateKey];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (!firstRect) {
        firstRect = rect;
        firstKey = dateKey;
      }
      lastKey = dateKey;
      if (clientX >= rect.left && clientX <= rect.right) {
        return dateKey;
      }
    }

    if (firstRect && firstKey && clientX < firstRect.left) return firstKey;
    if (lastKey) return lastKey;
    return fallbackDateKey;
  };

  const computeSnappedMinutes = (
    dateKey: string,
    clientY: number,
    grabOffsetY: number,
  ): number | null => {
    const el = columnRefs.current[dateKey];
    if (!el) return null;
    const { startHour: sHour, endHour: eHour } = boundsRef.current;
    const rect = el.getBoundingClientRect();
    const offsetY = clientY - grabOffsetY - rect.top;
    const rawMinutes = sHour * 60 + offsetY;
    const snapped = Math.round(rawMinutes / 30) * 30;
    const minMinutes = sHour * 60;
    const maxMinutes = eHour * 60 - 30;
    return Math.max(minMinutes, Math.min(maxMinutes, snapped));
  };

  const handleEventPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    task: Task,
    sourceDateKey: string,
    durationMinutes: number,
  ) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;

    const eventRect = event.currentTarget.getBoundingClientRect();
    const grabOffsetY = event.clientY - eventRect.top;

    activeCleanupRef.current?.();
    const autoScroller = createEdgeAutoScroller();

    const clearDrag = () => {
      autoScroller.stop();
      dragPreviewRef.current = null;
      setDragPreview(null);
      activeCleanupRef.current = null;
    };

    const updatePreview = (clientX: number, clientY: number) => {
      autoScroller.update(clientY);
      const targetDateKey = task.recurrence
        ? sourceDateKey
        : findColumnByX(clientX, sourceDateKey);
      const snapped = computeSnappedMinutes(targetDateKey, clientY, grabOffsetY);
      if (snapped === null) return;

      const next: WeekDragPreviewState = {
        taskId: task.id,
        sourceDateKey,
        title: task.title,
        dateKey: targetDateKey,
        minutes: snapped,
        durationMinutes,
      };
      dragPreviewRef.current = next;
      setDragPreview((prev) =>
        prev &&
        prev.taskId === next.taskId &&
        prev.dateKey === next.dateKey &&
        prev.minutes === next.minutes
          ? prev
          : next,
      );
    };

    activeCleanupRef.current = startTimelinePointerDrag({
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      startX: event.clientX,
      startY: event.clientY,
      onStart: (clientX, clientY) => {
        updatePreview(clientX, clientY);
      },
      onMove: (clientX, clientY) => {
        updatePreview(clientX, clientY);
      },
      onEnd: () => {
        const finalPreview = dragPreviewRef.current;
        clearDrag();
        markDragEnded();
        if (finalPreview) {
          void onMoveEvent(
            task.id,
            finalPreview.dateKey,
            minutesToTime(finalPreview.minutes),
          );
        }
      },
      onCancel: () => {
        clearDrag();
        markDragEnded();
      },
    });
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
                    isToday ? 'bg-accent-solid text-accent-on-solid font-medium' : 'text-ink font-normal'
                  }`}
                >
                  {getDayNumber(dateKey)}
                </span>
              </button>
            );
          })}
        </div>

        {hasAnyAllDayEvents && (
          <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b border-hairline">
            <div className="pr-2.5 py-2 text-right select-none">
              <span className="text-[10px] text-ink-muted/85">All day</span>
            </div>
            {weekDates.map((dateKey) => {
              const isToday = dateKey === todayKey;
              const allDayEvents = (weekEventsByDate[dateKey] ?? []).filter((e) => e.allDay);
              return (
                <div
                  key={`all-day-${dateKey}`}
                  className={`border-l border-hairline/60 px-1 py-1.5 space-y-1 min-w-0 ${
                    isToday ? 'bg-accent-soft/15' : ''
                  }`}
                >
                  {allDayEvents.map((event) => (
                    <button
                      key={`${dateKey}-${event.id}`}
                      type="button"
                      onClick={() => onEditEvent(event, dateKey)}
                      title={`${event.title} · All day`}
                      className="w-full flex items-center gap-1 rounded-md border border-accent/25 bg-accent-soft/55 hover:bg-accent-soft/85 px-1.5 py-0.5 text-left transition-colors cursor-pointer"
                    >
                      <span className="text-[11px] font-medium text-ink truncate flex-1 min-w-0">
                        {event.title}
                      </span>
                      {event.recurrence && (
                        <Repeat
                          className="h-2.5 w-2.5 shrink-0 text-ink-muted"
                          strokeWidth={1.85}
                          aria-label="Recurring event"
                        />
                      )}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        )}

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
            const dayEvents = (weekEventsByDate[dateKey] ?? []).filter((e) => !e.allDay);
            const positionedEvents = layoutTimelineTasks(dayEvents);
            const showNowLine = isToday && showNowLineBase;

            return (
              <div
                key={dateKey}
                ref={(el) => {
                  columnRefs.current[dateKey] = el;
                }}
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
                      className="h-1/2 w-full text-left border-t border-dashed border-hairline/40 dark:border-hairline-strong/45 hover:bg-accent-soft/25 transition-colors cursor-pointer"
                    />
                  </div>
                ))}

                <div className="absolute bottom-0 inset-x-0 border-b border-hairline/60 pointer-events-none" />

                {dragPreview?.dateKey === dateKey && (
                  <div
                    style={{
                      top: `${dragPreview.minutes - startHour * 60 + 1}px`,
                      height: `${Math.max(24, dragPreview.durationMinutes) - 2}px`,
                    }}
                    className="absolute inset-x-1 z-30 rounded-lg border border-dashed border-accent bg-accent-soft/55 px-2 py-1 pointer-events-none overflow-hidden shadow-xs"
                  >
                    <p className="text-[11px] font-medium text-accent truncate leading-tight">
                      {dragPreview.title}
                    </p>
                    <p className="text-[10px] font-medium text-accent/90 tabular-nums">
                      {minutesToTime(dragPreview.minutes)}
                    </p>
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
                  const titleClampClass =
                    blockHeight >= 80
                      ? 'line-clamp-3 break-words'
                      : blockHeight >= 52
                        ? 'line-clamp-2 break-words'
                        : 'truncate';
                  const timeRangeLabel = task.startTime
                    ? formatTimeRange(
                        task.startTime,
                        task.durationMinutes ?? DEFAULT_DURATION_MINUTES,
                      )
                    : '';
                  const isDragging =
                    dragPreview?.taskId === task.id && dragPreview.sourceDateKey === dateKey;

                  return (
                    <div
                      key={`${dateKey}-${task.id}`}
                      onPointerDown={(e) => handleEventPointerDown(e, task, dateKey, duration)}
                      onClick={() => {
                        if (shouldSuppressClick()) return;
                        onEditEvent(task, dateKey);
                      }}
                      title={timeRangeLabel ? `${task.title} · ${timeRangeLabel}` : task.title}
                      style={{
                        top: `${top + 1}px`,
                        height: `${blockHeight - 2}px`,
                        left: `calc(${(column / totalColumns) * 100}% + 2px)`,
                        width: `calc(${(1 / totalColumns) * 100}% - 4px)`,
                        WebkitTouchCallout: 'none',
                      }}
                      className={`absolute z-10 rounded-lg border border-hairline border-l-2 border-l-accent/75 bg-surface px-1.5 py-1 shadow-2xs overflow-hidden select-none cursor-pointer hover:bg-surface-subtle transition-colors ${
                        isDragging ? 'opacity-40' : ''
                      }`}
                    >
                      <div className="flex items-start gap-1 min-w-0">
                        <p className={`text-[11px] font-medium text-ink leading-tight ${titleClampClass}`}>
                          {task.title}
                        </p>
                        {task.recurrence && (
                          <Repeat
                            className="mt-0.5 h-2.5 w-2.5 shrink-0 text-ink-muted"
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
                  className="inline-flex h-10 w-10 -mr-1 items-center justify-center rounded-lg text-ink-muted hover:text-accent hover:bg-accent-soft/50 transition-colors cursor-pointer"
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
                        className={`w-full flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                          event.allDay
                            ? 'border-accent/25 bg-accent-soft/45 hover:bg-accent-soft/75'
                            : 'border-hairline border-l-2 border-l-accent/75 bg-surface hover:bg-surface-subtle'
                        }`}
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
                        {event.allDay ? (
                          <span className="text-xs font-medium text-accent shrink-0">All day</span>
                        ) : (
                          event.startTime && (
                            <span className="text-xs text-ink-muted tabular-nums shrink-0">
                              {formatTimeRange(
                                event.startTime,
                                event.durationMinutes ?? DEFAULT_DURATION_MINUTES,
                              )}
                            </span>
                          )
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
