import { useEffect, useRef, type ReactNode } from 'react';
import type { NavTab } from '../../types/planner';
import { MobileHeader } from './MobileHeader';
import { MobileTabBar } from './MobileTabBar';
import { Sidebar } from './Sidebar';

interface AppShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  fullBleed?: boolean;
  hideMobileChrome?: boolean;
  children: ReactNode;
}

export function AppShell({
  activeTab,
  onSelectTab,
  fullBleed = false,
  hideMobileChrome = false,
  children,
}: AppShellProps) {
  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [activeTab]);

  return (
    <div
      className={`bg-canvas text-ink flex flex-col md:flex-row ${
        fullBleed ? 'h-dvh overflow-hidden' : 'min-h-screen'
      }`}
    >
      <Sidebar activeTab={activeTab} onSelectTab={onSelectTab} />

      <div className={`flex-1 min-w-0 flex flex-col ${fullBleed ? 'min-h-0' : ''}`}>
        {!hideMobileChrome && <MobileHeader />}

        <main
          ref={mainRef}
          className={`flex-1 ${
            fullBleed
              ? hideMobileChrome
                ? 'min-h-0 flex flex-col'
                : 'min-h-0 flex flex-col pb-16 md:pb-0'
              : ''
          }`}
        >
          <div
            className={
              fullBleed
                ? 'flex-1 min-h-0 flex flex-col w-full'
                : 'max-w-5xl mx-auto px-5 sm:px-8 py-6 sm:py-10 pb-24 md:pb-12'
            }
          >
            {children}
          </div>
        </main>
      </div>

      {!hideMobileChrome && <MobileTabBar activeTab={activeTab} onSelectTab={onSelectTab} />}
    </div>
  );
}
