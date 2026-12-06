import { useMemo, useState, type DragEvent } from 'react';
import { ChevronLeft, ChevronRight, Compass, Plus } from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import { YearPlanItem } from '../year/YearPlanItem';

const YEAR_DRAG_KEY = 'application/x-eon-year-plan-reorder';

export function YearView() {
  const { data, addYearPlan, updateYearPlan, deleteYearPlan, reorderYearPlans } = usePlanner();
  const currentYear = new Date().getFullYear();

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [newlyCreatedId, setNewlyCreatedId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    id: string;
    edge: 'top' | 'bottom';
  } | null>(null);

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

  const handleDragStart = (event: DragEvent<HTMLElement>, planId: string) => {
    setDraggedId(planId);
    event.dataTransfer.setData(YEAR_DRAG_KEY, planId);
    event.dataTransfer.setData('text/plain', planId);
    event.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (event: DragEvent<HTMLElement>, targetId: string) => {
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

  const handleDrop = (event: DragEvent<HTMLElement>, targetId: string) => {
    event.preventDefault();
    const sourceId = draggedId || event.dataTransfer.getData(YEAR_DRAG_KEY);
    const indicator = dropIndicator;
    setDraggedId(null);
    setDropIndicator(null);

    if (!sourceId || sourceId === targetId) return;
    const currentIds = yearPlans.map((plan) => plan.id);
    const withoutSource = currentIds.filter((id) => id !== sourceId);
    const targetIndex = withoutSource.indexOf(targetId);
    if (targetIndex === -1) return;

    const insertIndex = indicator?.edge === 'bottom' ? targetIndex + 1 : targetIndex;
    withoutSource.splice(insertIndex, 0, sourceId);
    void reorderYearPlans(selectedYear, withoutSource);
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDropIndicator(null);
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
              setSelectedYear((y) => y - 1);
            }}
            aria-label="Previous year"
            className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.85} />
          </button>

          <button
            type="button"
            onClick={() => {
              setNewlyCreatedId(null);
              setSelectedYear((y) => y + 1);
            }}
            aria-label="Next year"
            className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={1.85} />
          </button>
        </div>
      </header>

      {yearPlans.length === 0 ? (
        <div className="py-8 space-y-4">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent border border-hairline mt-0.5">
              <Compass className="h-4 w-4" strokeWidth={1.85} />
            </span>
            <div className="space-y-1">
              <p className="text-sm text-ink">
                No intentions set for {selectedYear} yet.
              </p>
              <p className="text-sm text-ink-muted leading-relaxed">
                Set a few guiding intentions or focus themes for {selectedYear} — no checkboxes,
                just direction.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleAddIntention()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium text-accent bg-accent-soft/55 hover:bg-accent-soft hover:text-accent-hover transition-colors cursor-pointer"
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
                isDragging={draggedId === plan.id}
                dropEdge={dropIndicator?.id === plan.id ? dropIndicator.edge : null}
                onUpdate={updateYearPlan}
                onDelete={deleteYearPlan}
                onMove={(dir) => handleMove(index, dir)}
                onDragStart={(e) => handleDragStart(e, plan.id)}
                onDragOver={(e) => handleDragOver(e, plan.id)}
                onDrop={(e) => handleDrop(e, plan.id)}
                onDragEnd={handleDragEnd}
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
    </div>
  );
}
