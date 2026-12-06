import type { ReactNode } from 'react';

export interface PopupMenuItem {
  id: string;
  label: string;
  description?: string;
  icon?: ReactNode;
  accent?: boolean;
}

interface EditorPopupMenuProps {
  title: string;
  items: PopupMenuItem[];
  selectedIndex: number;
  rect: DOMRect | null;
  onSelect: (index: number) => void;
  onHover: (index: number) => void;
}

export function EditorPopupMenu({
  title,
  items,
  selectedIndex,
  rect,
  onSelect,
  onHover,
}: EditorPopupMenuProps) {
  if (!rect || items.length === 0) return null;

  const menuWidth = 272;
  const estimatedHeight = Math.min(280, items.length * 40 + 36);
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 768;

  const left = Math.max(12, Math.min(rect.left, viewportWidth - menuWidth - 12));
  const spaceBelow = viewportHeight - rect.bottom;
  const openAbove = spaceBelow < estimatedHeight + 16 && rect.top > estimatedHeight + 16;
  const top = openAbove ? Math.max(12, rect.top - estimatedHeight - 6) : rect.bottom + 6;

  return (
    <div
      role="listbox"
      aria-label={title}
      style={{
        position: 'fixed',
        top,
        left,
        width: menuWidth,
      }}
      className="z-50 rounded-xl border border-hairline bg-surface shadow-xl py-1 overflow-hidden max-h-[280px] overflow-y-auto"
    >
      <p className="px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
        {title}
      </p>

      {items.map((item, idx) => {
        const isSelected = idx === selectedIndex;
        return (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={isSelected}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(idx);
            }}
            onMouseEnter={() => onHover(idx)}
            className={`w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
              isSelected
                ? 'bg-accent-soft text-accent font-medium'
                : item.accent
                  ? 'text-accent hover:bg-surface-subtle'
                  : 'text-ink hover:bg-surface-subtle'
            }`}
          >
            {item.icon && <span className="shrink-0 opacity-80">{item.icon}</span>}
            <span className="flex-1 min-w-0">
              <span className="block truncate">{item.label}</span>
              {item.description && (
                <span className="block truncate text-[11px] text-ink-muted font-normal">
                  {item.description}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
