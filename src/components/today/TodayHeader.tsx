import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, formatDayHeading, formatHeaderSubDate } from '../../utils/date';
import { MiniCalendarPopover } from './MiniCalendarPopover';

interface TodayHeaderProps {
  selectedDate: string;
  todayKey: string;
  weekStartsOnMonday: boolean;
  onSelectDate: (date: string) => void;
}

export function TodayHeader({
  selectedDate,
  todayKey,
  weekStartsOnMonday,
  onSelectDate,
}: TodayHeaderProps) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const pickerContainerRef = useRef<HTMLDivElement | null>(null);
  const isToday = selectedDate === todayKey;

  useEffect(() => {
    if (!calendarOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        pickerContainerRef.current &&
        !pickerContainerRef.current.contains(event.target as Node)
      ) {
        setCalendarOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [calendarOpen]);

  return (
    <header className="flex items-center justify-between gap-2 sm:gap-3 min-h-[85px] sm:min-h-[66px] pb-5 border-b border-hairline">
      <div
        ref={pickerContainerRef}
        className="relative flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-baseline gap-0.5 sm:gap-2.5 min-w-0"
      >
        <h1 className="font-serif text-2xl sm:text-4xl font-normal tracking-tight text-ink leading-tight truncate max-w-full">
          {formatDayHeading(selectedDate, todayKey)}
        </h1>

        <button
          type="button"
          onClick={() => setCalendarOpen((prev) => !prev)}
          aria-expanded={calendarOpen}
          aria-haspopup="dialog"
          aria-label="Open calendar date picker"
          className="inline-flex items-center gap-1 px-2 py-1.5 sm:py-1 -mx-2 sm:-mx-1 rounded-lg text-sm text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
        >
          <span>{formatHeaderSubDate(selectedDate, todayKey)}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${calendarOpen ? 'rotate-180' : ''}`}
            strokeWidth={1.85}
          />
        </button>

        {calendarOpen && (
          <MiniCalendarPopover
            selectedDate={selectedDate}
            todayKey={todayKey}
            weekStartsOnMonday={weekStartsOnMonday}
            onSelectDate={onSelectDate}
            onClose={() => setCalendarOpen(false)}
          />
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {!isToday && (
          <button
            type="button"
            onClick={() => onSelectDate(todayKey)}
            className="px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium text-accent hover:text-accent-hover hover:bg-accent-soft/60 transition-colors cursor-pointer mr-0.5 sm:mr-1 whitespace-nowrap"
          >
            <span className="sm:hidden">Today</span>
            <span className="hidden sm:inline">Back to today</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onSelectDate(addDays(selectedDate, -1))}
          aria-label="Previous day"
          className="inline-flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={1.85} />
        </button>

        <button
          type="button"
          onClick={() => onSelectDate(addDays(selectedDate, 1))}
          aria-label="Next day"
          className="inline-flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={1.85} />
        </button>
      </div>
    </header>
  );
}
