import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatMonthYear, getMonthCalendarDays, parseDateKey } from '../../utils/date';

const WEEKDAYS_MON = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const WEEKDAYS_SUN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

interface MiniCalendarPopoverProps {
  selectedDate: string;
  todayKey: string;
  weekStartsOnMonday: boolean;
  onSelectDate: (date: string) => void;
  onClose: () => void;
  inline?: boolean;
  minDate?: string;
}

export function MiniCalendarPopover({
  selectedDate,
  todayKey,
  weekStartsOnMonday,
  onSelectDate,
  onClose,
  inline = false,
  minDate,
}: MiniCalendarPopoverProps) {
  const initial = parseDateKey(selectedDate || todayKey);
  const [view, setView] = useState<{ year: number; monthIndex: number }>({
    year: initial.getFullYear(),
    monthIndex: initial.getMonth(),
  });

  useEffect(() => {
    const parsed = parseDateKey(selectedDate || todayKey);
    setView({
      year: parsed.getFullYear(),
      monthIndex: parsed.getMonth(),
    });
  }, [selectedDate, todayKey]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const weekdays = weekStartsOnMonday ? WEEKDAYS_MON : WEEKDAYS_SUN;
  const days = useMemo(
    () => getMonthCalendarDays(view.year, view.monthIndex, weekStartsOnMonday),
    [view.year, view.monthIndex, weekStartsOnMonday],
  );

  const shiftMonth = (delta: number) => {
    setView((prev) => {
      const next = new Date(prev.year, prev.monthIndex + delta, 1);
      return { year: next.getFullYear(), monthIndex: next.getMonth() };
    });
  };

  return (
    <div
      role="dialog"
      aria-label="Choose date"
      className={
        inline
          ? 'mt-2 w-full rounded-2xl border border-hairline bg-canvas p-3'
          : 'absolute left-0 top-full mt-2 z-40 w-72 rounded-2xl border border-hairline bg-surface p-3.5 shadow-lg'
      }
    >
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          aria-label="Previous month"
          className="inline-flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={1.85} />
        </button>

        <span className="text-xs font-medium text-ink">
          {formatMonthYear(view.year, view.monthIndex)}
        </span>

        <button
          type="button"
          onClick={() => shiftMonth(1)}
          aria-label="Next month"
          className="inline-flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={1.85} />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-0.5 mb-1">
        {weekdays.map((label) => (
          <span
            key={label}
            className="text-center text-[11px] font-medium text-ink-muted py-1"
          >
            {label}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5">
        {days.map((day) => {
          const isSelected = day.dateKey === selectedDate;
          const isToday = day.dateKey === todayKey;
          const isDisabled = Boolean(minDate && day.dateKey < minDate);

          return (
            <button
              key={day.dateKey}
              type="button"
              disabled={isDisabled}
              onClick={() => {
                onSelectDate(day.dateKey);
                onClose();
              }}
              aria-current={isSelected ? 'date' : undefined}
              className={`h-9 sm:h-8 w-full rounded-lg text-xs tabular-nums transition-colors ${
                isDisabled
                  ? 'text-ink-muted/30 cursor-not-allowed'
                  : isSelected
                    ? 'bg-accent-solid text-accent-on-solid font-medium cursor-pointer'
                    : isToday
                      ? 'text-accent font-semibold ring-1 ring-accent/40 hover:bg-accent-soft/60 cursor-pointer'
                      : day.inCurrentMonth
                        ? 'text-ink hover:bg-surface-subtle cursor-pointer'
                        : 'text-ink-muted/50 hover:bg-surface-subtle/60 cursor-pointer'
              }`}
            >
              {day.dayNumber}
            </button>
          );
        })}
      </div>

      <div className="mt-2.5 pt-2 border-t border-hairline flex justify-end">
        <button
          type="button"
          onClick={() => {
            onSelectDate(todayKey);
            onClose();
          }}
          className="text-xs font-medium text-accent hover:text-accent-hover transition-colors cursor-pointer px-1.5 py-0.5 rounded-md hover:bg-accent-soft/50"
        >
          Today
        </button>
      </div>
    </div>
  );
}
