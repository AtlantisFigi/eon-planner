import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  CalendarClock,
  Pencil,
  SlidersHorizontal,
  Sun,
  Sunrise,
  Unlink,
} from 'lucide-react';
import type { Task } from '../../types/planner';
import { addDays, formatShortDate } from '../../utils/date';
import { MiniCalendarPopover } from '../today/MiniCalendarPopover';

interface TaskItemPopoverProps {
  anchorRect: DOMRect;
  todayKey: string;
  weekStartsOnMonday: boolean;
  dailyNoteDate?: string;
  linkedTask: Task | null;
  onSelectDate: (date: string) => void;
  onMoreOptions: () => void;
  onEditTask?: () => void;
  onGoToTask?: () => void;
  onUnlink?: () => void;
  onClose: () => void;
}

export function formatTaskPillDate(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) return 'Today';
  if (dateKey === addDays(todayKey, 1)) return 'Tomorrow';
  if (dateKey === addDays(todayKey, -1)) return 'Yesterday';
  return formatShortDate(dateKey);
}

export function TaskItemPopover({
  anchorRect,
  todayKey,
  weekStartsOnMonday,
  dailyNoteDate,
  linkedTask,
  onSelectDate,
  onMoreOptions,
  onEditTask,
  onGoToTask,
  onUnlink,
  onClose,
}: TaskItemPopoverProps) {
  const [pickingDate, setPickingDate] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const tomorrowKey = useMemo(() => addDays(todayKey, 1), [todayKey]);

  const showDailyNoteOption = Boolean(
    dailyNoteDate && dailyNoteDate !== todayKey && dailyNoteDate !== tomorrowKey,
  );

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (popoverRef.current && target && popoverRef.current.contains(target)) {
        return;
      }
      onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (pickingDate) {
          setPickingDate(false);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, pickingDate]);

  const style = useMemo(() => {
    const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 768;
    const popoverWidth = pickingDate ? 276 : 232;
    const estimatedHeight = pickingDate ? 310 : linkedTask ? 248 : 196;

    const preferredLeft = anchorRect.right - popoverWidth;
    const left = Math.max(
      12,
      Math.min(
        preferredLeft < 12 ? anchorRect.left : preferredLeft,
        viewportWidth - popoverWidth - 12,
      ),
    );
    const fitsBelow = anchorRect.bottom + 8 + estimatedHeight <= viewportHeight - 12;
    const top = fitsBelow
      ? anchorRect.bottom + 6
      : Math.max(12, anchorRect.top - estimatedHeight - 6);

    return {
      position: 'fixed' as const,
      top,
      left,
      width: popoverWidth,
    };
  }, [anchorRect, pickingDate, linkedTask]);

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={linkedTask ? 'Manage linked task' : 'Turn checkbox into task'}
      style={style}
      onMouseDown={(e) => e.stopPropagation()}
      className="z-50 rounded-xl border border-hairline bg-surface shadow-xl overflow-hidden"
    >
      {pickingDate ? (
        <div className="p-1.5">
          <MiniCalendarPopover
            inline
            selectedDate={linkedTask?.date ?? dailyNoteDate ?? todayKey}
            todayKey={todayKey}
            weekStartsOnMonday={weekStartsOnMonday}
            onSelectDate={(date) => {
              onSelectDate(date);
              onClose();
            }}
            onClose={() => setPickingDate(false)}
          />
        </div>
      ) : (
        <div className="py-1.5">
          <div className="px-3 pt-1 pb-1.5 flex items-center justify-between gap-2 border-b border-hairline/70">
            <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              {linkedTask ? 'Linked task' : 'Turn into task'}
            </span>
            {linkedTask && (
              <span className="text-[11px] font-medium text-accent truncate">
                {formatTaskPillDate(linkedTask.date, todayKey)}
              </span>
            )}
          </div>

          <div className="py-1 px-1">
            {linkedTask && (
              <p className="px-2 pt-0.5 pb-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                Reschedule
              </p>
            )}

            <button
              type="button"
              onClick={() => {
                onSelectDate(todayKey);
                onClose();
              }}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Sun className="h-3.5 w-3.5 text-accent" strokeWidth={1.85} />
                <span>Today</span>
              </span>
              <span className="text-[11px] text-ink-muted">{formatShortDate(todayKey)}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectDate(tomorrowKey);
                onClose();
              }}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Sunrise className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.85} />
                <span>Tomorrow</span>
              </span>
              <span className="text-[11px] text-ink-muted">{formatShortDate(tomorrowKey)}</span>
            </button>

            {showDailyNoteOption && dailyNoteDate && (
              <button
                type="button"
                onClick={() => {
                  onSelectDate(dailyNoteDate);
                  onClose();
                }}
                className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <CalendarClock className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.85} />
                  <span>Note&apos;s day</span>
                </span>
                <span className="text-[11px] text-ink-muted">{formatShortDate(dailyNoteDate)}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setPickingDate(true)}
              className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Calendar className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.85} />
                <span>Pick date…</span>
              </span>
            </button>
          </div>

          <div className="border-t border-hairline/70 pt-1 px-1">
            {linkedTask ? (
              <>
                {onEditTask && (
                  <button
                    type="button"
                    onClick={() => {
                      onEditTask();
                      onClose();
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.85} />
                    <span>Edit task</span>
                  </button>
                )}

                {onGoToTask && (
                  <button
                    type="button"
                    onClick={() => {
                      onGoToTask();
                      onClose();
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.85} />
                    <span>Go to Tasks</span>
                  </button>
                )}

                {onUnlink && (
                  <button
                    type="button"
                    onClick={() => {
                      onUnlink();
                      onClose();
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  >
                    <Unlink className="h-3.5 w-3.5" strokeWidth={1.85} />
                    <span>Unlink from Tasks</span>
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onMoreOptions();
                  onClose();
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.85} />
                <span>More options…</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
