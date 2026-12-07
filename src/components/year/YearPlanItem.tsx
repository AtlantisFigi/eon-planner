import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { ArrowDown, ArrowUp, GripVertical, MoreHorizontal, Trash2 } from 'lucide-react';
import type { YearPlan } from '../../types/planner';

type SaveState = 'idle' | 'saving' | 'saved';

interface YearPlanItemProps {
  plan: YearPlan;
  index: number;
  total: number;
  autoFocusTitle?: boolean;
  isDragging: boolean;
  dropEdge: 'top' | 'bottom' | null;
  containerRef: (el: HTMLElement | null) => void;
  onUpdate: (id: string, patch: { title?: string; description?: string }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onMove: (direction: 'up' | 'down') => void;
  onHandlePointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
}

export function YearPlanItem({
  plan,
  index,
  total,
  autoFocusTitle = false,
  isDragging,
  dropEdge,
  containerRef,
  onUpdate,
  onDelete,
  onMove,
  onHandlePointerDown,
}: YearPlanItemProps) {
  const [title, setTitle] = useState(plan.title);
  const [description, setDescription] = useState(plan.description);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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
    if (!mobileMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-year-item-menu]')) return;
      setMobileMenuOpen(false);
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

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
      ref={containerRef}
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

      <div className="space-y-1.5">
        <div className="flex items-start gap-2">
          {total > 1 && (
            <button
              type="button"
              onPointerDown={onHandlePointerDown}
              aria-label={`Drag to reorder "${title || 'intention'}"`}
              title="Drag to reorder"
              className="hidden sm:inline-flex h-8 w-6 shrink-0 items-center justify-center rounded text-ink-muted opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:text-ink-secondary touch-none select-none cursor-grab active:cursor-grabbing transition-opacity sm:absolute sm:-left-7 sm:top-5.5"
            >
              <GripVertical className="h-4 w-4" strokeWidth={1.75} />
            </button>
          )}

          <input
            ref={titleInputRef}
            type="text"
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
            onBlur={flushPending}
            onKeyDown={handleTitleKeyDown}
            placeholder="Intention or focus theme..."
            aria-label="Intention title"
            className="flex-1 min-w-0 bg-transparent font-serif text-xl sm:text-2xl font-normal tracking-tight text-ink placeholder:text-ink-muted/65 focus:outline-none"
          />

          <div className="hidden sm:flex items-center gap-0.5 pt-0.5 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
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
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle disabled:opacity-30 transition-colors cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.85} />
                </button>
                <button
                  type="button"
                  disabled={index === total - 1}
                  onClick={() => onMove('down')}
                  aria-label="Move intention down"
                  title="Move down"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle disabled:opacity-30 transition-colors cursor-pointer"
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
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
            </button>
          </div>

          <div className="relative sm:hidden flex items-center gap-1 shrink-0 -mr-1.5" data-year-item-menu>
            {saveState !== 'idle' && (
              <span
                aria-live="polite"
                className={`text-[11px] ${
                  saveState === 'saving' ? 'text-ink-muted' : 'text-accent'
                }`}
              >
                {saveState === 'saving' ? 'Saving...' : 'Saved'}
              </span>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-haspopup="menu"
              aria-label={`Actions for "${title || 'intention'}"`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={1.85} />
            </button>

            {mobileMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-1 z-30 w-40 rounded-xl border border-hairline bg-surface shadow-lg py-1 text-xs"
              >
                {total > 1 && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={index === 0}
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onMove('up');
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-ink hover:bg-surface-subtle disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <ArrowUp className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.85} />
                      <span>Move up</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={index === total - 1}
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onMove('down');
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-ink hover:bg-surface-subtle disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <ArrowDown className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.85} />
                      <span>Move down</span>
                    </button>
                    <div className="my-1 border-t border-hairline" />
                  </>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleDeleteClick();
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>
        </div>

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
    </article>
  );
}
