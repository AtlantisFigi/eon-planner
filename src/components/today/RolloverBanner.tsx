import { useState } from 'react';
import { ArrowRight, Check, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { getCategoryPalette } from '../../theme/categories';
import type { Category, Task } from '../../types/planner';
import { formatShortDate } from '../../utils/date';

interface RolloverBannerProps {
  overdueTasks: Task[];
  categories: Category[];
  todayKey: string;
  onMoveAllToToday: (taskIds: string[]) => Promise<void>;
  onMoveSingleToToday: (taskId: string) => Promise<void>;
  onToggleCompleted: (taskId: string) => Promise<void>;
}

export function RolloverBanner({
  overdueTasks,
  categories,
  todayKey,
  onMoveAllToToday,
  onMoveSingleToToday,
  onToggleCompleted,
}: RolloverBannerProps) {
  const [expanded, setExpanded] = useState(false);

  if (overdueTasks.length === 0) return null;

  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  const referenceYear = Number(todayKey.slice(0, 4));
  const count = overdueTasks.length;

  return (
    <section
      aria-label="Unfinished tasks from earlier days"
      className="rounded-2xl border border-hairline bg-accent-soft/45 p-4 transition-colors"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-surface border border-hairline text-accent">
            <RotateCcw className="h-4 w-4" strokeWidth={1.85} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink">
              {count === 1
                ? '1 unfinished task from earlier days'
                : `${count} unfinished tasks from earlier days`}
            </p>
            <p className="text-xs text-ink-secondary">
              Bring unfinished tasks forward to today without losing their notes or category.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-hairline bg-surface text-xs font-medium text-ink-secondary hover:text-ink transition-colors cursor-pointer"
          >
            <span>{expanded ? 'Hide' : 'Review'}</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => void onMoveAllToToday(overdueTasks.map((task) => task.id))}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-accent text-white text-xs font-medium hover:bg-accent-hover transition-colors cursor-pointer"
          >
            <span>Move all to Today</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {expanded && (
        <ul className="mt-3 pt-3 border-t border-hairline space-y-1.5">
          {overdueTasks.map((task) => {
            const category = task.categoryId ? categoryMap.get(task.categoryId) : undefined;
            const palette = category ? getCategoryPalette(category.color) : null;

            return (
              <li
                key={task.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-surface px-3 py-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => void onToggleCompleted(task.id)}
                    aria-label={`Mark "${task.title}" as completed`}
                    className="inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border border-hairline-strong text-transparent hover:border-accent hover:text-accent/60 transition-colors cursor-pointer"
                  >
                    <Check className="h-3 w-3" strokeWidth={2.25} />
                  </button>

                  {palette && (
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${palette.dot}`}
                      title={category?.name}
                    />
                  )}

                  <span className="text-sm text-ink truncate">{task.title}</span>

                  {task.date && (
                    <span className="text-[11px] text-ink-muted shrink-0">
                      {formatShortDate(task.date, referenceYear)}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void onMoveSingleToToday(task.id)}
                  className="shrink-0 px-2.5 py-1 rounded-lg border border-hairline bg-surface-subtle text-xs font-medium text-ink-secondary hover:text-accent hover:border-accent/40 transition-colors cursor-pointer"
                >
                  Move
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
