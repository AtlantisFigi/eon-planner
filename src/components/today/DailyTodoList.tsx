import { useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { getCategoryPalette } from '../../theme/categories';
import type { Category, Task } from '../../types/planner';
import { formatDuration } from '../../utils/date';

interface DailyTodoListProps {
  selectedDate: string;
  todayKey: string;
  tasks: Task[];
  categories: Category[];
  onAddTask: (title: string, categoryId?: string) => Promise<void>;
  onToggleCompleted: (taskId: string) => Promise<void>;
  onEditTask: (task: Task) => void;
  onQuickTime: (task: Task) => void;
  onDeleteTask: (taskId: string) => Promise<void>;
}

export function DailyTodoList({
  selectedDate,
  todayKey,
  tasks,
  categories,
  onAddTask,
  onToggleCompleted,
  onEditTask,
  onQuickTime,
  onDeleteTask,
}: DailyTodoListProps) {
  const [title, setTitle] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [showCompleted, setShowCompleted] = useState(true);

  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  const activeTasks = tasks.filter((task) => !task.completed);
  const completedTasks = tasks.filter((task) => task.completed);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    await onAddTask(trimmed, selectedCategoryId || undefined);
    setTitle('');
  };

  const renderTaskRow = (task: Task) => {
    const category = task.categoryId ? categoryMap.get(task.categoryId) : undefined;
    const palette = category ? getCategoryPalette(category.color) : null;

    return (
      <li
        key={task.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('application/x-eon-task-id', task.id);
          e.dataTransfer.setData('text/plain', task.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        className={`group flex items-start gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${
          task.completed
            ? 'border-hairline/70 bg-surface-subtle/50 opacity-75'
            : 'border-hairline bg-canvas/55 hover:bg-surface-subtle/70'
        }`}
      >
        <span
          className="hidden sm:inline-flex mt-0.5 text-ink-muted/60 group-hover:text-ink-muted cursor-grab active:cursor-grabbing shrink-0"
          title="Drag onto timeline to timeblock"
          aria-hidden="true"
        >
          <GripVertical className="h-4 w-4" />
        </span>

        <button
          type="button"
          onClick={() => void onToggleCompleted(task.id)}
          aria-label={
            task.completed ? `Mark "${task.title}" as incomplete` : `Mark "${task.title}" as completed`
          }
          className={`mt-0.5 inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
            task.completed
              ? 'bg-accent border-accent text-white'
              : 'border-hairline-strong bg-surface text-transparent hover:border-accent'
          }`}
        >
          <Check className="h-3 w-3" strokeWidth={2.4} />
        </button>

        <div className="flex-1 min-w-0">
          <button
            type="button"
            onClick={() => onEditTask(task)}
            className={`text-left text-sm leading-snug break-words cursor-pointer ${
              task.completed ? 'line-through text-ink-muted' : 'text-ink'
            }`}
          >
            {task.title}
          </button>

          {task.notes && (
            <p className="mt-0.5 text-xs text-ink-muted line-clamp-1">{task.notes}</p>
          )}

          {(palette || task.startTime) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {palette && category && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${palette.bg} ${palette.text} ${palette.border}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${palette.dot}`} />
                  <span>{category.name}</span>
                </span>
              )}

              {task.startTime && (
                <button
                  type="button"
                  onClick={() => onQuickTime(task)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border border-hairline bg-surface text-ink-secondary hover:text-accent hover:border-accent/40 transition-colors cursor-pointer"
                >
                  <Clock className="h-3 w-3 text-accent" />
                  <span>
                    {task.startTime} · {formatDuration(task.durationMinutes ?? 60)}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={() => onQuickTime(task)}
            aria-label={`Timeblock "${task.title}"`}
            title="Timeblock"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-accent hover:bg-surface transition-colors cursor-pointer"
          >
            <Clock className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onEditTask(task)}
            aria-label={`Edit "${task.title}"`}
            title="Edit"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void onDeleteTask(task.id)}
            aria-label={`Delete "${task.title}"`}
            title="Delete"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-surface transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </li>
    );
  };

  return (
    <section className="rounded-2xl border border-hairline bg-surface p-5 space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-medium text-ink">To-Do</h2>
          <p className="text-xs text-ink-muted">
            {activeTasks.length === 0
              ? 'Nothing remaining on this day'
              : `${activeTasks.length} remaining`}
          </p>
        </div>
        <span className="hidden sm:inline text-[11px] text-ink-muted">
          Drag onto timeline to schedule
        </span>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2.5">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              selectedDate === todayKey ? 'Add a task for today...' : 'Add a task for this day...'
            }
            aria-label="New daily task title"
            className="flex-1 min-w-0 rounded-xl border border-hairline bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent"
          />
          <button
            type="submit"
            disabled={!title.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent text-white text-xs font-medium hover:bg-accent-hover disabled:opacity-45 transition-colors cursor-pointer shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
              selectedCategoryId === ''
                ? 'bg-surface-subtle text-ink border-hairline-strong'
                : 'bg-transparent text-ink-muted border-hairline hover:text-ink'
            }`}
          >
            No label
          </button>
          {categories.map((category) => {
            const palette = getCategoryPalette(category.color);
            const isSelected = selectedCategoryId === category.id;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() =>
                  setSelectedCategoryId((prev) => (prev === category.id ? '' : category.id))
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all cursor-pointer ${
                  palette.bg
                } ${palette.text} ${palette.border} ${
                  isSelected ? 'ring-2 ring-accent/45' : 'opacity-75 hover:opacity-100'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${palette.dot}`} />
                <span>{category.name}</span>
              </button>
            );
          })}
        </div>
      </form>

      {tasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-hairline bg-canvas/50 px-4 py-6 text-center">
          <p className="text-sm text-ink-secondary">A quiet slate for this day.</p>
          <p className="mt-1 text-xs text-ink-muted">
            Add a task above, move something from Inbox, or click a slot on the timeline.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {activeTasks.length > 0 && <ul className="space-y-2">{activeTasks.map(renderTaskRow)}</ul>}

          {completedTasks.length > 0 && (
            <div className="pt-3 border-t border-hairline">
              <button
                type="button"
                onClick={() => setShowCompleted((prev) => !prev)}
                className="flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors cursor-pointer"
              >
                {showCompleted ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
                <span>Completed ({completedTasks.length})</span>
              </button>

              {showCompleted && (
                <ul className="mt-2.5 space-y-2">{completedTasks.map(renderTaskRow)}</ul>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
