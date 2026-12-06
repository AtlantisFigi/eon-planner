import { useState, type DragEvent, type FormEvent } from 'react';
import { Check, Plus, Repeat, Trash2 } from 'lucide-react';
import type { Task } from '../../types/planner';
import { isTaskCompletedOnDate, sortPriorityTasks } from '../../utils/recurrence';

const DRAG_DATA_KEY = 'application/x-eon-todo-reorder';

interface DailyTodoListProps {
  selectedDate: string;
  todayKey: string;
  tasks: Task[];
  onAddTask: (title: string) => Promise<void>;
  onToggleCompleted: (taskId: string) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onReorderTasks: (orderedTaskIds: string[]) => Promise<void>;
  onEditTask: (task: Task) => void;
}

export function DailyTodoList({
  selectedDate,
  todayKey,
  tasks,
  onAddTask,
  onToggleCompleted,
  onDeleteTask,
  onReorderTasks,
  onEditTask,
}: DailyTodoListProps) {
  const [title, setTitle] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    id: string;
    edge: 'top' | 'bottom';
  } | null>(null);

  const orderedTasks = sortPriorityTasks(tasks);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    await onAddTask(trimmed);
    setTitle('');
  };

  const handleDragStart = (event: DragEvent<HTMLLIElement>, taskId: string) => {
    setDraggedId(taskId);
    event.dataTransfer.setData(DRAG_DATA_KEY, taskId);
    event.dataTransfer.setData('text/plain', taskId);
    event.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (event: DragEvent<HTMLLIElement>, targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';

    const rect = event.currentTarget.getBoundingClientRect();
    const edge: 'top' | 'bottom' =
      event.clientY < rect.top + rect.height / 2 ? 'top' : 'bottom';

    setDropIndicator((prev) =>
      prev && prev.id === targetId && prev.edge === edge ? prev : { id: targetId, edge },
    );
  };

  const handleDrop = (event: DragEvent<HTMLLIElement>, targetId: string) => {
    event.preventDefault();
    const sourceId = draggedId || event.dataTransfer.getData(DRAG_DATA_KEY);
    const indicator = dropIndicator;
    setDraggedId(null);
    setDropIndicator(null);

    if (!sourceId || sourceId === targetId) return;

    const currentIds = orderedTasks.map((task) => task.id);
    const withoutSource = currentIds.filter((id) => id !== sourceId);
    const targetIndex = withoutSource.indexOf(targetId);
    if (targetIndex === -1) return;

    const insertIndex = indicator?.edge === 'bottom' ? targetIndex + 1 : targetIndex;
    withoutSource.splice(insertIndex, 0, sourceId);

    void onReorderTasks(withoutSource);
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDropIndicator(null);
  };

  return (
    <section aria-label="Priority to-do list" className="space-y-1">
      {orderedTasks.length > 0 && (
        <ul className="divide-y divide-hairline/40">
          {orderedTasks.map((task) => {
            const isCompleted = isTaskCompletedOnDate(task, selectedDate);
            const isDragging = draggedId === task.id;
            const showTopLine = dropIndicator?.id === task.id && dropIndicator.edge === 'top';
            const showBottomLine =
              dropIndicator?.id === task.id && dropIndicator.edge === 'bottom';

            return (
              <li
                key={task.id}
                draggable
                onDragStart={(e) => handleDragStart(e, task.id)}
                onDragOver={(e) => handleDragOver(e, task.id)}
                onDrop={(e) => handleDrop(e, task.id)}
                onDragEnd={handleDragEnd}
                className={`relative group flex items-start gap-3 py-2.5 px-2 -mx-2 rounded-lg hover:bg-surface-subtle/55 transition-colors cursor-grab active:cursor-grabbing ${
                  isDragging ? 'opacity-40' : ''
                }`}
              >
                {showTopLine && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-[1px] inset-x-2 h-0.5 rounded-full bg-accent z-10"
                  />
                )}
                {showBottomLine && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-[1px] inset-x-2 h-0.5 rounded-full bg-accent z-10"
                  />
                )}

                <button
                  type="button"
                  onClick={() => void onToggleCompleted(task.id)}
                  aria-label={
                    isCompleted
                      ? `Mark "${task.title}" as incomplete`
                      : `Mark "${task.title}" as completed`
                  }
                  className={`mt-0.5 inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                    isCompleted
                      ? 'bg-ink-muted/25 border-ink-muted/20 text-ink-muted'
                      : 'border-hairline-strong text-transparent hover:border-accent'
                  }`}
                >
                  <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                </button>

                <button
                  type="button"
                  onClick={() => onEditTask(task)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`block text-[15px] leading-snug break-words transition-colors ${
                        isCompleted ? 'line-through text-ink-muted' : 'text-ink'
                      }`}
                    >
                      {task.title}
                    </span>
                    {task.recurrence && (
                      <Repeat
                        className="h-3 w-3 shrink-0 text-ink-muted"
                        strokeWidth={1.85}
                        aria-label="Recurring task"
                      />
                    )}
                  </span>
                  {task.notes && (
                    <span
                      className={`mt-0.5 block text-xs line-clamp-1 ${
                        isCompleted ? 'text-ink-muted/70' : 'text-ink-muted'
                      }`}
                    >
                      {task.notes}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void onDeleteTask(task.id);
                  }}
                  aria-label={`Delete "${task.title}"`}
                  title="Delete"
                  className="hidden sm:inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted/70 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-surface transition-all cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex items-center gap-3 py-2.5 px-2 -mx-2"
      >
        <Plus className="h-4 w-4 text-ink-muted shrink-0" strokeWidth={1.85} />
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={selectedDate === todayKey ? 'Add a task...' : 'Add a task for this day...'}
          aria-label="New task title"
          className="flex-1 min-w-0 bg-transparent text-[15px] text-ink placeholder:text-ink-muted/80 focus:outline-none"
        />
        {title.trim() !== '' && (
          <button
            type="submit"
            className="text-xs font-medium text-accent hover:text-accent-hover transition-colors cursor-pointer shrink-0"
          >
            Add
          </button>
        )}
      </form>
    </section>
  );
}
