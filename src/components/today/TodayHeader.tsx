import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, PanelRight } from 'lucide-react';
import { addDays, formatDayHeading, formatHeaderSubDate } from '../../utils/date';
import { MiniCalendarPopover } from './MiniCalendarPopover';

interface TodayHeaderProps {
  selectedDate: string;
  todayKey: string;
  weekStartsOnMonday: boolean;
  showTimeline: boolean;
  onSelectDate: (date: string) => void;
  onToggleTimeline: () => Promise<void>;
}

export function TodayHeader({
  selectedDate,
  todayKey,
  weekStartsOnMonday,
  showTimeline,
  onSelectDate,
  onToggleTimeline,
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
    <header className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-hairline">
      <div ref={pickerContainerRef} className="relative flex flex-wrap items-baseline gap-2.5 min-w-0">
        <h1 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight text-ink">
          {formatDayHeading(selectedDate, todayKey)}
        </h1>

        <button
          type="button"
          onClick={() => setCalendarOpen((prev) => !prev)}
          aria-expanded={calendarOpen}
          aria-haspopup="dialog"
          aria-label="Open calendar date picker"
          className="inline-flex items-center gap-1 px-2 py-1 -mx-1 rounded-lg text-sm text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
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
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-accent hover:text-accent-hover hover:bg-accent-soft/60 transition-colors cursor-pointer mr-1"
          >
            Back to today
          </button>
        )}

        <button
          type="button"
          onClick={() => onSelectDate(addDays(selectedDate, -1))}
          aria-label="Previous day"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={1.85} />
        </button>

        <button
          type="button"
          onClick={() => onSelectDate(addDays(selectedDate, 1))}
          aria-label="Next day"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={1.85} />
        </button>

        <span className="hidden lg:block h-4 w-px bg-hairline mx-1.5" aria-hidden="true" />

        <button
          type="button"
          onClick={() => void onToggleTimeline()}
          aria-pressed={showTimeline}
          className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
            showTimeline
              ? 'bg-surface-subtle text-ink'
              : 'text-ink-muted hover:text-ink hover:bg-surface-subtle/60'
          }`}
        >
          <PanelRight className="h-3.5 w-3.5" strokeWidth={1.85} />
          <span>Schedule</span>
        </button>
      </div>
    </header>
  );
}
