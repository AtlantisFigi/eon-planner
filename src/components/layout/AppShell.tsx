import type { ReactNode } from 'react';
import type { NavTab } from '../../types/planner';
import { MobileHeader } from './MobileHeader';
import { MobileTabBar } from './MobileTabBar';
import { Sidebar } from './Sidebar';

interface AppShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  children: ReactNode;
}

export function AppShell({ activeTab, onSelectTab, children }: AppShellProps) {
  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col md:flex-row">
      <Sidebar activeTab={activeTab} onSelectTab={onSelectTab} />

      <div className="flex-1 min-w-0 flex flex-col">
        <MobileHeader activeTab={activeTab} onSelectTab={onSelectTab} />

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
