import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Repeat } from 'lucide-react';
import {
  createEdgeAutoScroller,
  startTimelinePointerDrag,
  useSuppressClickAfterDrag,
} from '../../hooks/usePointerDrag';
import type { Task } from '../../types/planner';
import { formatHourLabel, formatTimeRange, minutesToTime } from '../../utils/date';
import {
  DEFAULT_DURATION_MINUTES,
  getTimelineBounds,
  HOUR_HEIGHT,
  layoutTimelineTasks,
} from '../../utils/timeline';

interface DayTimelineProps {
  selectedDate: string;
  todayKey: string;
  events: Task[];
  onCreateAtTime: (startTime: string) => void;
  onEditEvent: (task: Task) => void;
  onMoveEvent: (taskId: string, startTime: string) => Promise<void>;
}

interface DragPreviewState {
  taskId: string;
  title: string;
  minutes: number;
  durationMinutes: number;
}

function getCurrentMinutes(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

export function DayTimeline({
  selectedDate,
  todayKey,
  events,
  onCreateAtTime,
  onEditEvent,
  onMoveEvent,
}: DayTimelineProps) {
  const slotContainerRef = useRef<HTMLDivElement | null>(null);
  const [dragPreview, setDragPreview] = useState<DragPreviewState | null>(null);
  const [nowMinutes, setNowMinutes] = useState<number>(() => getCurrentMinutes());

  const dragPreviewRef = useRef<DragPreviewState | null>(null);
  const activeCleanupRef = useRef<(() => void) | null>(null);
  const { markDragEnded, shouldSuppressClick } = useSuppressClickAfterDrag();

  const allDayEvents = useMemo(() => events.filter((event) => event.allDay), [events]);
  const timedEvents = useMemo(() => events.filter((event) => !event.allDay), [events]);

  const { startHour, endHour } = useMemo(() => getTimelineBounds(timedEvents), [timedEvents]);
  const positionedEvents = useMemo(() => layoutTimelineTasks(timedEvents), [timedEvents]);

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, idx) => startHour + idx),
    [startHour, endHour],
  );

  const boundsRef = useRef({ startHour, endHour });
  boundsRef.current = { startHour, endHour };

  const totalHeight = hours.length * HOUR_HEIGHT;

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

  const computeSnappedMinutes = (clientY: number, grabOffsetY: number): number | null => {
    const el = slotContainerRef.current;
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

    const updatePreview = (clientY: number) => {
      autoScroller.update(clientY);
      const snapped = computeSnappedMinutes(clientY, grabOffsetY);
      if (snapped === null) return;
      const next: DragPreviewState = {
        taskId: task.id,
        title: task.title,
        minutes: snapped,
        durationMinutes,
      };
      dragPreviewRef.current = next;
      setDragPreview((prev) =>
        prev && prev.taskId === next.taskId && prev.minutes === next.minutes ? prev : next,
      );
    };

    activeCleanupRef.current = startTimelinePointerDrag({
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      startX: event.clientX,
      startY: event.clientY,
      onStart: (_clientX, clientY) => {
        updatePreview(clientY);
      },
      onMove: (_clientX, clientY) => {
        updatePreview(clientY);
      },
      onEnd: () => {
        const finalPreview = dragPreviewRef.current;
        clearDrag();
        markDragEnded();
        if (finalPreview) {
          void onMoveEvent(task.id, minutesToTime(finalPreview.minutes));
        }
      },
      onCancel: () => {
        clearDrag();
        markDragEnded();
      },
    });
  };

  const showNowLine =
    selectedDate === todayKey &&
    nowMinutes >= startHour * 60 &&
    nowMinutes <= endHour * 60;

  return (
    <section aria-label="Day schedule" className="space-y-3">
      {allDayEvents.length > 0 && (
        <div className="flex items-start gap-0 pb-3 border-b border-hairline/70">
          <div className="w-12 shrink-0 pr-2.5 pt-1.5 text-right select-none">
            <span className="text-[11px] text-ink-muted/85">All day</span>
          </div>
          <div className="flex-1 min-w-0 flex flex-wrap gap-1.5">
            {allDayEvents.map((event) => (
              <button
                key={event.id}
                type="button"
                onClick={() => onEditEvent(event)}
                title={`${event.title} · All day`}
                className="inline-flex items-center gap-1.5 max-w-full rounded-lg border border-accent/25 bg-accent-soft/55 hover:bg-accent-soft/85 px-2.5 py-1.5 text-left transition-colors cursor-pointer"
              >
                <span className="text-xs font-medium text-ink truncate">{event.title}</span>
                {event.recurrence && (
                  <Repeat
                    className="h-3 w-3 shrink-0 text-ink-muted"
                    strokeWidth={1.85}
                    aria-label="Recurring event"
                  />
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="relative flex pt-2" style={{ height: `${totalHeight + 8}px` }}>
        <div className="w-12 shrink-0 select-none">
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

        <div ref={slotContainerRef} className="relative flex-1 min-w-0">
          {hours.map((hour) => (
            <div
              key={hour}
              style={{ height: `${HOUR_HEIGHT}px` }}
              className="relative border-t border-hairline/60 flex flex-col"
            >
              <button
                type="button"
                onClick={() => onCreateAtTime(formatHourLabel(hour))}
                aria-label={`Add event at ${formatHourLabel(hour)}`}
                className="group flex items-center h-1/2 w-full px-2 text-left hover:bg-accent-soft/25 transition-colors cursor-pointer"
              >
                <span className="hidden sm:inline text-[11px] font-medium text-accent/80 opacity-0 group-hover:opacity-100 transition-opacity tabular-nums">
                  + {formatHourLabel(hour)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onCreateAtTime(`${String(hour).padStart(2, '0')}:30`)}
                aria-label={`Add event at ${String(hour).padStart(2, '0')}:30`}
                className="group flex items-center h-1/2 w-full px-2 text-left border-t border-dashed border-hairline/45 dark:border-hairline-strong/45 hover:bg-accent-soft/25 transition-colors cursor-pointer"
              >
                <span className="hidden sm:inline text-[11px] font-medium text-accent/80 opacity-0 group-hover:opacity-100 transition-opacity tabular-nums">
                  + {String(hour).padStart(2, '0')}:30
                </span>
              </button>
            </div>
          ))}

          <div className="absolute bottom-0 inset-x-0 border-b border-hairline/60 pointer-events-none" />

          {dragPreview !== null && (
            <div
              style={{
                top: `${dragPreview.minutes - startHour * 60 + 1}px`,
                height: `${Math.max(26, dragPreview.durationMinutes) - 2}px`,
              }}
              className="absolute inset-x-1 z-30 rounded-lg border border-dashed border-accent bg-accent-soft/55 px-2.5 py-1 pointer-events-none overflow-hidden shadow-xs"
            >
              <p className="text-xs font-medium text-accent truncate leading-tight">
                {dragPreview.title}
              </p>
              <p className="text-[11px] font-medium text-accent/90 tabular-nums">
                {formatTimeRange(
                  minutesToTime(dragPreview.minutes),
                  dragPreview.durationMinutes,
                )}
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
            const blockHeight = Math.max(26, duration);
            const top = startMinutes - startHour * 60;
            const isCompact = blockHeight < 44;
            const isDragging = dragPreview?.taskId === task.id;

            const timeRangeLabel = task.startTime
              ? formatTimeRange(task.startTime, task.durationMinutes ?? DEFAULT_DURATION_MINUTES)
              : '';

            return (
              <div
                key={task.id}
                onPointerDown={(e) => handleEventPointerDown(e, task, duration)}
                onClick={() => {
                  if (shouldSuppressClick()) return;
                  onEditEvent(task);
                }}
                title={timeRangeLabel ? `${task.title} · ${timeRangeLabel}` : task.title}
                style={{
                  top: `${top + 1}px`,
                  height: `${blockHeight - 2}px`,
                  left: `calc((100% - 14px) * ${column / totalColumns} + 2px)`,
                  width: `calc((100% - 14px) * ${1 / totalColumns} - 4px)`,
                  WebkitTouchCallout: 'none',
                }}
                className={`absolute z-10 rounded-lg border border-hairline border-l-2 border-l-accent/75 bg-surface px-2.5 py-1.5 shadow-2xs overflow-hidden select-none cursor-pointer hover:bg-surface-subtle transition-colors ${
                  isDragging ? 'opacity-40' : ''
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <p className="text-xs font-medium text-ink leading-tight truncate">
                    {task.title}
                  </p>
                  {task.recurrence && (
                    <Repeat
                      className="h-3 w-3 shrink-0 text-ink-muted"
                      strokeWidth={1.85}
                      aria-label="Recurring event"
                    />
                  )}
                </div>
                {!isCompact && timeRangeLabel && (
                  <p className="mt-0.5 text-[11px] text-ink-muted truncate tabular-nums">
                    {timeRangeLabel}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
