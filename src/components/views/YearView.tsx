import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Compass, Plus } from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import {
  createEdgeAutoScroller,
  findVerticalListDropTarget,
  startThresholdDrag,
} from '../../hooks/usePointerDrag';
import type { YearPlan } from '../../types/planner';
import { YearPlanItem } from '../year/YearPlanItem';

interface DragGhostState {
  planId: string;
  title: string;
  x: number;
  y: number;
  width: number;
}

export function YearView() {
  const {
    data,
    selectedYear,
    setSelectedYear,
    addYearPlan,
    updateYearPlan,
    deleteYearPlan,
    reorderYearPlans,
  } = usePlanner();
  const currentYear = new Date().getFullYear();

  const [newlyCreatedId, setNewlyCreatedId] = useState<string | null>(null);
  const [dragGhost, setDragGhost] = useState<DragGhostState | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    id: string;
    edge: 'top' | 'bottom';
  } | null>(null);

  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());
  const dropIndicatorRef = useRef<{ id: string; edge: 'top' | 'bottom' } | null>(null);
  const activeCleanupRef = useRef<(() => void) | null>(null);

  const yearPlans = useMemo(
    () =>
      data.yearPlans
        .filter((plan) => plan.year === selectedYear)
        .sort((a, b) => {
          if (a.order !== b.order) return a.order - b.order;
          return a.createdAt.localeCompare(b.createdAt);
        }),
    [data.yearPlans, selectedYear],
  );

  const orderedIdsRef = useRef<string[]>([]);
  orderedIdsRef.current = yearPlans.map((plan) => plan.id);
  const selectedYearRef = useRef(selectedYear);
  selectedYearRef.current = selectedYear;

  useEffect(() => {
    return () => {
      activeCleanupRef.current?.();
      activeCleanupRef.current = null;
    };
  }, []);

  const handleAddIntention = async () => {
    const created = await addYearPlan(selectedYear);
    setNewlyCreatedId(created.id);
  };

  const handleMove = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= yearPlans.length) return;
    const nextIds = yearPlans.map((plan) => plan.id);
    const [moved] = nextIds.splice(index, 1);
    nextIds.splice(targetIndex, 0, moved);
    void reorderYearPlans(selectedYear, nextIds);
  };

  const handlePlanPointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    plan: YearPlan,
  ) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (orderedIdsRef.current.length < 2) return;

    const itemEl = itemRefs.current.get(plan.id);
    const itemWidth = itemEl ? Math.min(itemEl.getBoundingClientRect().width, 360) : 260;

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
      thresholdPx: 4,
      onStart: (clientX, clientY) => {
        setDragGhost({
          planId: plan.id,
          title: plan.title.trim() || 'Untitled intention',
          x: clientX,
          y: clientY,
          width: itemWidth,
        });
      },
      onMove: (clientX, clientY) => {
        autoScroller.update(clientY);
        setDragGhost((prev) => (prev ? { ...prev, x: clientX, y: clientY } : prev));
        const nextIndicator = findVerticalListDropTarget(
          clientY,
          orderedIdsRef.current,
          (id) => itemRefs.current.get(id),
          plan.id,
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
        const targetYear = selectedYearRef.current;
        clearState();

        if (!indicator || indicator.id === plan.id) return;
        const currentIds = orderedIdsRef.current;
        const withoutSource = currentIds.filter((id) => id !== plan.id);
        const targetIndex = withoutSource.indexOf(indicator.id);
        if (targetIndex === -1) return;

        const insertIndex = indicator.edge === 'bottom' ? targetIndex + 1 : targetIndex;
        withoutSource.splice(insertIndex, 0, plan.id);
        void reorderYearPlans(targetYear, withoutSource);
      },
      onCancel: clearState,
    });
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-2 pb-5 border-b border-hairline">
        <div className="flex items-baseline gap-3 min-w-0">
          <h1 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight text-ink tabular-nums">
            {selectedYear}
          </h1>
          <span className="text-sm text-ink-muted">Intentions &amp; focus</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {selectedYear !== currentYear && (
            <button
              type="button"
              onClick={() => {
                setNewlyCreatedId(null);
                setSelectedYear(currentYear);
              }}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-accent hover:text-accent-hover hover:bg-accent-soft/60 transition-colors cursor-pointer mr-1"
            >
              This year
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setNewlyCreatedId(null);
              setSelectedYear(selectedYear - 1);
            }}
            aria-label="Previous year"
            className="inline-flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.85} />
          </button>

          <button
            type="button"
            onClick={() => {
              setNewlyCreatedId(null);
              setSelectedYear(selectedYear + 1);
            }}
            aria-label="Next year"
            className="inline-flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={1.85} />
          </button>
        </div>
      </header>

      {yearPlans.length === 0 ? (
        <div className="rounded-2xl border border-hairline bg-surface/75 p-6 sm:p-8 max-w-xl space-y-4">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent border border-hairline">
              <Compass className="h-4 w-4" strokeWidth={1.85} />
            </span>
            <div className="space-y-1">
              <p className="font-serif text-lg text-ink">
                No intentions set for {selectedYear} yet.
              </p>
              <p className="text-sm text-ink-secondary leading-relaxed">
                Capture the overarching themes, habits, or milestones you want to keep in view all
                year. They stay visible in your sidebar as a gentle compass.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleAddIntention()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-accent-on-solid bg-accent-solid hover:bg-accent-solid-hover transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            <span>Add intention</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="divide-y divide-hairline/70">
            {yearPlans.map((plan, index) => (
              <YearPlanItem
                key={plan.id}
                plan={plan}
                index={index}
                total={yearPlans.length}
                autoFocusTitle={plan.id === newlyCreatedId}
                isDragging={dragGhost?.planId === plan.id}
                dropEdge={dropIndicator?.id === plan.id ? dropIndicator.edge : null}
                containerRef={(el) => {
                  if (el) {
                    itemRefs.current.set(plan.id, el);
                  } else {
                    itemRefs.current.delete(plan.id);
                  }
                }}
                onUpdate={updateYearPlan}
                onDelete={deleteYearPlan}
                onMove={(dir) => handleMove(index, dir)}
                onHandlePointerDown={(e) => handlePlanPointerDown(e, plan)}
              />
            ))}
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={() => void handleAddIntention()}
              className="inline-flex items-center gap-2 px-3 py-2 -mx-3 rounded-xl text-sm font-medium text-accent hover:text-accent-hover hover:bg-accent-soft/55 transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" strokeWidth={2} />
              <span>Add intention</span>
            </button>
          </div>
        </div>
      )}

      {dragGhost && (
        <div
          aria-hidden="true"
          style={{
            left: `${Math.max(12, Math.min(dragGhost.x - 36, window.innerWidth - dragGhost.width - 12))}px`,
            top: `${dragGhost.y - 22}px`,
            width: `${dragGhost.width}px`,
          }}
          className="fixed pointer-events-none z-50 rounded-xl border border-accent/40 bg-surface shadow-lg px-3 py-2 font-serif text-base text-ink truncate"
        >
          {dragGhost.title}
        </div>
      )}
    </div>
  );
}
