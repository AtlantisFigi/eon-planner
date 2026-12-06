import { ChevronLeft, ChevronRight, PanelRight } from 'lucide-react';
import { addDays, formatCompactHeaderDate, formatDayHeading } from '../../utils/date';

interface TodayHeaderProps {
  selectedDate: string;
  todayKey: string;
  showTimeline: boolean;
  onSelectDate: (date: string) => void;
  onToggleTimeline: () => Promise<void>;
}

export function TodayHeader({
  selectedDate,
  todayKey,
  showTimeline,
  onSelectDate,
  onToggleTimeline,
}: TodayHeaderProps) {
  const isToday = selectedDate === todayKey;
  const referenceYear = Number(todayKey.slice(0, 4));

  return (
    <header className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-hairline">
      <div className="flex flex-wrap items-baseline gap-3 min-w-0">
        <h1 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight text-ink">
          {formatDayHeading(selectedDate, todayKey)}
        </h1>

        <label
          title="Pick a date"
          className="relative inline-flex items-center text-sm text-ink-muted hover:text-ink transition-colors cursor-pointer"
        >
          <span>{formatCompactHeaderDate(selectedDate, referenceYear)}</span>
          <input
            type="date"
            aria-label="Jump to date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) {
                onSelectDate(e.target.value);
              }
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          />
        </label>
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

        <span className="h-4 w-px bg-hairline mx-1.5" aria-hidden="true" />

        <button
          type="button"
          onClick={() => void onToggleTimeline()}
          aria-pressed={showTimeline}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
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
