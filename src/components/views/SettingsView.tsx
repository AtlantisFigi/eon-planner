import { Moon, Sun } from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import { getCategoryPalette } from '../../theme/categories';

export function SettingsView() {
  const { data, updatePreferences } = usePlanner();
  const { theme, weekStartsOnMonday } = data.preferences;

  return (
    <div className="space-y-8">
      <header className="space-y-1.5 pb-6 border-b border-hairline">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
          Preferences &amp; workspace
        </p>
        <h1 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight text-ink">
          Settings
        </h1>
      </header>

      <div className="space-y-6">
        <section className="rounded-2xl border border-hairline bg-surface p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base font-medium text-ink">Appearance</h2>
            <p className="mt-0.5 text-sm text-ink-secondary">
              Choose between warm paper Light mode and soft charcoal Dark mode.
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Theme mode"
            className="inline-flex rounded-xl border border-hairline bg-surface-subtle p-1"
          >
            <button
              type="button"
              role="radio"
              aria-checked={theme === 'light'}
              onClick={() => void updatePreferences({ theme: 'light' })}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                theme === 'light'
                  ? 'bg-surface text-ink shadow-xs border border-hairline'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <Sun className="h-4 w-4 text-accent" strokeWidth={1.85} />
              <span>Light</span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={theme === 'dark'}
              onClick={() => void updatePreferences({ theme: 'dark' })}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                theme === 'dark'
                  ? 'bg-surface text-ink shadow-xs border border-hairline'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              <Moon className="h-4 w-4 text-accent" strokeWidth={1.85} />
              <span>Dark</span>
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-hairline bg-surface p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-medium text-ink">Calendar</h2>
              <p className="mt-0.5 text-sm text-ink-secondary">
                Start Week and Month views on Monday instead of Sunday.
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={weekStartsOnMonday}
              aria-label="Week starts on Monday"
              onClick={() =>
                void updatePreferences({ weekStartsOnMonday: !weekStartsOnMonday })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                weekStartsOnMonday
                  ? 'bg-accent border-accent'
                  : 'bg-surface-subtle border-hairline-strong'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                  weekStartsOnMonday ? 'translate-x-5.5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-hairline bg-surface p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base font-medium text-ink">Categories</h2>
              <p className="mt-0.5 text-sm text-ink-secondary">
                Default pastel labels stored locally. Editing arrives in Step 4.
              </p>
            </div>
            <span className="text-xs text-ink-muted">Read-only preview</span>
          </div>

          <div className="flex flex-wrap gap-2">
            {data.categories.map((category) => {
              const palette = getCategoryPalette(category.color);
              return (
                <span
                  key={category.id}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border ${palette.bg} ${palette.text} ${palette.border}`}
                >
                  <span className={`h-2 w-2 rounded-full ${palette.dot}`} />
                  <span>{category.name}</span>
                </span>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-hairline bg-surface-subtle/60 p-5 sm:p-6 space-y-2">
          <h2 className="text-base font-medium text-ink">Backup &amp; Sync</h2>
          <p className="text-sm text-ink-secondary leading-relaxed">
            Your preferences and data are currently saved locally in this browser via{' '}
            <code className="text-xs px-1.5 py-0.5 rounded bg-surface border border-hairline text-ink">
              LocalStorageProvider
            </code>
            . JSON Export/Import arrives in Step 6, and free Firebase Sync in Step 7.
          </p>
        </section>
      </div>
    </div>
  );
}
