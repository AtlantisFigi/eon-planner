import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Moon,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import type { PlannerBackup } from '../../types/planner';
import {
  downloadBackupFile,
  getBackupSummary,
  parseAndValidateBackup,
  type BackupSummary,
} from '../../utils/backup';

type ImportMode = 'merge' | 'replace';

interface PendingImport {
  fileName: string;
  backup: PlannerBackup;
  summary: BackupSummary;
}

function formatExportedTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso;
  }
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function SettingsView() {
  const { data, updatePreferences, exportBackup, importBackup } = usePlanner();
  const { theme, weekStartsOnMonday } = data.preferences;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const currentSummary = useMemo(() => getBackupSummary(data), [data]);

  useEffect(() => {
    if (!pendingImport) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isImporting) {
        setPendingImport(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingImport, isImporting]);

  const handleExport = async () => {
    if (isExporting) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setIsExporting(true);
    try {
      const backup = await exportBackup();
      const filename = downloadBackupFile(backup);
      setStatusMessage(`Exported ${filename}`);
    } catch {
      setErrorMessage('Could not export your planner data. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportButtonClick = () => {
    setErrorMessage(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const rawText = await file.text();
      const validation = parseAndValidateBackup(rawText);
      if (!validation.ok) {
        setErrorMessage(validation.error);
        return;
      }

      setImportMode('merge');
      setPendingImport({
        fileName: file.name,
        backup: validation.backup,
        summary: getBackupSummary(validation.backup.data),
      });
    } catch {
      setErrorMessage('Could not read the selected file.');
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport || isImporting) return;
    setIsImporting(true);
    setErrorMessage(null);
    try {
      const nextData = await importBackup(pendingImport.backup.data, importMode);
      const nextSummary = getBackupSummary(nextData);
      setPendingImport(null);
      setStatusMessage(
        importMode === 'merge'
          ? `Backup merged. You now have ${formatCount(nextSummary.tasks, 'task')}, ${formatCount(nextSummary.yearPlans, 'year plan')}, ${formatCount(nextSummary.dailyNotes, 'daily note')}, and ${formatCount(nextSummary.keepNotes, 'note')}.`
          : `Backup restored. Replaced local data with ${formatCount(nextSummary.tasks, 'task')}, ${formatCount(nextSummary.yearPlans, 'year plan')}, ${formatCount(nextSummary.dailyNotes, 'daily note')}, and ${formatCount(nextSummary.keepNotes, 'note')}.`,
      );
    } catch {
      setErrorMessage('Import failed while saving your data. Please try again.');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-8">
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
          <div className="space-y-1">
            <h2 className="text-base font-medium text-ink">Backup &amp; Sync</h2>
            <p className="text-sm text-ink-secondary leading-relaxed">
              Your tasks, schedule, and notes are saved locally in this browser. Export a JSON
              backup anytime or restore from a saved file. Optional Firebase sync is planned next.
            </p>
            <p className="text-xs text-ink-muted pt-0.5">
              {formatCount(currentSummary.tasks, 'task')} ·{' '}
              {formatCount(currentSummary.yearPlans, 'year plan')} ·{' '}
              {formatCount(currentSummary.dailyNotes, 'daily note')} ·{' '}
              {formatCount(currentSummary.keepNotes, 'note')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={isExporting || isImporting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent text-white text-sm font-medium hover:bg-accent-hover disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4" strokeWidth={1.85} />
              <span>{isExporting ? 'Exporting...' : 'Export JSON'}</span>
            </button>

            <button
              type="button"
              onClick={handleImportButtonClick}
              disabled={isExporting || isImporting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-hairline bg-surface-subtle text-sm font-medium text-ink hover:bg-canvas disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Upload className="h-4 w-4 text-accent" strokeWidth={1.85} />
              <span>Import JSON</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              aria-label="Import planner backup JSON file"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
          </div>

          {statusMessage && (
            <div
              role="status"
              className="flex items-start justify-between gap-3 rounded-xl border border-hairline bg-surface-subtle px-3.5 py-2.5 text-xs text-ink"
            >
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-accent shrink-0 mt-0.5" strokeWidth={1.85} />
                <span className="leading-relaxed">{statusMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                aria-label="Dismiss status message"
                className="text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.85} />
                <span className="leading-relaxed">{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                aria-label="Dismiss error message"
                className="text-rose-600/80 hover:text-rose-700 dark:text-rose-300/80 dark:hover:text-rose-200 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </section>
      </div>

      {pendingImport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[1px]"
          onClick={() => {
            if (!isImporting) setPendingImport(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-backup-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-hairline bg-surface shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
              <div>
                <h2 id="import-backup-modal-title" className="font-serif text-xl text-ink">
                  Import backup
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  {pendingImport.fileName} · Exported{' '}
                  {formatExportedTimestamp(pendingImport.backup.exportedAt)}
                </p>
              </div>
              <button
                type="button"
                disabled={isImporting}
                onClick={() => setPendingImport(null)}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle disabled:opacity-40 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-hairline bg-surface-subtle px-3.5 py-2.5">
                  <div className="text-lg font-medium tabular-nums text-ink">
                    {pendingImport.summary.tasks}
                  </div>
                  <div className="text-xs text-ink-muted">Tasks</div>
                </div>
                <div className="rounded-xl border border-hairline bg-surface-subtle px-3.5 py-2.5">
                  <div className="text-lg font-medium tabular-nums text-ink">
                    {pendingImport.summary.yearPlans}
                  </div>
                  <div className="text-xs text-ink-muted">Year Plans</div>
                </div>
                <div className="rounded-xl border border-hairline bg-surface-subtle px-3.5 py-2.5">
                  <div className="text-lg font-medium tabular-nums text-ink">
                    {pendingImport.summary.dailyNotes}
                  </div>
                  <div className="text-xs text-ink-muted">Daily Notes</div>
                </div>
                <div className="rounded-xl border border-hairline bg-surface-subtle px-3.5 py-2.5">
                  <div className="text-lg font-medium tabular-nums text-ink">
                    {pendingImport.summary.keepNotes}
                  </div>
                  <div className="text-xs text-ink-muted">Notes</div>
                </div>
              </div>

              <div role="radiogroup" aria-label="Import mode" className="space-y-2">
                <span className="block text-xs font-medium text-ink-secondary">
                  Choose how to apply this backup
                </span>

                <button
                  type="button"
                  role="radio"
                  aria-checked={importMode === 'merge'}
                  disabled={isImporting}
                  onClick={() => setImportMode('merge')}
                  className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                    importMode === 'merge'
                      ? 'border-accent bg-accent-soft/45'
                      : 'border-hairline bg-surface-subtle/60 hover:bg-surface-subtle'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-ink">Merge</span>
                    <span
                      className={`h-3.5 w-3.5 rounded-full border flex items-center justify-center ${
                        importMode === 'merge' ? 'border-accent' : 'border-hairline-strong'
                      }`}
                    >
                      {importMode === 'merge' && (
                        <span className="h-2 w-2 rounded-full bg-accent" />
                      )}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
                    Combine with existing data. New items are added and matching items use the most
                    recent version. Your current appearance and calendar preferences are kept.
                  </p>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={importMode === 'replace'}
                  disabled={isImporting}
                  onClick={() => setImportMode('replace')}
                  className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                    importMode === 'replace'
                      ? 'border-rose-500/60 bg-rose-50/60 dark:bg-rose-950/25'
                      : 'border-hairline bg-surface-subtle/60 hover:bg-surface-subtle'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-ink">Replace</span>
                    <span
                      className={`h-3.5 w-3.5 rounded-full border flex items-center justify-center ${
                        importMode === 'replace'
                          ? 'border-rose-600 dark:border-rose-400'
                          : 'border-hairline-strong'
                      }`}
                    >
                      {importMode === 'replace' && (
                        <span className="h-2 w-2 rounded-full bg-rose-600 dark:bg-rose-400" />
                      )}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
                    Overwrite all existing tasks, year plans, daily notes, notes, and preferences
                    with this backup.
                  </p>
                </button>
              </div>

              {importMode === 'replace' && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.85} />
                  <span className="leading-relaxed">
                    This will permanently overwrite your current local data. Export a backup first
                    if you want a safety copy.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline">
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => setPendingImport(null)}
                  className="px-4 py-2 rounded-xl border border-hairline bg-surface-subtle text-xs font-medium text-ink-secondary hover:text-ink disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => void handleConfirmImport()}
                  className={`px-4 py-2 rounded-xl text-white text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer ${
                    importMode === 'replace'
                      ? 'bg-rose-600 hover:bg-rose-700 dark:bg-rose-600 dark:hover:bg-rose-500'
                      : 'bg-accent hover:bg-accent-hover'
                  }`}
                >
                  {isImporting
                    ? 'Importing...'
                    : importMode === 'replace'
                      ? 'Replace all data'
                      : 'Merge backup'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
