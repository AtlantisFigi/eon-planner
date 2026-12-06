import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, formatDayHeading, formatFullDate } from '../../utils/date';

interface TodayHeaderProps {
  selectedDate: string;
  todayKey: string;
  completedCount: number;
  totalCount: number;
  onSelectDate: (date: string) => void;
}

export function TodayHeader({
  selectedDate,
  todayKey,
  completedCount,
  totalCount,
  onSelectDate,
}: TodayHeaderProps) {
  const isToday = selectedDate === todayKey;
  const allDone = totalCount > 0 && completedCount === totalCount;

  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-6 border-b border-hairline">
      <div className="space-y-1.5 min-w-0">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
          {formatFullDate(selectedDate)}
        </p>
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight text-ink">
            {formatDayHeading(selectedDate, todayKey)}
          </h1>
          {totalCount > 0 && (
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                allDone
                  ? 'bg-[#EBF2EC] dark:bg-[#202E23] text-[#38593F] dark:text-[#A8CBB0] border-[#D4E4D7] dark:border-[#2F4334]'
                  : 'bg-surface-subtle text-ink-secondary border-hairline'
              }`}
            >
              {allDone ? 'All done' : `${completedCount} of ${totalCount} completed`}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        <div className="inline-flex items-center rounded-xl border border-hairline bg-surface p-0.5">
          <button
            type="button"
            onClick={() => onSelectDate(addDays(selectedDate, -1))}
            aria-label="Previous day"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.85} />
          </button>

          <button
            type="button"
            onClick={() => onSelectDate(todayKey)}
            className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              isToday
                ? 'bg-surface-subtle text-ink'
                : 'bg-accent-soft text-accent hover:text-accent-hover'
            }`}
          >
            Today
          </button>

          <button
            type="button"
            onClick={() => onSelectDate(addDays(selectedDate, 1))}
            aria-label="Next day"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={1.85} />
          </button>
        </div>

        <label className="relative inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-hairline bg-surface text-xs font-medium text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer">
          <Calendar className="h-3.5 w-3.5 text-ink-muted pointer-events-none" strokeWidth={1.85} />
          <span>Jump</span>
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
    </header>
  );
}
