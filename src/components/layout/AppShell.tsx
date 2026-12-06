import type { ReactNode } from 'react';
import { usePlanner } from '../../context/PlannerContext';
import type { NavTab } from '../../types/planner';
import { CutecoreDecor } from './CutecoreDecor';
import { MobileHeader } from './MobileHeader';
import { MobileTabBar } from './MobileTabBar';
import { Sidebar } from './Sidebar';

interface AppShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  children: ReactNode;
}

export function AppShell({ activeTab, onSelectTab, children }: AppShellProps) {
  const { data } = usePlanner();
  const isCutecore = data.preferences.theme === 'cutecore';

  return (
    <div className="relative min-h-screen bg-canvas text-ink flex flex-col md:flex-row">
      {isCutecore && <CutecoreDecor />}

      <Sidebar activeTab={activeTab} onSelectTab={onSelectTab} />

      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        <MobileHeader />

        <main className="flex-1">
          <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 sm:py-10 pb-24 md:pb-12">
            {children}
          </div>
        </main>
      </div>

      <MobileTabBar activeTab={activeTab} onSelectTab={onSelectTab} />
    </div>
  );
}
