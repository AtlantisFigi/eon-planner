import { useMemo } from 'react';
import { ChevronDown, ChevronRight, Compass, Search, WifiOff } from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import type { NavTab } from '../../types/planner';
import { NAV_ITEMS } from './navigation';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

export function Sidebar({ activeTab, onSelectTab }: SidebarProps) {
  const { data, toggleYearFocus, openCommandPalette } = usePlanner();
  const isOnline = useOnlineStatus();
  const isCollapsed = data.preferences.yearFocusCollapsed;
  const currentYear = new Date().getFullYear();
  const isApple =
    typeof navigator !== 'undefined' &&
    /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent);

  const currentYearPlans = useMemo(
    () =>
      data.yearPlans
        .filter((plan) => plan.year === currentYear)
        .sort((a, b) => {
          if (a.order !== b.order) return a.order - b.order;
          return a.createdAt.localeCompare(b.createdAt);
        }),
    [data.yearPlans, currentYear],
  );

  const visiblePlans = currentYearPlans.slice(0, 5);
  const overflowCount = currentYearPlans.length - visiblePlans.length;

  return (
    <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col bg-sidebar border-r border-hairline h-screen sticky top-0 select-none">
      <div className="px-5 pt-6 pb-5 border-b border-hairline flex items-center justify-between gap-2">
        <span className="font-serif text-xl font-medium tracking-tight text-ink">
          Eon
        </span>

        {!isOnline && (
          <span
            role="status"
            title="Offline — changes are saved locally and will sync when you reconnect"
            className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-muted"
          >
            <WifiOff className="h-3 w-3 shrink-0" strokeWidth={1.85} />
            <span>Offline</span>
          </span>
        )}
      </div>

      <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <button
          type="button"
          onClick={openCommandPalette}
          aria-label="Open search and quick capture"
          className="w-full flex items-center justify-between gap-2 px-3 py-2 mb-2 rounded-lg border border-hairline bg-surface/70 hover:bg-surface text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
            <span>Search...</span>
          </span>
          <kbd className="rounded border border-hairline bg-surface-subtle px-1.5 py-0.5 font-sans text-[10px] font-medium text-ink-muted">
            {isApple ? '⌘K' : 'Ctrl K'}
          </kbd>
        </button>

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
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSelectTab('year')}
              aria-current={activeTab === 'year' ? 'page' : undefined}
              className={`flex-1 min-w-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium uppercase tracking-wider transition-colors cursor-pointer ${
                activeTab === 'year'
                  ? 'bg-accent-soft text-accent'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
              }`}
            >
              <Compass className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
              <span className="truncate">Year Focus · {currentYear}</span>
            </button>

            <button
              type="button"
              onClick={() => void toggleYearFocus()}
              aria-expanded={!isCollapsed}
              aria-label={isCollapsed ? 'Expand Year Focus preview' : 'Collapse Year Focus preview'}
              title={isCollapsed ? 'Expand preview' : 'Collapse preview'}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              {isCollapsed ? (
                <ChevronRight className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          {!isCollapsed && (
            <div className="mt-1.5 px-3 py-1 space-y-1.5">
              {currentYearPlans.length === 0 ? (
                <p className="text-xs text-ink-muted">No intentions yet.</p>
              ) : (
                <div className="space-y-1">
                  {visiblePlans.map((plan) => (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => onSelectTab('year')}
                      className="w-full flex items-center gap-2 py-0.5 text-left text-xs text-ink-secondary hover:text-ink transition-colors cursor-pointer group"
                    >
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-accent/70 shrink-0"
                      />
                      <span className="truncate">
                        {plan.title.trim() || 'Untitled intention'}
                      </span>
                    </button>
                  ))}
                  {overflowCount > 0 && (
                    <p className="text-[11px] text-ink-muted pl-3.5">
                      +{overflowCount} more
                    </p>
                  )}
                </div>
              )}

              {activeTab !== 'year' && (
                <button
                  type="button"
                  onClick={() => onSelectTab('year')}
                  className="inline-flex items-center text-xs font-medium text-accent hover:text-accent-hover transition-colors cursor-pointer"
                >
                  Open Year Focus →
                </button>
              )}
            </div>
          )}
        </div>
      </nav>
    </aside>
  );
}
