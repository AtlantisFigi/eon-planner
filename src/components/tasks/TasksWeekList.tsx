import { useState, type DragEvent, type FormEvent } from 'react';
import { Check, Plus, Repeat, Trash2 } from 'lucide-react';
import type { Task } from '../../types/planner';
import { formatShortDate, formatWeekdayLong } from '../../utils/date';
import { getTodosForDate, isTaskCompletedOnDate } from '../../utils/recurrence';

const WEEK_TASK_DRAG_KEY = 'application/x-eon-week-task';

interface DragPayload {
  id: string;
  fromDate: string;
}

interface TasksWeekListProps {
  weekDates: string[];
  todayKey: string;
  tasks: Task[];
  onSelectDay: (dateKey: string) => void;
  onAddTask: (dateKey: string, title: string) => Promise<void>;
  onToggleCompleted: (taskId: string, occurrenceDate: string) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onEditTask: (task: Task, occurrenceDate: string) => void;
  onMoveTaskToDate: (taskId: string, targetDate: string) => Promise<void>;
  onReorderTasks: (dateKey: string, orderedTaskIds: string[]) => Promise<void>;
}

interface DayQuickAddProps {
  dateKey: string;
  todayKey: string;
  onAdd: (dateKey: string, title: string) => Promise<void>;
}

function DayQuickAdd({ dateKey, todayKey, onAdd }: DayQuickAddProps) {
  const [title, setTitle] = useState('');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    await onAdd(dateKey, trimmed);
    setTitle('');
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="flex items-center gap-3 py-2 px-2 -mx-2"
    >
      <Plus className="h-3.5 w-3.5 text-ink-muted shrink-0" strokeWidth={1.85} />
      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={dateKey === todayKey ? 'Add a task for today...' : 'Add a task...'}
        aria-label={`Add a task for ${formatShortDate(dateKey)}`}
        className="flex-1 min-w-0 bg-transparent text-sm text-ink placeholder:text-ink-muted/75 focus:outline-none"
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
  );
}

function parseDragPayload(event: DragEvent<HTMLElement>): DragPayload | null {
  try {
    const raw = event.dataTransfer.getData(WEEK_TASK_DRAG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DragPayload;
    if (typeof parsed?.id === 'string' && typeof parsed?.fromDate === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function TasksWeekList({
  weekDates,
  todayKey,
  tasks,
  onSelectDay,
  onAddTask,
  onToggleCompleted,
  onDeleteTask,
  onEditTask,
  onMoveTaskToDate,
  onReorderTasks,
}: TasksWeekListProps) {
  const [dragged, setDragged] = useState<DragPayload | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    dateKey: string;
    taskId: string;
    edge: 'top' | 'bottom';
  } | null>(null);

  const resetDragState = () => {
    setDragged(null);
    setDragOverDate(null);
    setDropIndicator(null);
  };

  const handleTaskDragStart = (
    event: DragEvent<HTMLLIElement>,
    task: Task,
    dateKey: string,
  ) => {
    if (task.recurrence) {
      event.preventDefault();
      return;
    }
    const payload: DragPayload = { id: task.id, fromDate: dateKey };
    setDragged(payload);
    event.dataTransfer.setData(WEEK_TASK_DRAG_KEY, JSON.stringify(payload));
    event.dataTransfer.setData('text/plain', task.id);
    event.dataTransfer.effectAllowed = 'move';
  };

  const handleDayDragOver = (event: DragEvent<HTMLElement>, dateKey: string) => {
    if (!dragged && !event.dataTransfer.types.includes(WEEK_TASK_DRAG_KEY)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dragOverDate !== dateKey) {
      setDragOverDate(dateKey);
    }
  };

  const handleDayDrop = (event: DragEvent<HTMLElement>, targetDate: string) => {
    event.preventDefault();
    const payload = dragged ?? parseDragPayload(event);
    resetDragState();
    if (!payload) return;
    if (payload.fromDate !== targetDate) {
      void onMoveTaskToDate(payload.id, targetDate);
    }
  };

  const handleRowDragOver = (
    event: DragEvent<HTMLLIElement>,
    dateKey: string,
    targetId: string,
  ) => {
    if (!dragged) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';

    if (dragged.fromDate !== dateKey) {
      setDragOverDate(dateKey);
      setDropIndicator(null);
      return;
    }

    if (dragged.id === targetId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const edge: 'top' | 'bottom' =
      event.clientY < rect.top + rect.height / 2 ? 'top' : 'bottom';
    setDropIndicator((prev) =>
      prev && prev.dateKey === dateKey && prev.taskId === targetId && prev.edge === edge
        ? prev
        : { dateKey, taskId: targetId, edge },
    );
  };

  const handleRowDrop = (
    event: DragEvent<HTMLLIElement>,
    dateKey: string,
    targetId: string,
    dayTasks: Task[],
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const payload = dragged ?? parseDragPayload(event);
    const indicator = dropIndicator;
    resetDragState();
    if (!payload) return;

    if (payload.fromDate !== dateKey) {
      void onMoveTaskToDate(payload.id, dateKey);
      return;
    }

    if (payload.id === targetId) return;
    const currentIds = dayTasks.map((t) => t.id);
    const withoutSource = currentIds.filter((id) => id !== payload.id);
    const targetIndex = withoutSource.indexOf(targetId);
    if (targetIndex === -1) return;

    const insertIndex = indicator?.edge === 'bottom' ? targetIndex + 1 : targetIndex;
    withoutSource.splice(insertIndex, 0, payload.id);
    void onReorderTasks(dateKey, withoutSource);
  };

  return (
    <div className="divide-y divide-hairline/70">
      {weekDates.map((dateKey) => {
        const dayTasks = getTodosForDate(tasks, dateKey);
        const openCount = dayTasks.filter((t) => !isTaskCompletedOnDate(t, dateKey)).length;
        const isToday = dateKey === todayKey;
        const isDropTarget = dragOverDate === dateKey && dragged?.fromDate !== dateKey;

        return (
          <section
            key={dateKey}
            onDragOver={(e) => handleDayDragOver(e, dateKey)}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                if (dragOverDate === dateKey) setDragOverDate(null);
              }
            }}
            onDrop={(e) => handleDayDrop(e, dateKey)}
            className={`py-4 first:pt-1 transition-colors rounded-xl ${
              isDropTarget ? 'bg-accent-soft/25 px-3 -mx-3' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <button
                type="button"
                onClick={() => onSelectDay(dateKey)}
                className="inline-flex items-center gap-2 text-left group cursor-pointer"
              >
                {isToday && <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" />}
                <span
                  className={`text-sm font-medium transition-colors ${
                    isToday
                      ? 'text-accent'
                      : 'text-ink group-hover:text-accent'
                  }`}
                >
                  {isToday ? 'Today' : formatWeekdayLong(dateKey)}
                </span>
                <span className="text-xs text-ink-muted">{formatShortDate(dateKey)}</span>
              </button>

              {openCount > 0 && (
                <span className="text-[11px] tabular-nums text-ink-muted">
                  {openCount} {openCount === 1 ? 'task' : 'tasks'}
                </span>
              )}
            </div>

            {dayTasks.length > 0 && (
              <ul className="divide-y divide-hairline/35">
                {dayTasks.map((task) => {
                  const isCompleted = isTaskCompletedOnDate(task, dateKey);
                  const isDragging = dragged?.id === task.id && dragged.fromDate === dateKey;
                  const showTopLine =
                    dropIndicator?.dateKey === dateKey &&
                    dropIndicator.taskId === task.id &&
                    dropIndicator.edge === 'top';
                  const showBottomLine =
                    dropIndicator?.dateKey === dateKey &&
                    dropIndicator.taskId === task.id &&
                    dropIndicator.edge === 'bottom';

                  return (
                    <li
                      key={`${dateKey}-${task.id}`}
                      draggable={!task.recurrence}
                      onDragStart={(e) => handleTaskDragStart(e, task, dateKey)}
                      onDragOver={(e) => handleRowDragOver(e, dateKey, task.id)}
                      onDrop={(e) => handleRowDrop(e, dateKey, task.id, dayTasks)}
                      onDragEnd={resetDragState}
                      className={`relative group flex items-start gap-3 py-2 px-2 -mx-2 rounded-lg hover:bg-surface-subtle/55 transition-colors ${
                        !task.recurrence ? 'cursor-grab active:cursor-grabbing' : ''
                      } ${isDragging ? 'opacity-40' : ''}`}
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
                        onClick={() => void onToggleCompleted(task.id, dateKey)}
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
                        onClick={() => onEditTask(task, dateKey)}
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
                        title={task.recurrence ? 'Delete series' : 'Delete'}
                        className="hidden sm:inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted/70 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-surface transition-all cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <DayQuickAdd dateKey={dateKey} todayKey={todayKey} onAdd={onAddTask} />
          </section>
        );
      })}
    </div>
  );
}
