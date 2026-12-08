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
import { getNoteDisplayTitle } from '../../utils/date';
import { isTaskCompletedOnDate, sortPriorityTasks } from '../../utils/recurrence';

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

interface DragGhostState {
  taskId: string;
  title: string;
  x: number;
  y: number;
  width: number;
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
  const { data, openNote } = usePlanner();
  const [title, setTitle] = useState('');
  const notesById = useMemo(
    () => new Map(data.keepNotes.map((n) => [n.id, n])),
    [data.keepNotes],
  );
  const [openMenuTaskId, setOpenMenuTaskId] = useState<string | null>(null);
  const [dragGhost, setDragGhost] = useState<DragGhostState | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    id: string;
    edge: 'top' | 'bottom';
  } | null>(null);

  const rowRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const dropIndicatorRef = useRef<{ id: string; edge: 'top' | 'bottom' } | null>(null);
  const activeCleanupRef = useRef<(() => void) | null>(null);
  const { markDragEnded, shouldSuppressClick } = useSuppressClickAfterDrag();

  const orderedTasks = sortPriorityTasks(tasks);
  const orderedIdsRef = useRef<string[]>([]);
  orderedIdsRef.current = orderedTasks.map((t) => t.id);

  useEffect(() => {
    if (!openMenuTaskId) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-task-row-menu]')) return;
      setOpenMenuTaskId(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenuTaskId(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuTaskId]);

  useEffect(() => {
    return () => {
      activeCleanupRef.current?.();
      activeCleanupRef.current = null;
    };
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    await onAddTask(trimmed);
    setTitle('');
  };

  const beginDragSession = (
    event: ReactPointerEvent<HTMLElement>,
    task: Task,
    thresholdPx: number,
  ) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (orderedIdsRef.current.length < 2) return;

    const rowEl = rowRefs.current.get(task.id);
    const rowWidth = rowEl ? Math.min(rowEl.getBoundingClientRect().width, 360) : 260;

    activeCleanupRef.current?.();
    const autoScroller = createEdgeAutoScroller();

    const clearState = () => {
      autoScroller.stop();
      dropIndicatorRef.current = null;
      setDragGhost(null);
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
          taskId: task.id,
          title: task.title,
          x: clientX,
          y: clientY,
          width: rowWidth,
        });
      },
      onMove: (clientX, clientY) => {
        autoScroller.update(clientY);
        setDragGhost((prev) => (prev ? { ...prev, x: clientX, y: clientY } : prev));
        const nextIndicator = findVerticalListDropTarget(
          clientY,
          orderedIdsRef.current,
          (id) => rowRefs.current.get(id),
          task.id,
        );
        dropIndicatorRef.current = nextIndicator;
        setDropIndicator((prev) =>
          prev?.id === nextIndicator?.id && prev?.edge === nextIndicator?.edge
            ? prev
            : nextIndicator,
        );
      },
      onEnd: () => {
        const indicator = dropIndicatorRef.current;
        clearState();
        markDragEnded();

        if (!indicator || indicator.id === task.id) return;
        const currentIds = orderedIdsRef.current;
        const withoutSource = currentIds.filter((id) => id !== task.id);
        const targetIndex = withoutSource.indexOf(indicator.id);
        if (targetIndex === -1) return;

        const insertIndex = indicator.edge === 'bottom' ? targetIndex + 1 : targetIndex;
        withoutSource.splice(insertIndex, 0, task.id);
        void onReorderTasks(withoutSource);
      },
      onCancel: () => {
        clearState();
        markDragEnded();
      },
    });
  };

  return (
    <section aria-label="Priority to-do list" className="space-y-1">
      {orderedTasks.length > 0 && (
        <ul className="divide-y divide-hairline/40">
          {orderedTasks.map((task) => {
            const isCompleted = isTaskCompletedOnDate(task, selectedDate);
            const isDragging = dragGhost?.taskId === task.id;
            const showTopLine = dropIndicator?.id === task.id && dropIndicator.edge === 'top';
            const showBottomLine =
              dropIndicator?.id === task.id && dropIndicator.edge === 'bottom';

            return (
              <li
                key={task.id}
                ref={(el) => {
                  if (el) {
                    rowRefs.current.set(task.id, el);
                  } else {
                    rowRefs.current.delete(task.id);
                  }
                }}
                onPointerDown={(e) => {
                  if (e.pointerType !== 'mouse') return;
                  if (isInteractiveTarget(e.target)) return;
                  beginDragSession(e, task, 6);
                }}
                className={`relative group flex items-start gap-2.5 py-2.5 px-2 -mx-2 rounded-lg hover:bg-surface-subtle/55 transition-colors sm:cursor-grab sm:active:cursor-grabbing ${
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

                {orderedTasks.length >= 2 && (
                  <span
                    role="button"
                    tabIndex={-1}
                    data-no-drag
                    aria-label={`Drag to reorder "${task.title}"`}
                    title="Drag to reorder"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      beginDragSession(e, task, 4);
                    }}
                    className="mt-0.5 inline-flex h-6 w-5 sm:h-5 sm:w-5 shrink-0 items-center justify-center rounded text-ink-muted opacity-55 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 hover:text-ink-secondary touch-none select-none cursor-grab active:cursor-grabbing transition-opacity sm:absolute sm:-left-6 sm:top-2.5"
                  >
                    <GripVertical className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </span>
                )}

                <button
                  type="button"
                  role="checkbox"
                  aria-checked={isCompleted}
                  onClick={() => void onToggleCompleted(task.id)}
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
                      onEditTask(task);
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

                <div className="relative sm:hidden shrink-0 -my-1" data-task-row-menu>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenMenuTaskId((prev) => (prev === task.id ? null : task.id));
                    }}
                    aria-expanded={openMenuTaskId === task.id}
                    aria-haspopup="menu"
                    aria-label={`Actions for "${task.title}"`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <MoreHorizontal className="h-4 w-4" strokeWidth={1.85} />
                  </button>

                  {openMenuTaskId === task.id && (
                    <div
                      role="menu"
                      className="absolute right-0 top-full mt-1 z-30 w-36 rounded-xl border border-hairline bg-surface shadow-lg py-1 text-xs"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenMenuTaskId(null);
                          onEditTask(task);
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
                          setOpenMenuTaskId(null);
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

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className={`flex items-center gap-2.5 py-2.5 px-2 -mx-2 ${
          orderedTasks.length >= 2 ? 'pl-9.5 sm:pl-2' : ''
        }`}
      >
        <span className="inline-flex h-4.5 w-4.5 items-center justify-center shrink-0">
          <Plus className="h-4 w-4 text-ink-muted" strokeWidth={1.85} />
        </span>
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
