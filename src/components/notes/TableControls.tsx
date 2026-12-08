import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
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
  GripHorizontal,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';
import type { TableAlignment } from '../../utils/noteMarkdown';
import {
  appendTableColumn,
  appendTableRow,
  focusTableCell,
  getColumnAlign,
  getTableLocationAtPos,
  getTableLocationFromCellDom,
  moveTableColumn,
  moveTableRow,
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
  colCenterX: number;
  colVisible: boolean;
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

function measureGeometry(
  containerEl: HTMLElement,
  wrapperEl: HTMLElement,
  cellEl: HTMLTableCellElement,
): TableGeometry {
  const cRect = containerEl.getBoundingClientRect();
  const wRect = wrapperEl.getBoundingClientRect();
  const cellRect = cellEl.getBoundingClientRect();
  const rowEl = cellEl.closest('tr');
  const rRect = rowEl ? rowEl.getBoundingClientRect() : cellRect;

  const wrapperLeft = wRect.left - cRect.left;
  const wrapperTop = wRect.top - cRect.top;
  const rawColCenterX = cellRect.left + cellRect.width / 2 - cRect.left;
  const colVisible =
    cellRect.right > wRect.left + 8 && cellRect.left < wRect.right - 8;
  const colCenterX = Math.max(
    wrapperLeft + 18,
    Math.min(rawColCenterX, wrapperLeft + wRect.width - 18),
  );
  const rowCenterY = rRect.top + rRect.height / 2 - cRect.top;

  return {
    wrapperLeft,
    wrapperTop,
    wrapperWidth: wRect.width,
    wrapperHeight: wRect.height,
    colCenterX,
    colVisible,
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

  const hoveredCellRef = useRef<HTMLTableCellElement | null>(null);
  const openMenuRef = useRef<OpenMenu | null>(openMenu);
  openMenuRef.current = openMenu;
  const menuElRef = useRef<HTMLDivElement | null>(null);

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
    if (!openMenuRef.current) {
      setTarget(null);
    }
  }, [editor, syncTargetFromCell]);

  // Track mouse hover & right-click inside editor container
  useEffect(() => {
    const containerEl = containerRef.current;
    if (!editor || !containerEl) return;

    const handleMouseMove = (event: MouseEvent) => {
      if (openMenuRef.current) return;
      const el = event.target as HTMLElement | null;
      if (!el) return;

      // Keep current target while hovering our own table controls
      if (el.closest('[data-table-control]')) return;

      const cellEl = el.closest('td, th') as HTMLTableCellElement | null;
      if (cellEl && containerEl.contains(cellEl)) {
        hoveredCellRef.current = cellEl;
        syncTargetFromCell(cellEl);
      } else {
        hoveredCellRef.current = null;
        if (editor.isActive('table')) {
          const selCell = findCellDomForSelection(editor);
          syncTargetFromCell(selCell);
        } else {
          setTarget(null);
        }
      }
    };

    const handleMouseLeave = () => {
      if (openMenuRef.current) return;
      hoveredCellRef.current = null;
      if (editor.isActive('table')) {
        const selCell = findCellDomForSelection(editor);
        syncTargetFromCell(selCell);
      } else {
        setTarget(null);
      }
    };

    const handleContextMenu = (event: MouseEvent) => {
      const el = event.target as HTMLElement | null;
      const cellEl = el?.closest('td, th') as HTMLTableCellElement | null;
      if (!cellEl || !containerEl.contains(cellEl)) return;

      const loc = getTableLocationFromCellDom(editor, cellEl);
      if (!loc) return;

      event.preventDefault();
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
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      containerEl.removeEventListener('mousemove', handleMouseMove);
      containerEl.removeEventListener('mouseleave', handleMouseLeave);
      containerEl.removeEventListener('contextmenu', handleContextMenu);
      containerEl.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [editor, containerRef, syncTargetFromCell, refreshActiveTarget]);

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
    (action: (freshLoc: TableLocation) => void) => {
      if (!editor || !target) return;
      const freshLoc =
        (target.cellEl.isConnected
          ? getTableLocationFromCellDom(editor, target.cellEl)
          : null) ?? getTableLocationAtPos(editor, editor.state.selection.from);
      if (!freshLoc) return;

      focusTableCell(editor, freshLoc.cellPos, false);
      action(freshLoc);
      setOpenMenu(null);
      window.requestAnimationFrame(() => {
        hoveredCellRef.current = null;
        refreshActiveTarget();
      });
    },
    [editor, target, refreshActiveTarget],
  );

  const menuStyle = useMemo(() => {
    if (!openMenu) return undefined;
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;
    const width = openMenu.kind === 'context' ? 224 : 210;
    const estimatedHeight = openMenu.kind === 'context' ? 350 : 240;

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
  const activeAlign = getColumnAlign(loc);
  const canMoveRowUp = !loc.isHeaderRow && loc.rowIndex > 1;
  const canMoveRowDown = !loc.isHeaderRow && loc.rowIndex < loc.rowCount - 1;
  const canMoveColLeft = loc.colIndex > 0;
  const canMoveColRight = loc.colIndex < loc.colCount - 1;

  const handleAlign = (align: TableAlignment) => {
    runOnTargetCell((freshLoc) => {
      setTableColumnAlign(editor, freshLoc, activeAlign === align ? null : align);
    });
  };

  return (
    <>
      {/* Top Column Handle (⋯) */}
      {geometry.colVisible && (
        <button
          type="button"
          data-table-control
          data-table-handle
          aria-label="Column options"
          title="Column options"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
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
          className={`z-20 inline-flex h-4 w-7 items-center justify-center rounded-md border shadow-xs transition-all cursor-pointer ${
            openMenu?.kind === 'col'
              ? 'bg-accent-soft text-accent border-accent/40'
              : 'bg-surface text-ink-muted border-hairline hover:bg-accent-soft hover:text-accent hover:border-accent/40'
          }`}
        >
          <GripHorizontal className="h-3 w-3" strokeWidth={2} />
        </button>
      )}

      {/* Left Row Handle (⋮) */}
      <button
        type="button"
        data-table-control
        data-table-handle
        aria-label="Row options"
        title="Row options"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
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
        className={`z-20 inline-flex h-7 w-4 items-center justify-center rounded-md border shadow-xs transition-all cursor-pointer ${
          openMenu?.kind === 'row'
            ? 'bg-accent-soft text-accent border-accent/40'
            : 'bg-surface text-ink-muted border-hairline hover:bg-accent-soft hover:text-accent hover:border-accent/40'
        }`}
      >
        <GripVertical className="h-3 w-3" strokeWidth={2} />
      </button>

      {/* Right Edge '+' Add Column Strip */}
      <button
        type="button"
        data-table-control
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
        style={{
          position: 'absolute',
          top: geometry.wrapperTop,
          left: geometry.wrapperLeft + geometry.wrapperWidth + 4,
          height: geometry.wrapperHeight,
          width: 18,
        }}
        className="z-10 inline-flex items-center justify-center rounded-lg bg-surface-subtle/70 text-ink-muted/80 hover:bg-accent-soft hover:text-accent border border-transparent hover:border-accent/30 transition-colors cursor-pointer"
      >
        <Plus className="h-3 w-3" strokeWidth={2.2} />
      </button>

      {/* Bottom Edge '+' Add Row Strip */}
      <button
        type="button"
        data-table-control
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
        style={{
          position: 'absolute',
          top: geometry.wrapperTop + geometry.wrapperHeight + 4,
          left: geometry.wrapperLeft,
          width: geometry.wrapperWidth,
          height: 18,
        }}
        className="z-10 inline-flex items-center justify-center rounded-lg bg-surface-subtle/70 text-ink-muted/80 hover:bg-accent-soft hover:text-accent border border-transparent hover:border-accent/30 transition-colors cursor-pointer"
      >
        <Plus className="h-3 w-3" strokeWidth={2.2} />
      </button>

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
                      className={`inline-flex h-6 items-center justify-center rounded-md transition-colors cursor-pointer ${
                        activeAlign === opt.value
                          ? 'bg-surface text-accent shadow-2xs'
                          : 'text-ink-secondary hover:text-ink'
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
              <MenuItem
                icon={<BetweenHorizontalStart className="h-3.5 w-3.5" />}
                label="Insert row above"
                disabled={loc.isHeaderRow}
                onClick={() => runOnTargetCell(() => editor.chain().focus().addRowBefore().run())}
              />
              <MenuItem
                icon={<BetweenHorizontalEnd className="h-3.5 w-3.5" />}
                label="Insert row below"
                onClick={() => runOnTargetCell(() => editor.chain().focus().addRowAfter().run())}
              />
              <MenuItem
                icon={<ArrowUp className="h-3.5 w-3.5" />}
                label="Move row up"
                disabled={!canMoveRowUp}
                onClick={() => runOnTargetCell((fresh) => moveTableRow(editor, fresh, 'up'))}
              />
              <MenuItem
                icon={<ArrowDown className="h-3.5 w-3.5" />}
                label="Move row down"
                disabled={!canMoveRowDown}
                onClick={() => runOnTargetCell((fresh) => moveTableRow(editor, fresh, 'down'))}
              />
              <MenuItem
                icon={<Trash2 className="h-3.5 w-3.5" />}
                label="Delete row"
                danger
                disabled={loc.isHeaderRow || loc.rowCount <= 1}
                onClick={() => runOnTargetCell(() => editor.chain().focus().deleteRow().run())}
              />
            </>
          )}

          {openMenu.kind === 'context' && <div className="my-1 h-px bg-hairline" />}

          {(openMenu.kind === 'col' || openMenu.kind === 'context') && (
            <>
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
                onClick={() => runOnTargetCell((fresh) => moveTableColumn(editor, fresh, 'left'))}
              />
              <MenuItem
                icon={<ArrowRight className="h-3.5 w-3.5" />}
                label="Move column right"
                disabled={!canMoveColRight}
                onClick={() => runOnTargetCell((fresh) => moveTableColumn(editor, fresh, 'right'))}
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

          <div className="my-1 h-px bg-hairline" />
          <MenuItem
            icon={<Trash2 className="h-3.5 w-3.5" />}
            label="Delete table"
            danger
            onClick={() => runOnTargetCell(() => editor.chain().focus().deleteTable().run())}
          />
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
  danger?: boolean;
}

function MenuItem({ icon, label, onClick, disabled, danger }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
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
