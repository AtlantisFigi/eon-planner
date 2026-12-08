import { createContext, useContext, type ChangeEvent, type MouseEvent } from 'react';
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { Calendar, CalendarPlus, Repeat } from 'lucide-react';
import type { Task } from '../../types/planner';
import { formatTaskPillDate } from './TaskItemPopover';

export interface NoteTaskLinkContextValue {
  tasks: Task[];
  todayKey: string;
  activeTaskItemPos: number | null;
  onOpenTaskPopover: (pos: number, anchorRect: DOMRect, taskId: string | null) => void;
}

export const NoteTaskLinkContext = createContext<NoteTaskLinkContextValue>({
  tasks: [],
  todayKey: '',
  activeTaskItemPos: null,
  onOpenTaskPopover: () => {},
});

export function LinkedTaskItemNodeView({
  node,
  updateAttributes,
  getPos,
  editor,
}: NodeViewProps) {
  const { tasks, todayKey, activeTaskItemPos, onOpenTaskPopover } =
    useContext(NoteTaskLinkContext);

  const checked = Boolean(node.attrs.checked);
  const taskId = typeof node.attrs.taskId === 'string' && node.attrs.taskId ? node.attrs.taskId : null;
  const linkedTask = taskId ? (tasks.find((t) => t.id === taskId) ?? null) : null;

  const pos = typeof getPos === 'function' ? getPos() : undefined;
  const isActiveLine = pos !== undefined && activeTaskItemPos === pos;

  const handleCheckboxChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (!editor.isEditable) return;
    updateAttributes({ checked: event.target.checked });
  };

  const handleActionClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (pos === undefined) return;
    onOpenTaskPopover(pos, event.currentTarget.getBoundingClientRect(), linkedTask?.id ?? null);
  };

  const isOverdue = Boolean(linkedTask && !checked && linkedTask.date < todayKey);
  const isToday = Boolean(linkedTask && linkedTask.date === todayKey);

  return (
    <NodeViewWrapper
      as="li"
      data-type="taskItem"
      data-checked={checked ? 'true' : 'false'}
      data-task-id={linkedTask?.id ?? undefined}
      className="group/taskitem flex items-start gap-2.5 my-1"
    >
      <label contentEditable={false} className="shrink-0 select-none mt-[0.28rem] inline-flex items-center">
        <input
          type="checkbox"
          checked={checked}
          onChange={handleCheckboxChange}
          aria-label={checked ? 'Mark item incomplete' : 'Mark item complete'}
        />
      </label>

      <NodeViewContent className="task-item-content flex-1 min-w-0" />

      <div
        contentEditable={false}
        className="task-item-actions shrink-0 self-start flex items-center pt-0.5"
      >
        {linkedTask ? (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleActionClick}
            title={`Linked task (${formatTaskPillDate(linkedTask.date, todayKey)}) — click to manage`}
            aria-label={`Manage linked task scheduled for ${formatTaskPillDate(linkedTask.date, todayKey)}`}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium leading-tight transition-colors cursor-pointer select-none ${
              checked
                ? 'border-hairline/70 bg-surface-subtle/70 text-ink-muted hover:text-ink-secondary'
                : isOverdue
                  ? 'border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15'
                  : isToday
                    ? 'border-accent/25 bg-accent-soft text-accent hover:bg-accent-soft/80'
                    : 'border-hairline bg-surface-subtle text-ink-secondary hover:text-ink hover:border-hairline-strong'
            }`}
          >
            <Calendar className="h-2.5 w-2.5 shrink-0" strokeWidth={2} />
            <span>{formatTaskPillDate(linkedTask.date, todayKey)}</span>
            {linkedTask.recurrence && (
              <Repeat className="h-2.5 w-2.5 shrink-0 opacity-75" strokeWidth={2} />
            )}
          </button>
        ) : (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleActionClick}
            title="Turn into task"
            aria-label="Turn checkbox into task"
            className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:text-accent hover:bg-surface-subtle transition-all cursor-pointer select-none ${
              isActiveLine
                ? 'opacity-75 sm:opacity-65 hover:opacity-100'
                : 'opacity-0 group-hover/taskitem:opacity-100 focus-visible:opacity-100'
            }`}
          >
            <CalendarPlus className="h-3.5 w-3.5" strokeWidth={1.85} />
          </button>
        )}
      </div>
    </NodeViewWrapper>
  );
}
