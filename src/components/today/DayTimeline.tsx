import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { Task } from '../../types/planner';
import { formatHourLabel, formatTimeRange, minutesToTime } from '../../utils/date';
import {
  DEFAULT_DURATION_MINUTES,
  getTimelineBounds,
  HOUR_HEIGHT,
  layoutTimelineTasks,
} from '../../utils/timeline';

const EVENT_DRAG_KEY = 'application/x-eon-event-move';

interface DayTimelineProps {
  selectedDate: string;
  todayKey: string;
  events: Task[];
  scrollTrigger?: string;
  onCreateAtTime: (startTime: string) => void;
  onEditEvent: (task: Task) => void;
  onMoveEvent: (taskId: string, startTime: string) => Promise<void>;
}

function getCurrentMinutes(): number {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

export function DayTimeline({
  selectedDate,
  todayKey,
  events,
  scrollTrigger,
  onCreateAtTime,
  onEditEvent,
  onMoveEvent,
}: DayTimelineProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const slotContainerRef = useRef<HTMLDivElement | null>(null);
  const [dropPreviewMinutes, setDropPreviewMinutes] = useState<number | null>(null);
  const [nowMinutes, setNowMinutes] = useState<number>(() => getCurrentMinutes());

  const { startHour, endHour } = useMemo(() => getTimelineBounds(events), [events]);
  const positionedEvents = useMemo(() => layoutTimelineTasks(events), [events]);

  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, idx) => startHour + idx),
    [startHour, endHour],
  );

  const totalHeight = hours.length * HOUR_HEIGHT;

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMinutes(getCurrentMinutes());
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      const container = scrollContainerRef.current;
      if (!container) return;
      const focusHour =
        selectedDate === todayKey
          ? Math.max(startHour, Math.min(endHour - 4, Math.floor(getCurrentMinutes() / 60) - 2))
          : startHour;
      container.scrollTop = Math.max(0, (focusHour - startHour) * HOUR_HEIGHT);
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [selectedDate, todayKey, startHour, endHour, scrollTrigger]);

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
    if (!event.dataTransfer.types.includes(EVENT_DRAG_KEY)) return;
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
    const taskId = event.dataTransfer.getData(EVENT_DRAG_KEY);
    setDropPreviewMinutes(null);
    if (!taskId) return;

    event.preventDefault();
    const snapped = computeSnappedMinutes(event.clientY);
    if (snapped !== null) {
      void onMoveEvent(taskId, minutesToTime(snapped));
    }
  };

  const showNowLine =
    selectedDate === todayKey &&
    nowMinutes >= startHour * 60 &&
    nowMinutes <= endHour * 60;

  return (
    <aside
      aria-label="Day schedule"
      className="lg:border-l lg:border-hairline lg:pl-7 space-y-3"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          Schedule
        </h2>
        {events.length > 0 && (
          <span className="text-[11px] text-ink-muted">
            {events.length} {events.length === 1 ? 'event' : 'events'}
          </span>
        )}
      </div>

      <div
        ref={scrollContainerRef}
        className="max-h-[calc(100dvh-270px)] min-h-[360px] lg:min-h-0 lg:max-h-[680px] overflow-y-auto pr-1 -mr-1"
      >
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

          <div
            ref={slotContainerRef}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className="relative flex-1 min-w-0"
          >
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
                  className="h-1/2 w-full text-left hover:bg-accent-soft/20 transition-colors cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => onCreateAtTime(`${String(hour).padStart(2, '0')}:30`)}
                  aria-label={`Add event at ${String(hour).padStart(2, '0')}:30`}
                  className="h-1/2 w-full text-left hover:bg-accent-soft/20 transition-colors cursor-pointer"
                />
              </div>
            ))}

            <div className="absolute bottom-0 inset-x-0 border-b border-hairline/60 pointer-events-none" />

            {dropPreviewMinutes !== null && (
              <div
                style={{
                  top: `${dropPreviewMinutes - startHour * 60}px`,
                  height: `${HOUR_HEIGHT}px`,
                }}
                className="absolute inset-x-1 z-10 rounded-lg border border-dashed border-accent bg-accent-soft/45 px-2.5 py-1 pointer-events-none"
              >
                <span className="text-[11px] font-medium text-accent">
                  {minutesToTime(dropPreviewMinutes)}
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
              const blockHeight = Math.max(26, duration);
              const top = startMinutes - startHour * 60;
              const isCompact = blockHeight < 44;

              return (
                <div
                  key={task.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(EVENT_DRAG_KEY, task.id);
                    e.dataTransfer.setData('text/plain', task.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={() => onEditEvent(task)}
                  style={{
                    top: `${top + 1}px`,
                    height: `${blockHeight - 2}px`,
                    left: `calc(${(column / totalColumns) * 100}% + 2px)`,
                    width: `calc(${(1 / totalColumns) * 100}% - 4px)`,
                  }}
                  className="absolute z-10 rounded-lg border border-hairline border-l-2 border-l-accent/75 bg-surface px-2.5 py-1.5 shadow-2xs overflow-hidden cursor-pointer hover:bg-surface-subtle transition-colors"
                >
                  <p className="text-xs font-medium text-ink leading-tight truncate">
                    {task.title}
                  </p>
                  {!isCompact && task.startTime && (
                    <p className="mt-0.5 text-[11px] text-ink-muted truncate tabular-nums">
                      {formatTimeRange(
                        task.startTime,
                        task.durationMinutes ?? DEFAULT_DURATION_MINUTES,
                      )}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}
