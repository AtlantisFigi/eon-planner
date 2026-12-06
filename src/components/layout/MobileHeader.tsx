import { Moon, Search, Sun, WifiOff } from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export function MobileHeader() {
  const { data, toggleTheme, openCommandPalette } = usePlanner();
  const isOnline = useOnlineStatus();
  const isDark = data.preferences.theme === 'dark';

  return (
    <header className="md:hidden sticky top-0 z-20 bg-canvas/90 backdrop-blur-md border-b border-hairline">
      <div className="flex items-center justify-between px-4 h-14">
        <span className="font-serif text-lg font-medium text-ink truncate">
          Eon
        </span>

        <div className="flex items-center gap-2">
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

          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Search and quick capture"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-hairline bg-surface text-ink-secondary hover:text-ink transition-colors cursor-pointer"
          >
            <Search className="h-4 w-4" strokeWidth={1.85} />
          </button>

          <button
            type="button"
            onClick={() => void toggleTheme()}
            aria-label={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-hairline bg-surface text-ink-secondary hover:text-ink transition-colors cursor-pointer"
          >
            {isDark ? (
              <Moon className="h-4 w-4 text-accent" strokeWidth={1.85} />
            ) : (
              <Sun className="h-4 w-4 text-accent" strokeWidth={1.85} />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
