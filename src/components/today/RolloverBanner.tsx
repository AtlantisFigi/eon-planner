import { useState } from 'react';
import { Check } from 'lucide-react';
import type { Task } from '../../types/planner';
import { formatShortDate } from '../../utils/date';

interface RolloverBannerProps {
  overdueTasks: Task[];
  todayKey: string;
  onMoveAllToToday: (taskIds: string[]) => Promise<void>;
  onMoveSingleToToday: (taskId: string) => Promise<void>;
  onToggleCompleted: (taskId: string) => Promise<void>;
}

export function RolloverBanner({
  overdueTasks,
  todayKey,
  onMoveAllToToday,
  onMoveSingleToToday,
  onToggleCompleted,
}: RolloverBannerProps) {
  const [expanded, setExpanded] = useState(false);

  if (overdueTasks.length === 0) return null;

  const referenceYear = Number(todayKey.slice(0, 4));
  const count = overdueTasks.length;

  return (
    <section
      aria-label="Unfinished tasks from earlier days"
      className="mb-5 rounded-xl border border-accent/20 bg-accent-soft/45 px-3.5 py-3 sm:py-2.5 transition-colors"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs">
        <div className="flex items-center gap-2 text-ink">
          <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" />
          <span>
            {count === 1
              ? '1 unfinished task from earlier'
              : `${count} unfinished tasks from earlier`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center justify-center min-h-[34px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg border border-hairline bg-surface/80 text-ink-secondary hover:text-ink hover:bg-surface transition-colors cursor-pointer"
          >
            {expanded ? 'Hide' : 'Review'}
          </button>

          <button
            type="button"
            onClick={() => void onMoveAllToToday(overdueTasks.map((task) => task.id))}
            className="inline-flex items-center justify-center min-h-[34px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg bg-accent-solid text-accent-on-solid font-medium hover:bg-accent-solid-hover transition-colors cursor-pointer"
          >
            Move to today
          </button>
        </div>
      </div>

      {expanded && (
        <ul className="mt-3 pt-2.5 border-t border-hairline/70 space-y-1">
          {overdueTasks.map((task) => (
            <li key={task.id} className="flex items-center justify-between gap-3 py-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={false}
                  onClick={() => void onToggleCompleted(task.id)}
                  aria-label={`Mark "${task.title}" as completed`}
                  className="-m-2 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full cursor-pointer group/check"
                >
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-hairline-strong text-transparent group-hover/check:border-accent group-hover/check:text-accent/60 transition-colors">
                    <Check className="h-2.5 w-2.5" strokeWidth={2.25} />
                  </span>
                </button>

                <span className="text-sm text-ink truncate">{task.title}</span>

                <span className="text-[11px] text-ink-muted shrink-0">
                  {formatShortDate(task.date, referenceYear)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void onMoveSingleToToday(task.id)}
                className="shrink-0 px-2.5 py-1.5 sm:py-1 rounded-lg text-xs font-medium text-accent hover:text-accent-hover hover:bg-accent-soft/60 transition-colors cursor-pointer"
              >
                Move
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
