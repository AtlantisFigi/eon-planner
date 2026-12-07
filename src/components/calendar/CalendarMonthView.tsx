import { useMemo } from 'react';
import { Repeat } from 'lucide-react';
import type { Task } from '../../types/planner';
import { getMonthCalendarDays } from '../../utils/date';
import { getEventsForDate } from '../../utils/recurrence';

interface CalendarMonthViewProps {
  year: number;
  monthIndex: number;
  todayKey: string;
  weekStartsOnMonday: boolean;
  tasks: Task[];
  onSelectDay: (dateKey: string) => void;
  onEditEvent: (task: Task, occurrenceDate: string) => void;
}

const MONDAY_FIRST_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SUNDAY_FIRST_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatCompactChipTime(startTime: string): string {
  return startTime.startsWith('0') ? startTime.slice(1) : startTime;
}

export function CalendarMonthView({
  year,
  monthIndex,
  todayKey,
  weekStartsOnMonday,
  tasks,
  onSelectDay,
  onEditEvent,
}: CalendarMonthViewProps) {
  const cells = useMemo(
    () => getMonthCalendarDays(year, monthIndex, weekStartsOnMonday),
    [year, monthIndex, weekStartsOnMonday],
  );

  const weekdayLabels = weekStartsOnMonday ? MONDAY_FIRST_LABELS : SUNDAY_FIRST_LABELS;

  const eventsByDate = useMemo(() => {
    const map: Record<string, Task[]> = {};
    for (const cell of cells) {
      map[cell.dateKey] = getEventsForDate(tasks, cell.dateKey);
    }
    return map;
  }, [cells, tasks]);

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-7">
        {weekdayLabels.map((label) => (
          <div
            key={label}
            className="py-1.5 text-center md:text-left md:px-2 text-[11px] font-medium uppercase tracking-wider text-ink-muted"
          >
            {label}
          </div>
        ))}
      </div>

      {/* Desktop: Month grid with compact event chips */}
      <div className="hidden md:grid grid-cols-7 rounded-2xl border border-hairline overflow-hidden bg-hairline gap-px">
        {cells.map((cell) => {
          const isToday = cell.dateKey === todayKey;
          const dayEvents = eventsByDate[cell.dateKey] ?? [];
          const visibleEvents = dayEvents.slice(0, 3);
          const overflowCount = dayEvents.length - visibleEvents.length;

          return (
            <div
              key={cell.dateKey}
              onClick={() => onSelectDay(cell.dateKey)}
              className={`min-h-[96px] xl:min-h-[104px] p-1.5 flex flex-col gap-1 text-left transition-colors cursor-pointer ${
                cell.inCurrentMonth
                  ? 'bg-surface hover:bg-surface-subtle/60'
                  : 'bg-canvas/75 hover:bg-surface-subtle/40'
              }`}
            >
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectDay(cell.dateKey);
                  }}
                  aria-label={`Open ${cell.dateKey}`}
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs tabular-nums transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    isToday
                      ? 'bg-accent-solid text-accent-on-solid font-medium'
                      : cell.inCurrentMonth
                        ? 'text-ink font-medium hover:bg-surface-subtle'
                        : 'text-ink-muted/70 hover:bg-surface-subtle'
                  }`}
                >
                  {cell.dayNumber}
                </button>
              </div>

              <div className="space-y-1">
                {visibleEvents.map((event) => (
                  <button
                    key={`${cell.dateKey}-${event.id}`}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditEvent(event, cell.dateKey);
                    }}
                    title={
                      event.allDay
                        ? `All day · ${event.title}`
                        : event.startTime
                          ? `${event.startTime} · ${event.title}`
                          : event.title
                    }
                    className={`w-full flex items-center gap-1 rounded-md border px-1 py-0.5 text-left transition-colors cursor-pointer ${
                      event.allDay
                        ? 'border-accent/25 bg-accent-soft/60 hover:bg-accent-soft/90'
                        : 'border-hairline/80 border-l-2 border-l-accent/75 bg-canvas/85 hover:bg-accent-soft/45'
                    }`}
                  >
                    {!event.allDay && event.startTime && (
                      <span className="text-[10px] tabular-nums text-ink-muted shrink-0">
                        {formatCompactChipTime(event.startTime)}
                      </span>
                    )}
                    <span className="text-[11px] font-medium text-ink truncate flex-1 min-w-0">
                      {event.title}
                    </span>
                    {event.recurrence && (
                      <Repeat
                        className="h-2.5 w-2.5 shrink-0 text-ink-muted"
                        strokeWidth={1.85}
                      />
                    )}
                  </button>
                ))}

                {overflowCount > 0 && (
                  <p className="px-1 text-[10px] font-medium text-ink-muted">
                    +{overflowCount} more
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Mobile: Google Calendar-style compact month grid with dot indicators */}
      <div className="grid md:hidden grid-cols-7 gap-y-1">
        {cells.map((cell) => {
          const isToday = cell.dateKey === todayKey;
          const dayEvents = eventsByDate[cell.dateKey] ?? [];
          const dotCount = Math.min(3, dayEvents.length);

          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => onSelectDay(cell.dateKey)}
              aria-label={`Open ${cell.dateKey}${dayEvents.length > 0 ? `, ${dayEvents.length} events` : ''}`}
              className="min-h-[54px] flex flex-col items-center justify-start pt-1.5 pb-1 rounded-xl hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <span
                className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-sm tabular-nums ${
                  isToday
                    ? 'bg-accent-solid text-accent-on-solid font-medium'
                    : cell.inCurrentMonth
                      ? 'text-ink'
                      : 'text-ink-muted/55'
                }`}
              >
                {cell.dayNumber}
              </span>

              <div className="mt-1 flex items-center gap-1 h-2" aria-hidden="true">
                {Array.from({ length: dotCount }).map((_, idx) => (
                  <span key={idx} className="h-1.5 w-1.5 rounded-full bg-accent" />
                ))}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
