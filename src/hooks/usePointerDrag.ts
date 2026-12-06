import { useCallback, useRef } from 'react';

const EDGE_ZONE_PX = 64;
const MAX_SCROLL_STEP_PX = 14;
const MIN_SCROLL_STEP_PX = 3;

export interface EdgeAutoScroller {
  update: (clientY: number) => void;
  stop: () => void;
}

export function createEdgeAutoScroller(): EdgeAutoScroller {
  let rafId: number | null = null;
  let velocity = 0;

  const tick = () => {
    if (velocity === 0) {
      rafId = null;
      return;
    }
    window.scrollBy({ top: velocity, behavior: 'auto' });
    rafId = window.requestAnimationFrame(tick);
  };

  const stop = () => {
    velocity = 0;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const update = (clientY: number) => {
    const viewportHeight = window.innerHeight;
    let nextVelocity = 0;

    if (clientY < EDGE_ZONE_PX) {
      const ratio = Math.max(0, Math.min(1, (EDGE_ZONE_PX - clientY) / EDGE_ZONE_PX));
      nextVelocity = -(MIN_SCROLL_STEP_PX + ratio * (MAX_SCROLL_STEP_PX - MIN_SCROLL_STEP_PX));
    } else if (clientY > viewportHeight - EDGE_ZONE_PX) {
      const ratio = Math.max(
        0,
        Math.min(1, (clientY - (viewportHeight - EDGE_ZONE_PX)) / EDGE_ZONE_PX),
      );
      nextVelocity = MIN_SCROLL_STEP_PX + ratio * (MAX_SCROLL_STEP_PX - MIN_SCROLL_STEP_PX);
    }

    velocity = nextVelocity;
    if (velocity !== 0 && rafId === null) {
      rafId = window.requestAnimationFrame(tick);
    } else if (velocity === 0 && rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  return { update, stop };
}

export function useSuppressClickAfterDrag() {
  const lastDragEndRef = useRef(0);

  const markDragEnded = useCallback(() => {
    lastDragEndRef.current = performance.now();
  }, []);

  const shouldSuppressClick = useCallback((windowMs = 300) => {
    return performance.now() - lastDragEndRef.current < windowMs;
  }, []);

  return { markDragEnded, shouldSuppressClick };
}

export function isInteractiveTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    Boolean(target.closest('button, a, input, textarea, select, [data-no-drag]'))
  );
}

export interface ActiveDragSessionOptions {
  pointerId: number;
  onMove: (clientX: number, clientY: number) => void;
  onEnd: (clientX: number, clientY: number) => void;
  onCancel: () => void;
}

/**
 * Attaches window-level pointer/touch/keyboard listeners for an active drag
 * and returns a cleanup function that restores body userSelect and removes all listeners.
 */
export function attachActiveDragListeners({
  pointerId,
  onMove,
  onEnd,
  onCancel,
}: ActiveDragSessionOptions): () => void {
  const previousUserSelect = document.body.style.userSelect;
  document.body.style.userSelect = 'none';

  const handlePointerMove = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    onMove(event.clientX, event.clientY);
  };

  const handlePointerUp = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    cleanup();
    onEnd(event.clientX, event.clientY);
  };

  const handlePointerCancel = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    cleanup();
    onCancel();
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      cleanup();
      onCancel();
    }
  };

  const handleTouchMove = (event: TouchEvent) => {
    if (event.cancelable) {
      event.preventDefault();
    }
  };

  function cleanup() {
    document.body.style.userSelect = previousUserSelect;
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointercancel', handlePointerCancel);
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('touchmove', handleTouchMove);
  }

  window.addEventListener('pointermove', handlePointerMove);
  window.addEventListener('pointerup', handlePointerUp);
  window.addEventListener('pointercancel', handlePointerCancel);
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('touchmove', handleTouchMove, { passive: false });

  return cleanup;
}

export interface ThresholdDragOptions {
  pointerId: number;
  startX: number;
  startY: number;
  thresholdPx: number;
  onStart: (clientX: number, clientY: number) => void;
  onMove: (clientX: number, clientY: number) => void;
  onEnd: (clientX: number, clientY: number) => void;
  onCancel: () => void;
}

/**
 * Waits until pointer moves at least `thresholdPx` before activating drag listeners.
 * Returns a cleanup function that aborts any pending or active drag on unmount.
 */
export function startThresholdDrag({
  pointerId,
  startX,
  startY,
  thresholdPx,
  onStart,
  onMove,
  onEnd,
  onCancel,
}: ThresholdDragOptions): () => void {
  let cleanupActive: (() => void) | null = null;
  let finished = false;

  const removePreListeners = () => {
    window.removeEventListener('pointermove', handlePreMove);
    window.removeEventListener('pointerup', handlePreEnd);
    window.removeEventListener('pointercancel', handlePreEnd);
  };

  const handlePreMove = (event: PointerEvent) => {
    if (finished || event.pointerId !== pointerId) return;
    const dist = Math.hypot(event.clientX - startX, event.clientY - startY);
    if (dist < thresholdPx) return;

    removePreListeners();
    onStart(event.clientX, event.clientY);
    cleanupActive = attachActiveDragListeners({
      pointerId,
      onMove,
      onEnd: (x, y) => {
        finished = true;
        onEnd(x, y);
      },
      onCancel: () => {
        finished = true;
        onCancel();
      },
    });
    onMove(event.clientX, event.clientY);
  };

  const handlePreEnd = (event: PointerEvent) => {
    if (finished || event.pointerId !== pointerId) return;
    finished = true;
    removePreListeners();
  };

  window.addEventListener('pointermove', handlePreMove);
  window.addEventListener('pointerup', handlePreEnd);
  window.addEventListener('pointercancel', handlePreEnd);

  return () => {
    finished = true;
    removePreListeners();
    if (cleanupActive) {
      cleanupActive();
      cleanupActive = null;
    }
  };
}

export interface TimelineDragSessionOptions {
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  mouseThresholdPx?: number;
  longPressMs?: number;
  touchDriftCancelPx?: number;
  onStart: (clientX: number, clientY: number) => void;
  onMove: (clientX: number, clientY: number) => void;
  onEnd: (clientX: number, clientY: number) => void;
  onCancel: () => void;
}

/**
 * Initiates drag immediately after `mouseThresholdPx` for mouse, or after `longPressMs`
 * with minimal drift for touch/pen so normal scrolling and taps remain unobstructed.
 */
export function startTimelinePointerDrag({
  pointerId,
  pointerType,
  startX,
  startY,
  mouseThresholdPx = 5,
  longPressMs = 220,
  touchDriftCancelPx = 8,
  onStart,
  onMove,
  onEnd,
  onCancel,
}: TimelineDragSessionOptions): () => void {
  if (pointerType === 'mouse') {
    return startThresholdDrag({
      pointerId,
      startX,
      startY,
      thresholdPx: mouseThresholdPx,
      onStart,
      onMove,
      onEnd,
      onCancel,
    });
  }

  let cleanupActive: (() => void) | null = null;
  let finished = false;
  let lastX = startX;
  let lastY = startY;

  const removePreListeners = () => {
    window.removeEventListener('pointermove', handlePreMove);
    window.removeEventListener('pointerup', handlePreEnd);
    window.removeEventListener('pointercancel', handlePreEnd);
  };

  const timerId = window.setTimeout(() => {
    if (finished) return;
    removePreListeners();
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(12);
    }
    onStart(lastX, lastY);
    cleanupActive = attachActiveDragListeners({
      pointerId,
      onMove,
      onEnd: (x, y) => {
        finished = true;
        onEnd(x, y);
      },
      onCancel: () => {
        finished = true;
        onCancel();
      },
    });
    onMove(lastX, lastY);
  }, longPressMs);

  const handlePreMove = (event: PointerEvent) => {
    if (finished || event.pointerId !== pointerId) return;
    lastX = event.clientX;
    lastY = event.clientY;
    if (Math.hypot(lastX - startX, lastY - startY) >= touchDriftCancelPx) {
      finished = true;
      window.clearTimeout(timerId);
      removePreListeners();
    }
  };

  const handlePreEnd = (event: PointerEvent) => {
    if (finished || event.pointerId !== pointerId) return;
    finished = true;
    window.clearTimeout(timerId);
    removePreListeners();
  };

  window.addEventListener('pointermove', handlePreMove);
  window.addEventListener('pointerup', handlePreEnd);
  window.addEventListener('pointercancel', handlePreEnd);

  return () => {
    finished = true;
    window.clearTimeout(timerId);
    removePreListeners();
    if (cleanupActive) {
      cleanupActive();
      cleanupActive = null;
    }
  };
}

export function findVerticalListDropTarget(
  clientY: number,
  orderedIds: string[],
  getElement: (id: string) => HTMLElement | null | undefined,
  draggedId: string,
): { id: string; edge: 'top' | 'bottom' } | null {
  let candidateId: string | null = null;
  let candidateEdge: 'top' | 'bottom' = 'bottom';

  for (const id of orderedIds) {
    const el = getElement(id);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    if (clientY <= rect.bottom) {
      candidateId = id;
      candidateEdge = clientY < rect.top + rect.height / 2 ? 'top' : 'bottom';
      break;
    }
    candidateId = id;
    candidateEdge = 'bottom';
  }

  if (!candidateId || candidateId === draggedId) {
    return null;
  }

  return { id: candidateId, edge: candidateEdge };
}
