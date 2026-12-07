import { Compass, Search, WifiOff } from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export function MobileHeader() {
  const { activeTab, setActiveTab, openCommandPalette } = usePlanner();
  const isOnline = useOnlineStatus();
  const isYearActive = activeTab === 'year';

  return (
    <header className="md:hidden sticky top-0 z-20 bg-canvas/90 backdrop-blur-md border-b border-hairline">
      <div className="flex items-center justify-between px-4 h-14">
        <span className="font-serif text-lg font-medium text-ink truncate">
          Eon
        </span>

        <div className="flex items-center gap-1">
          {!isOnline && (
            <span
              role="status"
              title="Offline — changes are saved locally and will sync when you reconnect"
              className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-muted mr-1"
            >
              <WifiOff className="h-3 w-3 shrink-0" strokeWidth={1.85} />
              <span>Offline</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('year')}
            aria-label="Year Focus"
            aria-current={isYearActive ? 'page' : undefined}
            title="Year Focus"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink-secondary hover:text-ink transition-colors cursor-pointer"
          >
            <span
              className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
                isYearActive
                  ? 'border-accent/35 bg-accent-soft text-accent'
                  : 'border-hairline bg-surface'
              }`}
            >
              <Compass className="h-4 w-4" strokeWidth={isYearActive ? 2.05 : 1.85} />
            </span>
          </button>

          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Search and quick capture"
            className="inline-flex h-11 w-11 -mr-1 items-center justify-center rounded-full text-ink-secondary hover:text-ink transition-colors cursor-pointer"
          >
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-hairline bg-surface">
              <Search className="h-4 w-4" strokeWidth={1.85} />
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
