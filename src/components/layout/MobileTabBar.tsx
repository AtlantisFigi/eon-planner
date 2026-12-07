import type { NavTab } from '../../types/planner';
import { NAV_ITEMS } from './navigation';

interface MobileTabBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

export function MobileTabBar({ activeTab, onSelectTab }: MobileTabBarProps) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-surface/95 backdrop-blur-md border-t border-hairline pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 h-16">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] transition-colors cursor-pointer ${
                isActive ? 'text-accent font-medium' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={isActive ? 2.1 : 1.75} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
