import { useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BetweenHorizontalEnd,
  BetweenVerticalEnd,
  CopyPlus,
  CornerDownLeft,
  Trash2,
} from 'lucide-react';
import type { TableAlignment } from '../../utils/noteMarkdown';
import {
  duplicateTableRow,
  exitTableBelow,
  getColumnAlign,
  getTableLocationAtPos,
  setTableColumnAlign,
} from './tableUtils';

interface TableActionsPopoverProps {
  editor: Editor;
  anchorRect: DOMRect;
  onClose: () => void;
}

export function TableActionsPopover({ editor, anchorRect, onClose }: TableActionsPopoverProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [confirmDeleteTable, setConfirmDeleteTable] = useState(false);

  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (containerRef.current?.contains(target) || target.closest('[data-table-trigger]'))
      ) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        editor.commands.focus();
      }
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, editor]);

  const style = useMemo(() => {
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;
    const width = 228;
    const estimatedHeight = 320;

    const left = Math.max(12, Math.min(anchorRect.left, viewportW - width - 12));
    const top =
      anchorRect.bottom + 6 + estimatedHeight > viewportH - 12
        ? Math.max(12, anchorRect.top - estimatedHeight - 6)
        : Math.max(12, anchorRect.bottom + 6);

    return {
      position: 'fixed' as const,
      left,
      top,
      width,
    };
  }, [anchorRect]);

  const loc = getTableLocationAtPos(editor, editor.state.selection.from);
  if (!loc) return null;

  const activeAlign = getColumnAlign(loc);

  const handleAlign = (align: TableAlignment) => {
    setConfirmDeleteTable(false);
    setTableColumnAlign(editor, loc, activeAlign === align ? null : align);
  };

  return (
    <div
      ref={containerRef}
      role="menu"
      aria-label="Table options"
      style={style}
      onMouseDown={(e) => e.preventDefault()}
      className="z-50 rounded-xl border border-hairline bg-surface shadow-xl py-1.5 text-xs text-ink"
    >
      <div className="px-2.5 pt-0.5 pb-1.5">
        <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
          Align column
        </p>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface-subtle p-0.5">
          {(
            [
              { value: 'left', label: 'Left', icon: <AlignLeft className="h-3.5 w-3.5" /> },
              { value: 'center', label: 'Center', icon: <AlignCenter className="h-3.5 w-3.5" /> },
              { value: 'right', label: 'Right', icon: <AlignRight className="h-3.5 w-3.5" /> },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleAlign(opt.value)}
              title={`Align ${opt.label.toLowerCase()}`}
              aria-pressed={activeAlign === opt.value}
              className={`inline-flex h-7 items-center justify-center rounded-md border transition-colors cursor-pointer ${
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

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          editor.chain().focus().addRowAfter().run();
          onClose();
        }}
        className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-ink hover:bg-surface-subtle cursor-pointer transition-colors"
      >
        <BetweenHorizontalEnd className="h-3.5 w-3.5 shrink-0 opacity-80" />
        <span className="flex-1 truncate">Insert row below</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          editor.chain().focus().addColumnAfter().run();
          onClose();
        }}
        className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-ink hover:bg-surface-subtle cursor-pointer transition-colors"
      >
        <BetweenVerticalEnd className="h-3.5 w-3.5 shrink-0 opacity-80" />
        <span className="flex-1 truncate">Insert column right</span>
      </button>

      <button
        type="button"
        role="menuitem"
        disabled={loc.isHeaderRow}
        title={loc.isHeaderRow ? 'Header row cannot be duplicated' : undefined}
        onClick={() => {
          duplicateTableRow(editor, loc);
          onClose();
        }}
        className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left transition-colors ${
          loc.isHeaderRow
            ? 'opacity-35 cursor-not-allowed text-ink-muted'
            : 'text-ink hover:bg-surface-subtle cursor-pointer'
        }`}
      >
        <CopyPlus className="h-3.5 w-3.5 shrink-0 opacity-80" />
        <span className="flex-1 truncate">Duplicate row</span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          exitTableBelow(editor, loc.tablePos);
          onClose();
        }}
        className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-ink hover:bg-surface-subtle cursor-pointer transition-colors"
      >
        <CornerDownLeft className="h-3.5 w-3.5 shrink-0 opacity-80" />
        <span className="flex-1 truncate">Exit table below</span>
        <span className="text-[10px] text-ink-muted">Ctrl+↵</span>
      </button>

      <div className="my-1 h-px bg-hairline" />

      <button
        type="button"
        role="menuitem"
        disabled={loc.isHeaderRow || loc.rowCount <= 1}
        title={loc.isHeaderRow ? 'Header row cannot be deleted' : undefined}
        onClick={() => {
          editor.chain().focus().deleteRow().run();
          onClose();
        }}
        className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left transition-colors ${
          loc.isHeaderRow || loc.rowCount <= 1
            ? 'opacity-35 cursor-not-allowed text-ink-muted'
            : 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer'
        }`}
      >
        <Trash2 className="h-3.5 w-3.5 shrink-0 opacity-80" />
        <span className="flex-1 truncate">Delete row</span>
      </button>

      <button
        type="button"
        role="menuitem"
        disabled={loc.colCount <= 1}
        onClick={() => {
          editor.chain().focus().deleteColumn().run();
          onClose();
        }}
        className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left transition-colors ${
          loc.colCount <= 1
            ? 'opacity-35 cursor-not-allowed text-ink-muted'
            : 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer'
        }`}
      >
        <Trash2 className="h-3.5 w-3.5 shrink-0 opacity-80" />
        <span className="flex-1 truncate">Delete column</span>
      </button>

      <div className="my-1 h-px bg-hairline" />

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          if (!confirmDeleteTable) {
            setConfirmDeleteTable(true);
            return;
          }
          editor.chain().focus().deleteTable().run();
          onClose();
        }}
        className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left transition-colors cursor-pointer ${
          confirmDeleteTable
            ? 'bg-rose-600 text-white font-medium hover:bg-rose-700'
            : 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
        }`}
      >
        <Trash2 className="h-3.5 w-3.5 shrink-0 opacity-90" />
        <span className="flex-1 truncate">
          {confirmDeleteTable ? 'Click again to delete table' : 'Delete table'}
        </span>
      </button>
    </div>
  );
}
