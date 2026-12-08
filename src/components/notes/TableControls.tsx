import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import type { Editor } from '@tiptap/core';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  CopyPlus,
  Eraser,
  GripHorizontal,
  GripVertical,
  MoreHorizontal,
  Plus,
  Trash2,
} from 'lucide-react';
import type { TableAlignment } from '../../utils/noteMarkdown';
import { TableActionsPopover } from './TableActionsPopover';
import {
  appendTableColumn,
  appendTableRow,
  clearTableColumn,
  clearTableRow,
  duplicateTableRow,
  focusTableCell,
  getColumnAlign,
  getTableLocationAtPos,
  getTableLocationFromCellDom,
  moveTableColumn,
  moveTableRow,
  reorderTableColumn,
  reorderTableRow,
  setTableColumnAlign,
  type TableLocation,
} from './tableUtils';

interface TableControlsProps {
  editor: Editor | null;
  containerRef: RefObject<HTMLDivElement | null>;
}

interface TableGeometry {
  wrapperLeft: number;
  wrapperTop: number;
  wrapperWidth: number;
  wrapperHeight: number;
  tableHeight: number;
  floatingPillTop: number;
  colLeft: number;
  colWidth: number;
  colCenterX: number;
  colVisible: boolean;
  rowTop: number;
  rowHeight: number;
  rowCenterY: number;
}

type OpenMenu =
  | { kind: 'row'; x: number; y: number }
  | { kind: 'col'; x: number; y: number }
  | { kind: 'context'; x: number; y: number };

interface ActiveTarget {
  loc: TableLocation;
  cellEl: HTMLTableCellElement;
  wrapperEl: HTMLElement;
  geometry: TableGeometry;
}

interface DragState {
  kind: 'row' | 'col';
  fromIndex: number;
  targetIndex: number;
  indicatorPos: number; // Y relative to container for row, X relative to container for col
}

function measureGeometry(
  containerEl: HTMLElement,
  wrapperEl: HTMLElement,
  cellEl: HTMLTableCellElement,
): TableGeometry {
  const cRect = containerEl.getBoundingClientRect();
  const wRect = wrapperEl.getBoundingClientRect();
  const tableEl = wrapperEl.tagName === 'TABLE' ? wrapperEl : wrapperEl.querySelector('table');
  const tRect = tableEl ? tableEl.getBoundingClientRect() : wRect;
  const cellRect = cellEl.getBoundingClientRect();
  const rowEl = cellEl.closest('tr');
  const rRect = rowEl ? rowEl.getBoundingClientRect() : cellRect;

  const wrapperLeft = wRect.left - cRect.left;
  const wrapperTop = wRect.top - cRect.top;
  const wrapperRight = wrapperLeft + wRect.width;

  const rawColLeft = cellRect.left - cRect.left;
  const rawColRight = cellRect.right - cRect.left;
  const clippedColLeft = Math.max(wrapperLeft, rawColLeft);
  const clippedColRight = Math.min(wrapperRight, rawColRight);
  const colWidth = Math.max(0, clippedColRight - clippedColLeft);

  const rawColCenterX = cellRect.left + cellRect.width / 2 - cRect.left;
  const colVisible = cellRect.right > wRect.left + 8 && cellRect.left < wRect.right - 8;
  const colCenterX = Math.max(wrapperLeft + 18, Math.min(rawColCenterX, wrapperRight - 18));

  const rowTop = rRect.top - cRect.top;
  const rowHeight = rRect.height;
  const rowCenterY = rowTop + rowHeight / 2;
  const tableHeight = Math.min(wRect.height, tRect.height);

  // Float right above the table's top-right edge; if scrolling down a tall table,
  // clamp below the sticky formatting toolbar (~54px from viewport top) so it stays reachable.
  const naturalPillTop = wrapperTop - 36;
  const stickyMinTop = 54 - cRect.top;
  const stickyMaxTop = wrapperTop + tableHeight - 34;
  const floatingPillTop = Math.min(stickyMaxTop, Math.max(naturalPillTop, stickyMinTop));

  return {
    wrapperLeft,
    wrapperTop,
    wrapperWidth: wRect.width,
    wrapperHeight: wRect.height,
    tableHeight,
    floatingPillTop,
    colLeft: clippedColLeft,
    colWidth,
    colCenterX,
    colVisible,
    rowTop,
    rowHeight,
    rowCenterY,
  };
}

function findCellDomForSelection(editor: Editor): HTMLTableCellElement | null {
  try {
    const domAt = editor.view.domAtPos(editor.state.selection.from);
    const node = domAt.node;
    const el = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
    return (el?.closest('td, th') as HTMLTableCellElement | null) ?? null;
  } catch {
    return null;
  }
}

export function TableControls({ editor, containerRef }: TableControlsProps) {
  const [target, setTarget] = useState<ActiveTarget | null>(null);
  const [openMenu, setOpenMenu] = useState<OpenMenu | null>(null);
  const [actionsPopoverAnchor, setActionsPopoverAnchor] = useState<DOMRect | null>(null);
  const [hoveredHandle, setHoveredHandle] = useState<'row' | 'col' | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);

  const hoveredCellRef = useRef<HTMLTableCellElement | null>(null);
  const openMenuRef = useRef<OpenMenu | null>(openMenu);
  openMenuRef.current = openMenu;
  const dragStateRef = useRef<DragState | null>(dragState);
  dragStateRef.current = dragState;
  const didDragRef = useRef(false);
  const leaveTimerRef = useRef<number | null>(null);
  const menuElRef = useRef<HTMLDivElement | null>(null);

  const clearLeaveTimer = useCallback(() => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  }, []);

  const syncTargetFromCell = useCallback(
    (cellEl: HTMLTableCellElement | null) => {
      const containerEl = containerRef.current;
      if (!editor || !containerEl || !cellEl || !cellEl.isConnected) {
        setTarget(null);
        return;
      }
      const wrapperEl =
        (cellEl.closest('.tableWrapper') as HTMLElement | null) ??
        (cellEl.closest('table') as HTMLElement | null);
      if (!wrapperEl) {
        setTarget(null);
        return;
      }
      const loc = getTableLocationFromCellDom(editor, cellEl);
      if (!loc) {
        setTarget(null);
        return;
      }
      setTarget({
        loc,
        cellEl,
        wrapperEl,
        geometry: measureGeometry(containerEl, wrapperEl, cellEl),
      });
    },
    [editor, containerRef],
  );

  const refreshActiveTarget = useCallback(() => {
    if (!editor) {
      setTarget(null);
      return;
    }
    const hovered = hoveredCellRef.current;
    if (hovered && hovered.isConnected) {
      syncTargetFromCell(hovered);
      return;
    }
    if (editor.isActive('table')) {
      const selCell = findCellDomForSelection(editor);
      if (selCell) {
        syncTargetFromCell(selCell);
        return;
      }
    }
    if (!openMenuRef.current && !dragStateRef.current) {
      setTarget(null);
    }
  }, [editor, syncTargetFromCell]);

  // Track mouse hover & right-click inside editor container
  useEffect(() => {
    const containerEl = containerRef.current;
    if (!editor || !containerEl) return;

    const scheduleFallbackToSelection = () => {
      clearLeaveTimer();
      leaveTimerRef.current = window.setTimeout(() => {
        leaveTimerRef.current = null;
        if (openMenuRef.current || dragStateRef.current) return;
        hoveredCellRef.current = null;
        if (editor.isActive('table')) {
          const selCell = findCellDomForSelection(editor);
          syncTargetFromCell(selCell);
        } else {
          setTarget(null);
        }
      }, 140);
    };

    const handleMouseMove = (event: MouseEvent) => {
      if (openMenuRef.current || dragStateRef.current) return;
      const el = event.target as HTMLElement | null;
      if (!el) return;

      // Keep current target while hovering our own table controls
      if (el.closest('[data-table-control]')) {
        clearLeaveTimer();
        return;
      }

      const cellEl = el.closest('td, th') as HTMLTableCellElement | null;
      if (cellEl && containerEl.contains(cellEl)) {
        clearLeaveTimer();
        hoveredCellRef.current = cellEl;
        syncTargetFromCell(cellEl);
      } else {
        scheduleFallbackToSelection();
      }
    };

    const handleMouseLeave = () => {
      if (openMenuRef.current || dragStateRef.current) return;
      scheduleFallbackToSelection();
    };

    const handleContextMenu = (event: MouseEvent) => {
      const el = event.target as HTMLElement | null;
      const cellEl = el?.closest('td, th') as HTMLTableCellElement | null;
      if (!cellEl || !containerEl.contains(cellEl)) return;

      const loc = getTableLocationFromCellDom(editor, cellEl);
      if (!loc) return;

      event.preventDefault();
      clearLeaveTimer();
      hoveredCellRef.current = cellEl;
      syncTargetFromCell(cellEl);
      setOpenMenu({ kind: 'context', x: event.clientX, y: event.clientY });
    };

    const handleScrollOrResize = () => {
      refreshActiveTarget();
    };

    containerEl.addEventListener('mousemove', handleMouseMove);
    containerEl.addEventListener('mouseleave', handleMouseLeave);
    containerEl.addEventListener('contextmenu', handleContextMenu);
    containerEl.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      clearLeaveTimer();
      containerEl.removeEventListener('mousemove', handleMouseMove);
      containerEl.removeEventListener('mouseleave', handleMouseLeave);
      containerEl.removeEventListener('contextmenu', handleContextMenu);
      containerEl.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [editor, containerRef, syncTargetFromCell, refreshActiveTarget, clearLeaveTimer]);

  // Sync with TipTap selection & document updates
  useEffect(() => {
    if (!editor) return;
    const onEditorChange = () => {
      if (editor.isActive('table')) {
        const selCell = findCellDomForSelection(editor);
        if (selCell && (!hoveredCellRef.current || !hoveredCellRef.current.isConnected)) {
          syncTargetFromCell(selCell);
          return;
        }
      }
      refreshActiveTarget();
    };

    editor.on('selectionUpdate', onEditorChange);
    editor.on('transaction', onEditorChange);
    return () => {
      editor.off('selectionUpdate', onEditorChange);
      editor.off('transaction', onEditorChange);
    };
  }, [editor, syncTargetFromCell, refreshActiveTarget]);

  // Close open menu on outside click or Escape
  useEffect(() => {
    if (!openMenu) return;

    const handleMouseDown = (event: MouseEvent) => {
      const el = event.target as HTMLElement | null;
      if (el && (menuElRef.current?.contains(el) || el.closest('[data-table-handle]'))) {
        return;
      }
      setOpenMenu(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpenMenu(null);
        editor?.commands.focus();
      }
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu, editor]);

  const runOnTargetCell = useCallback(
    (action: (freshLoc: TableLocation) => void, options?: { keepOpen?: boolean }) => {
      if (!editor || !target) return;
      const freshLoc =
        (target.cellEl.isConnected
          ? getTableLocationFromCellDom(editor, target.cellEl)
          : null) ?? getTableLocationAtPos(editor, editor.state.selection.from);
      if (!freshLoc) return;

      focusTableCell(editor, freshLoc.cellPos, false);
      action(freshLoc);

      if (!options?.keepOpen) {
        setOpenMenu(null);
      }

      window.requestAnimationFrame(() => {
        hoveredCellRef.current = null;
        const selCell = findCellDomForSelection(editor);
        if (selCell) {
          syncTargetFromCell(selCell);
        } else {
          refreshActiveTarget();
        }
      });
    },
    [editor, target, syncTargetFromCell, refreshActiveTarget],
  );

  // Pointer drag-and-drop for row and column handles
  const startHandleDrag = useCallback(
    (kind: 'row' | 'col', event: ReactPointerEvent<HTMLButtonElement>) => {
      if (!editor || !target || event.button !== 0) return;
      if (kind === 'row' && target.loc.isHeaderRow) return;
      if (kind === 'row' && target.loc.rowCount <= 2) return;
      if (kind === 'col' && target.loc.colCount <= 1) return;

      const containerEl = containerRef.current;
      if (!containerEl) return;

      const startX = event.clientX;
      const startY = event.clientY;
      const fromIndex = kind === 'row' ? target.loc.rowIndex : target.loc.colIndex;
      const tablePos = target.loc.tablePos;
      const focusOtherIndex = kind === 'row' ? target.loc.colIndex : target.loc.rowIndex;
      const wrapperEl = target.wrapperEl;

      const cRect = containerEl.getBoundingClientRect();
      const rowEls = Array.from(wrapperEl.querySelectorAll('tr'));
      const firstRowCells = rowEls[0]
        ? (Array.from(rowEls[0].children).filter(
            (el) => el.tagName === 'TH' || el.tagName === 'TD',
          ) as HTMLElement[])
        : [];

      const rowRects = rowEls.map((tr) => tr.getBoundingClientRect());
      const colRects = firstRowCells.map((cell) => cell.getBoundingClientRect());

      didDragRef.current = false;
      let dragging = false;
      let latestTargetIndex = fromIndex;

      const computeRowDrop = (clientY: number) => {
        // Only body rows (index 1..rowRects.length-1) can be reordered.
        // When inserting before row `r` with `r > fromIndex`, removing `fromIndex`
        // shifts indices down by 1, so the final destination index is `r - 1`.
        for (let r = 1; r < rowRects.length; r += 1) {
          const rect = rowRects[r];
          const midY = rect.top + rect.height / 2;
          if (clientY < midY) {
            const targetIdx = r > fromIndex ? r - 1 : r;
            const indicatorY = rect.top - cRect.top;
            return { targetIdx, indicatorY };
          }
        }
        const lastRect = rowRects[rowRects.length - 1];
        return {
          targetIdx: rowRects.length - 1,
          indicatorY: lastRect ? lastRect.bottom - cRect.top : 0,
        };
      };

      const computeColDrop = (clientX: number) => {
        for (let c = 0; c < colRects.length; c += 1) {
          const rect = colRects[c];
          const midX = rect.left + rect.width / 2;
          if (clientX < midX) {
            const targetIdx = c > fromIndex ? c - 1 : c;
            const indicatorX = rect.left - cRect.left;
            return { targetIdx, indicatorX };
          }
        }
        const lastRect = colRects[colRects.length - 1];
        return {
          targetIdx: colRects.length - 1,
          indicatorX: lastRect ? lastRect.right - cRect.left : 0,
        };
      };

      const handlePointerMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        if (!dragging && Math.hypot(dx, dy) < 5) return;

        if (!dragging) {
          dragging = true;
          didDragRef.current = true;
          setOpenMenu(null);
        }

        if (kind === 'row') {
          const { targetIdx, indicatorY } = computeRowDrop(moveEvent.clientY);
          latestTargetIndex = targetIdx;
          setDragState({
            kind: 'row',
            fromIndex,
            targetIndex: targetIdx,
            indicatorPos: indicatorY,
          });
        } else {
          const { targetIdx, indicatorX } = computeColDrop(moveEvent.clientX);
          latestTargetIndex = targetIdx;
          setDragState({
            kind: 'col',
            fromIndex,
            targetIndex: targetIdx,
            indicatorPos: indicatorX,
          });
        }
      };

      const finishDrag = (commit: boolean) => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
        window.removeEventListener('pointercancel', handlePointerCancel);

        setDragState(null);
        if (commit && dragging && latestTargetIndex !== fromIndex) {
          if (kind === 'row') {
            reorderTableRow(editor, tablePos, fromIndex, latestTargetIndex, focusOtherIndex);
          } else {
            reorderTableColumn(editor, tablePos, fromIndex, latestTargetIndex, focusOtherIndex);
          }
          window.requestAnimationFrame(() => {
            hoveredCellRef.current = null;
            const selCell = findCellDomForSelection(editor);
            if (selCell) syncTargetFromCell(selCell);
          });
        }

        if (dragging) {
          window.setTimeout(() => {
            didDragRef.current = false;
          }, 0);
        }
      };

      const handlePointerUp = () => finishDrag(true);
      const handlePointerCancel = () => finishDrag(false);

      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      window.addEventListener('pointercancel', handlePointerCancel);
    },
    [editor, target, containerRef, syncTargetFromCell],
  );

  const menuStyle = useMemo(() => {
    if (!openMenu) return undefined;
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;
    const width = openMenu.kind === 'context' ? 230 : 214;
    const estimatedHeight = openMenu.kind === 'context' ? 420 : 280;

    const left = Math.max(12, Math.min(openMenu.x, viewportW - width - 12));
    const top =
      openMenu.y + estimatedHeight > viewportH - 12
        ? Math.max(12, openMenu.y - estimatedHeight)
        : Math.max(12, openMenu.y);

    return {
      position: 'fixed' as const,
      left,
      top,
      width,
    };
  }, [openMenu]);

  if (!editor || !target) return null;

  const { loc, geometry } = target;
  const selectionLoc = editor.isActive('table')
    ? getTableLocationAtPos(editor, editor.state.selection.from)
    : null;
  const isCursorInTargetTable = Boolean(selectionLoc && selectionLoc.tablePos === loc.tablePos);
  const selectionAlign = selectionLoc ? getColumnAlign(selectionLoc) : null;

  const activeAlign = getColumnAlign(loc);
  const canMoveRowUp = !loc.isHeaderRow && loc.rowIndex > 1;
  const canMoveRowDown = !loc.isHeaderRow && loc.rowIndex < loc.rowCount - 1;
  const canMoveColLeft = loc.colIndex > 0;
  const canMoveColRight = loc.colIndex < loc.colCount - 1;
  const canDragRow = !loc.isHeaderRow && loc.rowCount > 2;
  const canDragCol = loc.colCount > 1;

  const cycleSelectionColumnAlign = () => {
    if (!selectionLoc) return;
    const order: TableAlignment[] = ['left', 'center', 'right', null];
    const idx = order.indexOf(selectionAlign);
    const next = order[(idx + 1) % order.length];
    setTableColumnAlign(editor, selectionLoc, next);
  };

  const showRowHighlight =
    hoveredHandle === 'row' || openMenu?.kind === 'row' || dragState?.kind === 'row';
  const showColHighlight =
    geometry.colVisible &&
    geometry.colWidth > 0 &&
    (hoveredHandle === 'col' || openMenu?.kind === 'col' || dragState?.kind === 'col');

  const handleAlign = (align: TableAlignment) => {
    runOnTargetCell(
      (freshLoc) => {
        setTableColumnAlign(editor, freshLoc, activeAlign === align ? null : align);
      },
      { keepOpen: true },
    );
  };

  return (
    <>
      {/* Desktop Floating Mini-Pill anchored to active table (clamps below sticky toolbar on tall tables) */}
      {isCursorInTargetTable && selectionLoc && (
        <div
          data-table-control
          role="toolbar"
          aria-label="Table controls"
          onMouseDown={(e) => e.preventDefault()}
          style={{
            position: 'absolute',
            top: geometry.floatingPillTop,
            left: geometry.wrapperLeft + geometry.wrapperWidth,
            transform: 'translateX(-100%)',
          }}
          className="hidden sm:flex z-30 items-center gap-0.5 rounded-xl border border-hairline bg-surface/95 backdrop-blur-sm shadow-md px-1 py-0.5 text-[11px]"
        >
          <button
            type="button"
            onClick={() => editor.chain().focus().addRowAfter().run()}
            aria-label="Insert row below"
            title="Insert row below"
            className="inline-flex h-6 items-center gap-1 rounded-lg px-1.5 text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <BetweenHorizontalEnd className="h-3.5 w-3.5" strokeWidth={1.9} />
            <span>Row</span>
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().addColumnAfter().run()}
            aria-label="Insert column right"
            title="Insert column right"
            className="inline-flex h-6 items-center gap-1 rounded-lg px-1.5 text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <BetweenVerticalEnd className="h-3.5 w-3.5" strokeWidth={1.9} />
            <span>Col</span>
          </button>

          <span className="mx-0.5 h-3.5 w-px bg-hairline shrink-0" aria-hidden="true" />

          <button
            type="button"
            onClick={cycleSelectionColumnAlign}
            aria-label={
              selectionAlign
                ? `Column alignment: ${selectionAlign} (click to cycle)`
                : 'Align column (click to cycle)'
            }
            title={
              selectionAlign
                ? `Column alignment: ${selectionAlign} (click to cycle)`
                : 'Align column (click to cycle)'
            }
            className={`inline-flex h-6 w-6 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              selectionAlign
                ? 'bg-accent-soft text-accent border-accent/30'
                : 'border-transparent text-ink-secondary hover:text-ink hover:bg-surface-subtle'
            }`}
          >
            {selectionAlign === 'center' ? (
              <AlignCenter className="h-3.5 w-3.5" strokeWidth={1.9} />
            ) : selectionAlign === 'right' ? (
              <AlignRight className="h-3.5 w-3.5" strokeWidth={1.9} />
            ) : (
              <AlignLeft className="h-3.5 w-3.5" strokeWidth={1.9} />
            )}
          </button>

          <button
            type="button"
            disabled={selectionLoc.isHeaderRow || selectionLoc.rowCount <= 1}
            onClick={() => editor.chain().focus().deleteRow().run()}
            aria-label="Delete row"
            title={selectionLoc.isHeaderRow ? 'Header row cannot be deleted' : 'Delete row'}
            className={`inline-flex h-6 w-6 items-center justify-center rounded-lg transition-colors ${
              selectionLoc.isHeaderRow || selectionLoc.rowCount <= 1
                ? 'opacity-35 cursor-not-allowed text-ink-muted'
                : 'text-ink-secondary hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />
          </button>

          <button
            type="button"
            data-table-trigger
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setOpenMenu(null);
              setActionsPopoverAnchor((prev) => (prev ? null : rect));
            }}
            aria-label="More table options"
            aria-pressed={Boolean(actionsPopoverAnchor)}
            title="More table options"
            className={`inline-flex h-6 w-6 items-center justify-center rounded-lg transition-colors cursor-pointer ${
              actionsPopoverAnchor
                ? 'bg-accent-soft text-accent'
                : 'text-ink-secondary hover:text-ink hover:bg-surface-subtle'
            }`}
          >
            <MoreHorizontal className="h-3.5 w-3.5" strokeWidth={1.9} />
          </button>
        </div>
      )}

      {/* Mobile Bottom Floating Pill (thumb-reachable above MobileTabBar) */}
      {isCursorInTargetTable && selectionLoc && (
        <div
          data-table-control
          role="toolbar"
          aria-label="Table controls"
          onMouseDown={(e) => e.preventDefault()}
          className="flex sm:hidden fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 items-center gap-1 rounded-2xl border border-hairline bg-surface/95 backdrop-blur-md shadow-xl px-1.5 py-1 text-xs"
        >
          <button
            type="button"
            onClick={() => editor.chain().focus().addRowAfter().run()}
            aria-label="Insert row below"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-ink-secondary active:bg-surface-subtle hover:text-ink transition-colors cursor-pointer"
          >
            <BetweenHorizontalEnd className="h-4 w-4" strokeWidth={1.9} />
            <span>Row</span>
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().addColumnAfter().run()}
            aria-label="Insert column right"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-ink-secondary active:bg-surface-subtle hover:text-ink transition-colors cursor-pointer"
          >
            <BetweenVerticalEnd className="h-4 w-4" strokeWidth={1.9} />
            <span>Col</span>
          </button>

          <span className="h-5 w-px bg-hairline shrink-0" aria-hidden="true" />

          <button
            type="button"
            onClick={cycleSelectionColumnAlign}
            aria-label={
              selectionAlign
                ? `Column alignment: ${selectionAlign} (tap to cycle)`
                : 'Align column (tap to cycle)'
            }
            className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
              selectionAlign
                ? 'bg-accent-soft text-accent border-accent/30'
                : 'border-transparent text-ink-secondary active:bg-surface-subtle'
            }`}
          >
            {selectionAlign === 'center' ? (
              <AlignCenter className="h-4 w-4" strokeWidth={1.9} />
            ) : selectionAlign === 'right' ? (
              <AlignRight className="h-4 w-4" strokeWidth={1.9} />
            ) : (
              <AlignLeft className="h-4 w-4" strokeWidth={1.9} />
            )}
          </button>

          <button
            type="button"
            disabled={selectionLoc.isHeaderRow || selectionLoc.rowCount <= 1}
            onClick={() => editor.chain().focus().deleteRow().run()}
            aria-label="Delete row"
            className={`inline-flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
              selectionLoc.isHeaderRow || selectionLoc.rowCount <= 1
                ? 'opacity-35 cursor-not-allowed text-ink-muted'
                : 'text-ink-secondary active:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer'
            }`}
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.9} />
          </button>

          <button
            type="button"
            data-table-trigger
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setOpenMenu(null);
              setActionsPopoverAnchor((prev) => (prev ? null : rect));
            }}
            aria-label="More table options"
            aria-pressed={Boolean(actionsPopoverAnchor)}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
              actionsPopoverAnchor
                ? 'bg-accent-soft text-accent'
                : 'text-ink-secondary active:bg-surface-subtle'
            }`}
          >
            <MoreHorizontal className="h-4 w-4" strokeWidth={1.9} />
          </button>
        </div>
      )}

      {actionsPopoverAnchor && isCursorInTargetTable && (
        <TableActionsPopover
          editor={editor}
          anchorRect={actionsPopoverAnchor}
          onClose={() => setActionsPopoverAnchor(null)}
        />
      )}

      {/* Visual Row Highlight Overlay */}
      {showRowHighlight && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: geometry.rowTop,
            left: geometry.wrapperLeft,
            width: geometry.wrapperWidth,
            height: geometry.rowHeight,
          }}
          className="pointer-events-none z-10 rounded-[2px] bg-accent/10 ring-1 ring-inset ring-accent/35 transition-all duration-100"
        />
      )}

      {/* Visual Column Highlight Overlay */}
      {showColHighlight && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: geometry.wrapperTop,
            left: geometry.colLeft,
            width: geometry.colWidth,
            height: geometry.tableHeight,
          }}
          className="pointer-events-none z-10 rounded-[2px] bg-accent/10 ring-1 ring-inset ring-accent/35 transition-all duration-100"
        />
      )}

      {/* Drag-and-Drop Insertion Indicator */}
      {dragState?.kind === 'row' && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: dragState.indicatorPos - 1,
            left: geometry.wrapperLeft - 4,
            width: geometry.wrapperWidth + 8,
          }}
          className="pointer-events-none z-30 h-0.5 rounded-full bg-accent shadow-xs"
        />
      )}
      {dragState?.kind === 'col' && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: geometry.wrapperTop - 4,
            left: dragState.indicatorPos - 1,
            height: geometry.wrapperHeight + 8,
          }}
          className="pointer-events-none z-30 w-0.5 rounded-full bg-accent shadow-xs"
        />
      )}

      {/* Top Column Handle (⋯) — click for menu, drag to reorder */}
      {geometry.colVisible && (
        <button
          type="button"
          data-table-control
          data-table-handle
          aria-label="Column options — click for menu or drag to reorder"
          title={canDragCol ? 'Click for options · Drag to reorder column' : 'Column options'}
          onMouseEnter={() => setHoveredHandle('col')}
          onMouseLeave={() => setHoveredHandle((prev) => (prev === 'col' ? null : prev))}
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={(e) => startHandleDrag('col', e)}
          onClick={(e) => {
            if (didDragRef.current) return;
            const rect = e.currentTarget.getBoundingClientRect();
            setOpenMenu((prev) =>
              prev?.kind === 'col' ? null : { kind: 'col', x: rect.left - 80, y: rect.bottom + 6 },
            );
          }}
          style={{
            position: 'absolute',
            top: geometry.wrapperTop - 10,
            left: geometry.colCenterX,
            transform: 'translateX(-50%)',
          }}
          className={`hidden sm:inline-flex z-20 h-4 w-7 items-center justify-center rounded-md border shadow-xs transition-all ${
            canDragCol ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
          } ${
            openMenu?.kind === 'col' || dragState?.kind === 'col'
              ? 'bg-accent-soft text-accent border-accent/45'
              : 'bg-surface text-ink-muted border-hairline hover:bg-accent-soft hover:text-accent hover:border-accent/40'
          }`}
        >
          <GripHorizontal className="h-3 w-3" strokeWidth={2} />
        </button>
      )}

      {/* Left Row Handle (⋮) — click for menu, drag to reorder */}
      <button
        type="button"
        data-table-control
        data-table-handle
        aria-label="Row options — click for menu or drag to reorder"
        title={
          canDragRow
            ? 'Click for options · Drag to reorder row'
            : loc.isHeaderRow
              ? 'Header row options'
              : 'Row options'
        }
        onMouseEnter={() => setHoveredHandle('row')}
        onMouseLeave={() => setHoveredHandle((prev) => (prev === 'row' ? null : prev))}
        onMouseDown={(e) => e.preventDefault()}
        onPointerDown={(e) => startHandleDrag('row', e)}
        onClick={(e) => {
          if (didDragRef.current) return;
          const rect = e.currentTarget.getBoundingClientRect();
          setOpenMenu((prev) =>
            prev?.kind === 'row' ? null : { kind: 'row', x: rect.right + 6, y: rect.top - 8 },
          );
        }}
        style={{
          position: 'absolute',
          top: geometry.rowCenterY,
          left: geometry.wrapperLeft - 10,
          transform: 'translateY(-50%)',
        }}
        className={`hidden sm:inline-flex z-20 h-7 w-4 items-center justify-center rounded-md border shadow-xs transition-all ${
          canDragRow ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
        } ${
          openMenu?.kind === 'row' || dragState?.kind === 'row'
            ? 'bg-accent-soft text-accent border-accent/45'
            : 'bg-surface text-ink-muted border-hairline hover:bg-accent-soft hover:text-accent hover:border-accent/40'
        }`}
      >
        <GripVertical className="h-3 w-3" strokeWidth={2} />
      </button>

      {/* Right Edge '+' Add Column Strip (flush hover-bridge, zero dead gap) */}
      <div
        data-table-control
        style={{
          position: 'absolute',
          top: geometry.wrapperTop,
          left: geometry.wrapperLeft + geometry.wrapperWidth,
          height: geometry.tableHeight,
          width: 24,
        }}
        className="z-10 pl-1 flex items-stretch"
      >
        <button
          type="button"
          aria-label="Add column"
          title="Add column"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setOpenMenu(null);
            appendTableColumn(editor, loc.tablePos);
            window.requestAnimationFrame(() => {
              hoveredCellRef.current = null;
              refreshActiveTarget();
            });
          }}
          className="w-full inline-flex items-center justify-center rounded-lg bg-surface-subtle/75 text-ink-muted/85 hover:bg-accent-soft hover:text-accent border border-transparent hover:border-accent/30 transition-colors cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
        </button>
      </div>

      {/* Bottom Edge '+' Add Row Strip (flush hover-bridge, zero dead gap) */}
      <div
        data-table-control
        style={{
          position: 'absolute',
          top: geometry.wrapperTop + geometry.wrapperHeight,
          left: geometry.wrapperLeft,
          width: geometry.wrapperWidth,
          height: 28,
        }}
        className="z-10 pt-1 flex items-stretch"
      >
        <button
          type="button"
          aria-label="Add row"
          title="Add row"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setOpenMenu(null);
            appendTableRow(editor, loc.tablePos);
            window.requestAnimationFrame(() => {
              hoveredCellRef.current = null;
              refreshActiveTarget();
            });
          }}
          className="group w-full inline-flex items-center justify-center gap-1 rounded-lg bg-surface-subtle/75 text-ink-muted/85 hover:bg-accent-soft hover:text-accent border border-transparent hover:border-accent/30 transition-colors cursor-pointer text-[11px] font-medium"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
          <span className="hidden sm:inline opacity-0 group-hover:opacity-100 transition-opacity">
            Add row
          </span>
        </button>
      </div>

      {/* Popover / Context Menu */}
      {openMenu && menuStyle && (
        <div
          ref={menuElRef}
          data-table-control
          role="menu"
          style={menuStyle}
          onMouseDown={(e) => e.preventDefault()}
          className="z-50 rounded-xl border border-hairline bg-surface shadow-xl py-1.5 text-xs text-ink"
        >
          {(openMenu.kind === 'col' || openMenu.kind === 'context') && (
            <>
              <div className="px-2.5 pt-0.5 pb-1.5">
                <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                  Align column
                </p>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface-subtle p-0.5">
                  {(
                    [
                      { value: 'left', label: 'Left', icon: <AlignLeft className="h-3.5 w-3.5" /> },
                      {
                        value: 'center',
                        label: 'Center',
                        icon: <AlignCenter className="h-3.5 w-3.5" />,
                      },
                      {
                        value: 'right',
                        label: 'Right',
                        icon: <AlignRight className="h-3.5 w-3.5" />,
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleAlign(opt.value)}
                      title={`Align ${opt.label.toLowerCase()}`}
                      aria-pressed={activeAlign === opt.value}
                      className={`inline-flex h-6 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                        activeAlign === opt.value
                          ? 'bg-accent-soft text-accent border-accent/30 shadow-2xs'
                          : 'border-transparent text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {opt.icon}
                    </button>
                  ))}
                </div>
              </div>
              <div className="my-1 h-px bg-hairline" />
            </>
          )}

          {(openMenu.kind === 'row' || openMenu.kind === 'context') && (
            <>
              {openMenu.kind === 'context' && (
                <p className="px-3 pt-0.5 pb-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                  Row
                </p>
              )}
              <MenuItem
                icon={<BetweenHorizontalStart className="h-3.5 w-3.5" />}
                label="Insert row above"
                disabled={loc.isHeaderRow}
                disabledTitle="Header row stays at the top"
                onClick={() => runOnTargetCell(() => editor.chain().focus().addRowBefore().run())}
              />
              <MenuItem
                icon={<BetweenHorizontalEnd className="h-3.5 w-3.5" />}
                label="Insert row below"
                onClick={() => runOnTargetCell(() => editor.chain().focus().addRowAfter().run())}
              />
              <MenuItem
                icon={<CopyPlus className="h-3.5 w-3.5" />}
                label="Duplicate row"
                disabled={loc.isHeaderRow}
                disabledTitle="Header row cannot be duplicated"
                onClick={() =>
                  runOnTargetCell((fresh) => duplicateTableRow(editor, fresh), { keepOpen: true })
                }
              />
              <MenuItem
                icon={<ArrowUp className="h-3.5 w-3.5" />}
                label="Move row up"
                disabled={!canMoveRowUp}
                disabledTitle={loc.isHeaderRow ? 'Header row stays at the top' : undefined}
                onClick={() =>
                  runOnTargetCell((fresh) => moveTableRow(editor, fresh, 'up'), { keepOpen: true })
                }
              />
              <MenuItem
                icon={<ArrowDown className="h-3.5 w-3.5" />}
                label="Move row down"
                disabled={!canMoveRowDown}
                disabledTitle={loc.isHeaderRow ? 'Header row stays at the top' : undefined}
                onClick={() =>
                  runOnTargetCell((fresh) => moveTableRow(editor, fresh, 'down'), {
                    keepOpen: true,
                  })
                }
              />
              <MenuItem
                icon={<Eraser className="h-3.5 w-3.5" />}
                label="Clear row"
                onClick={() => runOnTargetCell((fresh) => clearTableRow(editor, fresh))}
              />
              <MenuItem
                icon={<Trash2 className="h-3.5 w-3.5" />}
                label="Delete row"
                danger
                disabled={loc.isHeaderRow || loc.rowCount <= 1}
                disabledTitle={loc.isHeaderRow ? 'Header row cannot be deleted' : undefined}
                onClick={() => runOnTargetCell(() => editor.chain().focus().deleteRow().run())}
              />
            </>
          )}

          {openMenu.kind === 'context' && <div className="my-1 h-px bg-hairline" />}

          {(openMenu.kind === 'col' || openMenu.kind === 'context') && (
            <>
              {openMenu.kind === 'context' && (
                <p className="px-3 pt-0.5 pb-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                  Column
                </p>
              )}
              <MenuItem
                icon={<BetweenVerticalStart className="h-3.5 w-3.5" />}
                label="Insert column left"
                onClick={() =>
                  runOnTargetCell(() => editor.chain().focus().addColumnBefore().run())
                }
              />
              <MenuItem
                icon={<BetweenVerticalEnd className="h-3.5 w-3.5" />}
                label="Insert column right"
                onClick={() => runOnTargetCell(() => editor.chain().focus().addColumnAfter().run())}
              />
              <MenuItem
                icon={<ArrowLeft className="h-3.5 w-3.5" />}
                label="Move column left"
                disabled={!canMoveColLeft}
                onClick={() =>
                  runOnTargetCell((fresh) => moveTableColumn(editor, fresh, 'left'), {
                    keepOpen: true,
                  })
                }
              />
              <MenuItem
                icon={<ArrowRight className="h-3.5 w-3.5" />}
                label="Move column right"
                disabled={!canMoveColRight}
                onClick={() =>
                  runOnTargetCell((fresh) => moveTableColumn(editor, fresh, 'right'), {
                    keepOpen: true,
                  })
                }
              />
              <MenuItem
                icon={<Eraser className="h-3.5 w-3.5" />}
                label="Clear column"
                onClick={() => runOnTargetCell((fresh) => clearTableColumn(editor, fresh))}
              />
              <MenuItem
                icon={<Trash2 className="h-3.5 w-3.5" />}
                label="Delete column"
                danger
                disabled={loc.colCount <= 1}
                onClick={() => runOnTargetCell(() => editor.chain().focus().deleteColumn().run())}
              />
            </>
          )}

          {openMenu.kind === 'context' && (
            <>
              <div className="my-1 h-px bg-hairline" />
              <p className="px-3 pt-0.5 pb-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                Table
              </p>
              <MenuItem
                icon={<Trash2 className="h-3.5 w-3.5" />}
                label="Delete table"
                danger
                onClick={() => runOnTargetCell(() => editor.chain().focus().deleteTable().run())}
              />
            </>
          )}
        </div>
      )}
    </>
  );
}

interface MenuItemProps {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  disabledTitle?: string;
  danger?: boolean;
}

function MenuItem({ icon, label, onClick, disabled, disabledTitle, danger }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      title={disabled ? disabledTitle : undefined}
      onClick={onClick}
      className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left transition-colors ${
        disabled
          ? 'opacity-35 cursor-not-allowed text-ink-muted'
          : danger
            ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer'
            : 'text-ink hover:bg-surface-subtle cursor-pointer'
      }`}
    >
      <span className="shrink-0 opacity-80">{icon}</span>
      <span className="flex-1 truncate">{label}</span>
    </button>
  );
}
