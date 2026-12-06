import { Moon, Sun } from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import type { NavTab } from '../../types/planner';
import { NAV_ITEMS } from './navigation';

interface MobileHeaderProps {
  activeTab: NavTab;
}

export function MobileHeader({ activeTab }: MobileHeaderProps) {
  const { data, toggleTheme } = usePlanner();
  const isDark = data.preferences.theme === 'dark';
  const currentLabel = NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? 'Eon';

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
    </header>
  );
}
