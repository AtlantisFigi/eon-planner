import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Trash2 } from 'lucide-react';
import type { YearPlan } from '../../types/planner';

type SaveState = 'idle' | 'saving' | 'saved';

interface YearPlanItemProps {
  plan: YearPlan;
  index: number;
  total: number;
  autoFocusTitle?: boolean;
  isDragging: boolean;
  dropEdge: 'top' | 'bottom' | null;
  onUpdate: (id: string, patch: { title?: string; description?: string }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onMove: (direction: 'up' | 'down') => void;
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
}

export function YearPlanItem({
  plan,
  index,
  total,
  autoFocusTitle = false,
  isDragging,
  dropEdge,
  onUpdate,
  onDelete,
  onMove,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: YearPlanItemProps) {
  const [title, setTitle] = useState(plan.title);
  const [description, setDescription] = useState(plan.description);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [canDrag, setCanDrag] = useState(false);

  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingRef = useRef<{ title?: string; description?: string } | null>(null);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const planIdRef = useRef(plan.id);
  planIdRef.current = plan.id;

  const resizeDescription = () => {
    const el = descriptionRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(48, el.scrollHeight)}px`;
  };

  const flushPending = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;

    void onUpdateRef.current(planIdRef.current, pending).then(() => {
      if (mountedRef.current) {
        setSaveState('saved');
      }
    });
  };

  const flushPendingRef = useRef(flushPending);
  flushPendingRef.current = flushPending;

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingRef.current();
      }
    };
    const handlePageHide = () => {
      flushPendingRef.current();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      flushPending();
    };
  }, []);

  useEffect(() => {
    if (!pendingRef.current) {
      setTitle(plan.title);
      setDescription(plan.description);
    }
  }, [plan.title, plan.description]);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(resizeDescription);
    return () => window.cancelAnimationFrame(frameId);
  }, [description]);

  useEffect(() => {
    if (autoFocusTitle) {
      titleInputRef.current?.focus();
    }
  }, [autoFocusTitle]);

  const scheduleUpdate = (patch: { title?: string; description?: string }) => {
    setSaveState('saving');
    pendingRef.current = {
      ...(pendingRef.current ?? {}),
      ...patch,
    };
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      flushPending();
    }, 1000);
  };

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    scheduleUpdate({ title: nextTitle });
  };

  const handleDescriptionChange = (nextDescription: string) => {
    setDescription(nextDescription);
    scheduleUpdate({ description: nextDescription });
  };

  const handleTitleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      descriptionRef.current?.focus();
    }
  };

  const handleDeleteClick = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingRef.current = null;
    void onDelete(plan.id);
  };

  return (
    <article
      draggable={canDrag}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={() => {
        setCanDrag(false);
        onDragEnd();
      }}
      className={`relative group py-5 first:pt-2 transition-opacity ${
        isDragging ? 'opacity-40' : ''
      }`}
    >
      {dropEdge === 'top' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-[1px] inset-x-0 h-0.5 rounded-full bg-accent z-10"
        />
      )}
      {dropEdge === 'bottom' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-[1px] inset-x-0 h-0.5 rounded-full bg-accent z-10"
        />
      )}

      <div className="flex items-start gap-3">
        <div className="pt-2 shrink-0 flex items-center">
          <button
            type="button"
            onMouseDown={() => setCanDrag(true)}
            onMouseUp={() => setCanDrag(false)}
            aria-label={`Drag to reorder "${title || 'intention'}"`}
            title="Drag to reorder"
            className="hidden sm:inline-flex h-6 w-5 items-center justify-center rounded text-ink-muted/50 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-ink-secondary cursor-grab active:cursor-grabbing transition-opacity"
          >
            <GripVertical className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <span
            aria-hidden="true"
            className="sm:hidden h-2 w-2 rounded-full bg-accent/75 mt-0.5"
          />
        </div>

        <div className="flex-1 min-w-0 space-y-1.5">
          <input
            ref={titleInputRef}
            type="text"
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
            onBlur={flushPending}
            onKeyDown={handleTitleKeyDown}
            placeholder="Intention or focus theme..."
            aria-label="Intention title"
            className="w-full bg-transparent font-serif text-xl sm:text-2xl font-normal tracking-tight text-ink placeholder:text-ink-muted/65 focus:outline-none"
          />

          <textarea
            ref={descriptionRef}
            rows={2}
            value={description}
            onChange={(e) => handleDescriptionChange(e.target.value)}
            onBlur={flushPending}
            placeholder="Why this matters, guiding thoughts, or notes..."
            aria-label="Intention notes"
            className="w-full min-h-[48px] resize-none overflow-hidden rounded-lg px-2 py-1.5 -mx-2 bg-transparent hover:bg-surface-subtle/40 focus:bg-surface-subtle/55 text-sm leading-relaxed text-ink-secondary placeholder:text-ink-muted/65 focus:outline-none transition-colors"
          />
        </div>

        <div className="flex items-center gap-0.5 pt-1 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
          {saveState !== 'idle' && (
            <span
              aria-live="polite"
              className={`mr-1.5 text-[11px] ${
                saveState === 'saving' ? 'text-ink-muted' : 'text-accent'
              }`}
            >
              {saveState === 'saving' ? 'Saving...' : 'Saved'}
            </span>
          )}

          {total > 1 && (
            <>
              <button
                type="button"
                disabled={index === 0}
                onClick={() => onMove('up')}
                aria-label="Move intention up"
                title="Move up"
                className="inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle disabled:opacity-30 transition-colors cursor-pointer"
              >
                <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.85} />
              </button>
              <button
                type="button"
                disabled={index === total - 1}
                onClick={() => onMove('down')}
                aria-label="Move intention down"
                title="Move down"
                className="inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle disabled:opacity-30 transition-colors cursor-pointer"
              >
                <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.85} />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleDeleteClick}
            aria-label={`Delete "${title || 'intention'}"`}
            title="Delete"
            className="inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
          </button>
        </div>
      </div>
    </article>
  );
}
