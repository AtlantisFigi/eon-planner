import { useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Check, GripVertical, MoreHorizontal, Pencil, Plus, Repeat, StickyNote, Trash2 } from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import {
  createEdgeAutoScroller,
  findVerticalListDropTarget,
  isInteractiveTarget,
  startThresholdDrag,
  useSuppressClickAfterDrag,
} from '../../hooks/usePointerDrag';
import type { Task } from '../../types/planner';
import { formatShortDate, formatWeekdayLong, getNoteDisplayTitle } from '../../utils/date';
import { getTodosForDate, isTaskCompletedOnDate } from '../../utils/recurrence';

interface DragGhostState {
  id: string;
  fromDate: string;
  title: string;
  x: number;
  y: number;
  width: number;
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
      className="flex items-center gap-2.5 py-2 px-2 -mx-2"
    >
      <span className="inline-flex h-4.5 w-4.5 items-center justify-center shrink-0">
        <Plus className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.85} />
      </span>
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
  const { data, openNote } = usePlanner();
  const notesById = useMemo(
    () => new Map(data.keepNotes.map((n) => [n.id, n])),
    [data.keepNotes],
  );
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [dragGhost, setDragGhost] = useState<DragGhostState | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    dateKey: string;
    taskId: string;
    edge: 'top' | 'bottom';
  } | null>(null);

  const daySectionRefs = useRef<Map<string, HTMLElement>>(new Map());
  const taskRowRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const dragOverDateRef = useRef<string | null>(null);
  const dropIndicatorRef = useRef<{
    dateKey: string;
    taskId: string;
    edge: 'top' | 'bottom';
  } | null>(null);
  const activeCleanupRef = useRef<(() => void) | null>(null);
  const { markDragEnded, shouldSuppressClick } = useSuppressClickAfterDrag();

  const weekTodosByDate: Record<string, Task[]> = {};
  const weekTodoIdsByDate: Record<string, string[]> = {};
  for (const dateKey of weekDates) {
    const dayTodos = getTodosForDate(tasks, dateKey);
    weekTodosByDate[dateKey] = dayTodos;
    weekTodoIdsByDate[dateKey] = dayTodos.map((t) => t.id);
  }
  const weekTodoIdsRef = useRef<Record<string, string[]>>(weekTodoIdsByDate);
  weekTodoIdsRef.current = weekTodoIdsByDate;
  const weekDatesRef = useRef<string[]>(weekDates);
  weekDatesRef.current = weekDates;

  useEffect(() => {
    if (!openMenuKey) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-week-task-menu]')) return;
      setOpenMenuKey(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenuKey(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuKey]);

  useEffect(() => {
    return () => {
      activeCleanupRef.current?.();
      activeCleanupRef.current = null;
    };
  }, []);

  const findHoveredDay = (clientY: number): string | null => {
    for (const dateKey of weekDatesRef.current) {
      const section = daySectionRefs.current.get(dateKey);
      if (!section) continue;
      const rect = section.getBoundingClientRect();
      if (clientY >= rect.top && clientY <= rect.bottom) {
        return dateKey;
      }
    }
    return null;
  };

  const beginDragSession = (
    event: ReactPointerEvent<HTMLElement>,
    task: Task,
    fromDate: string,
    thresholdPx: number,
  ) => {
    if (task.recurrence) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;

    const rowEl = taskRowRefs.current.get(`${fromDate}::${task.id}`);
    const rowWidth = rowEl ? Math.min(rowEl.getBoundingClientRect().width, 360) : 260;

    activeCleanupRef.current?.();
    const autoScroller = createEdgeAutoScroller();

    const clearState = () => {
      autoScroller.stop();
      dragOverDateRef.current = null;
      dropIndicatorRef.current = null;
      setDragGhost(null);
      setDragOverDate(null);
      setDropIndicator(null);
      activeCleanupRef.current = null;
    };

    activeCleanupRef.current = startThresholdDrag({
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      thresholdPx,
      onStart: (clientX, clientY) => {
        setDragGhost({
          id: task.id,
          fromDate,
          title: task.title,
          x: clientX,
          y: clientY,
          width: rowWidth,
        });
      },
      onMove: (clientX, clientY) => {
        autoScroller.update(clientY);
        setDragGhost((prev) => (prev ? { ...prev, x: clientX, y: clientY } : prev));

        const hoveredDay = findHoveredDay(clientY);
        if (!hoveredDay) {
          dragOverDateRef.current = null;
          dropIndicatorRef.current = null;
          setDragOverDate(null);
          setDropIndicator(null);
          return;
        }

        if (hoveredDay !== fromDate) {
          dragOverDateRef.current = hoveredDay;
          dropIndicatorRef.current = null;
          setDragOverDate((prev) => (prev === hoveredDay ? prev : hoveredDay));
          setDropIndicator((prev) => (prev === null ? prev : null));
          return;
        }

        dragOverDateRef.current = fromDate;
        setDragOverDate((prev) => (prev === null ? prev : null));

        const dayIds = weekTodoIdsRef.current[fromDate] ?? [];
        const target = findVerticalListDropTarget(
          clientY,
          dayIds,
          (id) => taskRowRefs.current.get(`${fromDate}::${id}`),
          task.id,
        );
        const nextIndicator = target
          ? { dateKey: fromDate, taskId: target.id, edge: target.edge }
          : null;
        dropIndicatorRef.current = nextIndicator;
        setDropIndicator((prev) =>
          prev?.dateKey === nextIndicator?.dateKey &&
          prev?.taskId === nextIndicator?.taskId &&
          prev?.edge === nextIndicator?.edge
            ? prev
            : nextIndicator,
        );
      },
      onEnd: () => {
        const targetDate = dragOverDateRef.current;
        const indicator = dropIndicatorRef.current;
        clearState();
        markDragEnded();

        if (targetDate && targetDate !== fromDate) {
          void onMoveTaskToDate(task.id, targetDate);
          return;
        }

        if (indicator && indicator.dateKey === fromDate && indicator.taskId !== task.id) {
          const currentIds = weekTodoIdsRef.current[fromDate] ?? [];
          const withoutSource = currentIds.filter((id) => id !== task.id);
          const targetIndex = withoutSource.indexOf(indicator.taskId);
          if (targetIndex === -1) return;

          const insertIndex = indicator.edge === 'bottom' ? targetIndex + 1 : targetIndex;
          withoutSource.splice(insertIndex, 0, task.id);
          void onReorderTasks(fromDate, withoutSource);
        }
      },
      onCancel: () => {
        clearState();
        markDragEnded();
      },
    });
  };

  return (
    <div className="divide-y divide-hairline/70">
      {weekDates.map((dateKey) => {
        const dayTasks = weekTodosByDate[dateKey] ?? [];
        const openCount = dayTasks.filter((t) => !isTaskCompletedOnDate(t, dateKey)).length;
        const isToday = dateKey === todayKey;
        const isDropTarget = dragOverDate === dateKey && dragGhost?.fromDate !== dateKey;

        return (
          <section
            key={dateKey}
            ref={(el) => {
              if (el) {
                daySectionRefs.current.set(dateKey, el);
              } else {
                daySectionRefs.current.delete(dateKey);
              }
            }}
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
                  const isDragging = dragGhost?.id === task.id && dragGhost.fromDate === dateKey;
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
                      ref={(el) => {
                        const key = `${dateKey}::${task.id}`;
                        if (el) {
                          taskRowRefs.current.set(key, el);
                        } else {
                          taskRowRefs.current.delete(key);
                        }
                      }}
                      onPointerDown={(e) => {
                        if (task.recurrence || e.pointerType !== 'mouse') return;
                        if (isInteractiveTarget(e.target)) return;
                        beginDragSession(e, task, dateKey, 6);
                      }}
                      className={`relative group flex items-start gap-2.5 py-2 px-2 -mx-2 rounded-lg hover:bg-surface-subtle/55 transition-colors ${
                        !task.recurrence ? 'sm:cursor-grab sm:active:cursor-grabbing' : ''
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

                      {!task.recurrence && (
                        <span
                          role="button"
                          tabIndex={-1}
                          data-no-drag
                          aria-label={`Drag to reorder or move "${task.title}"`}
                          title="Drag to reorder or move"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            beginDragSession(e, task, dateKey, 4);
                          }}
                          className="mt-0.5 inline-flex h-6 w-5 sm:h-5 sm:w-5 shrink-0 items-center justify-center rounded text-ink-muted opacity-55 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 hover:text-ink-secondary touch-none select-none cursor-grab active:cursor-grabbing transition-opacity sm:absolute sm:-left-6 sm:top-2"
                        >
                          <GripVertical className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </span>
                      )}

                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isCompleted}
                        onClick={() => void onToggleCompleted(task.id, dateKey)}
                        aria-label={
                          isCompleted
                            ? `Mark "${task.title}" as incomplete`
                            : `Mark "${task.title}" as completed`
                        }
                        className="-m-2 sm:-m-1 inline-flex h-9 w-9 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-full cursor-pointer group/check"
                      >
                        <span
                          className={`inline-flex h-4.5 w-4.5 items-center justify-center rounded-full border transition-colors ${
                            isCompleted
                              ? 'bg-ink-muted/25 border-ink-muted/20 text-ink-muted'
                              : 'border-hairline-strong text-transparent group-hover/check:border-accent'
                          }`}
                        >
                          <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                        </span>
                      </button>

                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (shouldSuppressClick()) return;
                            onEditTask(task, dateKey);
                          }}
                          className="w-full text-left cursor-pointer"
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
                        {(() => {
                          const sourceNote = task.sourceNoteId
                            ? notesById.get(task.sourceNoteId)
                            : undefined;
                          if (!sourceNote) return null;
                          const noteTitle = getNoteDisplayTitle(sourceNote);
                          return (
                            <button
                              type="button"
                              data-no-drag
                              onClick={(e) => {
                                e.stopPropagation();
                                openNote(sourceNote.id);
                              }}
                              title={`Open note "${noteTitle}"`}
                              className="mt-1 inline-flex max-w-full items-center gap-1 rounded-full border border-hairline bg-surface-subtle/80 px-2 py-0.5 text-[11px] font-medium text-ink-secondary hover:text-accent hover:border-accent/35 transition-colors cursor-pointer"
                            >
                              <StickyNote className="h-2.5 w-2.5 shrink-0" strokeWidth={1.9} />
                              <span className="truncate">{noteTitle}</span>
                            </button>
                          );
                        })()}
                      </div>

                      <div className="relative sm:hidden shrink-0 -my-1" data-week-task-menu>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const rowKey = `${dateKey}::${task.id}`;
                            setOpenMenuKey((prev) => (prev === rowKey ? null : rowKey));
                          }}
                          aria-expanded={openMenuKey === `${dateKey}::${task.id}`}
                          aria-haspopup="menu"
                          aria-label={`Actions for "${task.title}"`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                        >
                          <MoreHorizontal className="h-4 w-4" strokeWidth={1.85} />
                        </button>

                        {openMenuKey === `${dateKey}::${task.id}` && (
                          <div
                            role="menu"
                            className="absolute right-0 top-full mt-1 z-30 w-36 rounded-xl border border-hairline bg-surface shadow-lg py-1 text-xs"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuKey(null);
                                onEditTask(task, dateKey);
                              }}
                              className="flex w-full items-center gap-2 px-3 py-2 text-left text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.85} />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuKey(null);
                                void onDeleteTask(task.id);
                              }}
                              className="flex w-full items-center gap-2 px-3 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-surface-subtle transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                              <span>{task.recurrence ? 'Delete series' : 'Delete'}</span>
                            </button>
                          </div>
                        )}
                      </div>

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

      {dragGhost && (
        <div
          aria-hidden="true"
          style={{
            left: `${Math.max(12, Math.min(dragGhost.x - 36, window.innerWidth - dragGhost.width - 12))}px`,
            top: `${dragGhost.y - 22}px`,
            width: `${dragGhost.width}px`,
          }}
          className="fixed pointer-events-none z-50 rounded-xl border border-accent/40 bg-surface shadow-lg px-3 py-2 text-sm text-ink truncate"
        >
          {dragGhost.title}
        </div>
      )}
    </div>
  );
}
