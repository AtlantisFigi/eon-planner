import { ChevronDown, ChevronRight, Compass, Moon, Sun } from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import type { NavTab } from '../../types/planner';
import { NAV_ITEMS, formatHeaderDate } from './navigation';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

export function Sidebar({ activeTab, onSelectTab }: SidebarProps) {
  const { data, toggleTheme, toggleYearFocus } = usePlanner();
  const isDark = data.preferences.theme === 'dark';
  const isCollapsed = data.preferences.yearFocusCollapsed;
  const currentYear = new Date().getFullYear();

  return (
    <aside className="hidden md:flex md:w-64 md:shrink-0 md:flex-col bg-sidebar border-r border-hairline h-screen sticky top-0 select-none">
      <div className="px-5 pt-6 pb-5 border-b border-hairline">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent border border-hairline">
            <span className="h-2 w-2 rounded-full bg-accent" />
          </span>
          <span className="font-serif text-xl font-medium tracking-tight text-ink">
            Planner
          </span>
        </div>
        <p className="mt-2 text-xs text-ink-muted">{formatHeaderDate()}</p>
      </div>

      <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer ${
                isActive
                  ? 'bg-accent-soft text-accent font-medium'
                  : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={1.85} />
              <span>{item.label}</span>
            </button>
          );
        })}

        <div className="pt-4 mt-4 border-t border-hairline">
          <button
            type="button"
            onClick={() => void toggleYearFocus()}
            aria-expanded={!isCollapsed}
            className="w-full flex items-center justify-between px-3 py-1.5 rounded-md text-xs font-medium uppercase tracking-wider text-ink-muted hover:text-ink-secondary transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Compass className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>Year Focus · {currentYear}</span>
            </span>
            {isCollapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {!isCollapsed && (
            <div className="mt-2 mx-1 rounded-xl border border-hairline bg-surface p-3">
              <p className="text-xs leading-relaxed text-ink-secondary">
                Annual intentions and themes stay gently in sight here — without checkboxes.
              </p>
              <button
                type="button"
                onClick={() => onSelectTab('year')}
                className="mt-2 inline-flex items-center text-xs font-medium text-accent hover:text-accent-hover transition-colors cursor-pointer"
              >
                Open Year view →
              </button>
            </div>
          )}
        </div>
      </nav>

      <div className="p-3 border-t border-hairline">
        <button
          type="button"
          onClick={() => void toggleTheme()}
          className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-ink-secondary hover:bg-surface-subtle hover:text-ink transition-colors cursor-pointer"
          aria-label={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
        >
          <span className="flex items-center gap-2.5">
            {isDark ? (
              <Moon className="h-4 w-4 text-accent" strokeWidth={1.85} />
            ) : (
              <Sun className="h-4 w-4 text-accent" strokeWidth={1.85} />
            )}
            <span>{isDark ? 'Dark mode' : 'Light mode'}</span>
          </span>
          <span className="text-xs text-ink-muted">Toggle</span>
        </button>
      </div>
    </aside>
  );
}
