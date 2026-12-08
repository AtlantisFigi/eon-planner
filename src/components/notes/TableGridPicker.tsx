import { useEffect, useMemo, useRef, useState } from 'react';

interface TableGridPickerProps {
  anchorRect: DOMRect;
  onSelect: (rows: number, cols: number) => void;
  onClose: () => void;
}

const MAX_ROWS = 6;
const MAX_COLS = 6;

export function TableGridPicker({ anchorRect, onSelect, onClose }: TableGridPickerProps) {
  const [selected, setSelected] = useState<{ rows: number; cols: number }>({ rows: 3, cols: 3 });
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (containerRef.current?.contains(target) || target.closest('[data-table-trigger]'))) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const style = useMemo(() => {
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;
    const width = 186;
    const estimatedHeight = 204;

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

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label="Insert table"
      style={style}
      onMouseDown={(e) => e.preventDefault()}
      className="z-50 rounded-xl border border-hairline bg-surface shadow-xl p-2.5 text-xs text-ink"
    >
      <div className="flex items-center justify-between mb-2 px-0.5">
        <span className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">
          Insert table
        </span>
        <span className="text-[11px] font-medium tabular-nums text-accent">
          {selected.rows} × {selected.cols}
        </span>
      </div>

      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${MAX_COLS}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: MAX_ROWS }).map((_, rIdx) => {
          const rowNum = rIdx + 1;
          return Array.from({ length: MAX_COLS }).map((__, cIdx) => {
            const colNum = cIdx + 1;
            const effectiveRows = Math.max(2, rowNum);
            const isHighlighted = rowNum <= selected.rows && colNum <= selected.cols;
            const isHeaderCell = rIdx === 0 && isHighlighted;

            return (
              <button
                key={`${rowNum}-${colNum}`}
                type="button"
                aria-label={`Insert ${effectiveRows} by ${colNum} table`}
                onMouseEnter={() => setSelected({ rows: effectiveRows, cols: colNum })}
                onFocus={() => setSelected({ rows: effectiveRows, cols: colNum })}
                onClick={() => onSelect(effectiveRows, colNum)}
                className={`h-5 w-5 rounded-[4px] border transition-colors cursor-pointer ${
                  isHeaderCell
                    ? 'bg-accent/30 border-accent/60'
                    : isHighlighted
                      ? 'bg-accent-soft border-accent/45'
                      : 'bg-canvas border-hairline hover:border-accent/40'
                }`}
              />
            );
          });
        })}
      </div>

      <p className="mt-2 px-0.5 text-[11px] text-ink-muted">
        Header + {selected.rows - 1} {selected.rows - 1 === 1 ? 'row' : 'rows'}, {selected.cols}{' '}
        {selected.cols === 1 ? 'col' : 'cols'}
      </p>
    </div>
  );
}
