import { Compass, Moon, Sun } from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import type { NavTab } from '../../types/planner';
import { NAV_ITEMS } from './navigation';

interface MobileHeaderProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

export function MobileHeader({ activeTab, onSelectTab }: MobileHeaderProps) {
  const { data, toggleTheme, toggleYearFocus } = usePlanner();
  const isDark = data.preferences.theme === 'dark';
  const isCollapsed = data.preferences.yearFocusCollapsed;
  const currentYear = new Date().getFullYear();
  const currentLabel = NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? 'Planner';

  return (
    <header className="md:hidden sticky top-0 z-20 bg-canvas/90 backdrop-blur-md border-b border-hairline">
      <div className="flex items-center justify-between px-4 h-14">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent-soft border border-hairline">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          </span>
          <span className="font-serif text-lg font-medium text-ink truncate">
            {currentLabel}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void toggleYearFocus()}
            aria-expanded={!isCollapsed}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
              !isCollapsed
                ? 'bg-accent-soft text-accent border-hairline'
                : 'bg-surface text-ink-secondary border-hairline hover:text-ink'
            }`}
          >
            <Compass className="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>{currentYear}</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleTheme()}
            aria-label={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline bg-surface text-ink-secondary hover:text-ink transition-colors cursor-pointer"
          >
            {isDark ? (
              <Moon className="h-4 w-4 text-accent" strokeWidth={1.85} />
            ) : (
              <Sun className="h-4 w-4 text-accent" strokeWidth={1.85} />
            )}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="px-4 pb-3 pt-1 border-t border-hairline bg-sidebar/70">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-surface px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Year Focus · {currentYear}
              </p>
              <p className="text-xs text-ink-secondary truncate">
                Annual intentions &amp; themes appear here (no checkboxes).
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('year')}
              className="shrink-0 text-xs font-medium text-accent hover:text-accent-hover cursor-pointer"
            >
              View
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
