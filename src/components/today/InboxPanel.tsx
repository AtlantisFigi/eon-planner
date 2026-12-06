import { useState, type FormEvent } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Inbox,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { getCategoryPalette } from '../../theme/categories';
import type { Category, Task } from '../../types/planner';
import { formatShortDate } from '../../utils/date';

interface InboxPanelProps {
  selectedDate: string;
  todayKey: string;
  tasks: Task[];
  categories: Category[];
  onAddInboxTask: (title: string, categoryId?: string) => Promise<void>;
  onMoveToDate: (taskId: string, date: string) => Promise<void>;
  onToggleCompleted: (taskId: string) => Promise<void>;
  onEditTask: (task: Task) => void;
  onDeleteTask: (taskId: string) => Promise<void>;
}

export function InboxPanel({
  selectedDate,
  todayKey,
  tasks,
  categories,
  onAddInboxTask,
  onMoveToDate,
  onToggleCompleted,
  onEditTask,
  onDeleteTask,
}: InboxPanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [title, setTitle] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');

  const categoryMap = new Map(categories.map((category) => [category.id, category]));
  const activeTasks = tasks.filter((task) => !task.completed);
  const completedTasks = tasks.filter((task) => task.completed);
  const referenceYear = Number(todayKey.slice(0, 4));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    await onAddInboxTask(trimmed, selectedCategoryId || undefined);
    setTitle('');
  };

  const renderInboxRow = (task: Task) => {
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
        className={`group flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 rounded-xl border px-3 py-2 transition-colors ${
          task.completed
            ? 'border-hairline/70 bg-surface-subtle/50 opacity-70'
            : 'border-hairline bg-canvas/55 hover:bg-surface-subtle/70'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className="hidden sm:inline-flex text-ink-muted/60 group-hover:text-ink-muted cursor-grab active:cursor-grabbing shrink-0"
            title="Drag onto timeline to schedule"
            aria-hidden="true"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </span>

          <button
            type="button"
            onClick={() => void onToggleCompleted(task.id)}
            aria-label={
              task.completed ? `Mark "${task.title}" as incomplete` : `Mark "${task.title}" as completed`
            }
            className={`inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
              task.completed
                ? 'bg-accent border-accent text-white'
                : 'border-hairline-strong bg-surface text-transparent hover:border-accent'
            }`}
          >
            <Check className="h-3 w-3" strokeWidth={2.4} />
          </button>

          <button
            type="button"
            onClick={() => onEditTask(task)}
            className={`text-left text-sm truncate cursor-pointer ${
              task.completed ? 'line-through text-ink-muted' : 'text-ink'
            }`}
          >
            {task.title}
          </button>

          {palette && category && (
            <span
              className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border shrink-0 ${palette.bg} ${palette.text} ${palette.border}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${palette.dot}`} />
              <span>{category.name}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 ml-auto">
          <button
            type="button"
            onClick={() => void onMoveToDate(task.id, todayKey)}
            title="Move to Today"
            className="px-2.5 py-1 rounded-lg border border-hairline bg-surface text-[11px] font-medium text-ink-secondary hover:text-accent hover:border-accent/40 transition-colors cursor-pointer"
          >
            Today
          </button>

          {selectedDate !== todayKey && (
            <button
              type="button"
              onClick={() => void onMoveToDate(task.id, selectedDate)}
              title={`Move to ${formatShortDate(selectedDate, referenceYear)}`}
              className="px-2.5 py-1 rounded-lg border border-hairline bg-surface text-[11px] font-medium text-ink-secondary hover:text-accent hover:border-accent/40 transition-colors cursor-pointer"
            >
              {formatShortDate(selectedDate, referenceYear)}
            </button>
          )}

          <label
            title="Move to any date"
            className="relative inline-flex h-7 w-7 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:text-ink transition-colors cursor-pointer"
          >
            <Calendar className="h-3.5 w-3.5 pointer-events-none" />
            <input
              type="date"
              aria-label={`Schedule "${task.title}" on a date`}
              onChange={(e) => {
                if (e.target.value) {
                  void onMoveToDate(task.id, e.target.value);
                }
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </label>

          <button
            type="button"
            onClick={() => onEditTask(task)}
            aria-label={`Edit "${task.title}"`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void onDeleteTask(task.id)}
            aria-label={`Delete "${task.title}"`}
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
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          aria-expanded={!collapsed}
          className="flex items-center gap-2 text-left cursor-pointer group"
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4 text-ink-muted group-hover:text-ink" />
          ) : (
            <ChevronDown className="h-4 w-4 text-ink-muted group-hover:text-ink" />
          )}
          <Inbox className="h-4 w-4 text-accent" strokeWidth={1.85} />
          <h2 className="text-base font-medium text-ink">Inbox / Someday</h2>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-subtle text-ink-secondary border border-hairline">
            {activeTasks.length}
          </span>
        </button>

        <span className="text-[11px] text-ink-muted">Undated ideas</span>
      </div>

      {!collapsed && (
        <div className="space-y-3.5">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Capture an undated task..."
                aria-label="Capture an undated task"
                className="flex-1 min-w-0 rounded-xl border border-hairline bg-canvas px-3.5 py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent"
              />
              <button
                type="submit"
                disabled={!title.trim()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-hairline bg-surface-subtle text-xs font-medium text-ink hover:border-accent/40 hover:text-accent disabled:opacity-45 transition-colors cursor-pointer shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCategoryId('')}
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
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
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-all cursor-pointer ${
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
            <p className="text-xs text-ink-muted py-2">
              Keep someday tasks out of your head here, then move them to any date in one click.
            </p>
          ) : (
            <div className="space-y-2">
              {activeTasks.length > 0 && <ul className="space-y-1.5">{activeTasks.map(renderInboxRow)}</ul>}
              {completedTasks.length > 0 && (
                <ul className="space-y-1.5 pt-2 border-t border-hairline">
                  {completedTasks.map(renderInboxRow)}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
