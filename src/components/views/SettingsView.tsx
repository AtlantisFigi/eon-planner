import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Download,
  FileUp,
  FolderUp,
  LogOut,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePlanner } from '../../context/PlannerContext';
import { localStorageProvider } from '../../storage';
import type { PlannerBackup, PlannerData } from '../../types/planner';
import {
  downloadBackupFile,
  getBackupSummary,
  parseAndValidateBackup,
  type BackupSummary,
} from '../../utils/backup';
import {
  applyObsidianImport,
  exportObsidianVaultZip,
  parseObsidianFiles,
  type ObsidianConflictMode,
  type ObsidianImportPreview,
} from '../../utils/obsidian';

type ImportMode = 'merge' | 'replace';

interface PendingImport {
  fileName: string;
  backup: PlannerBackup;
  summary: BackupSummary;
}

interface LocalSyncOffer {
  data: PlannerData;
  summary: BackupSummary;
}

function getDismissedStorageKey(uid: string): string {
  return `planner:v1:cloudPromptDismissed:${uid}`;
}

function hasUnsyncedLocalItems(local: PlannerData, cloud: PlannerData): boolean {
  const cloudTaskIds = new Set(cloud.tasks.map((t) => t.id));
  if (local.tasks.some((t) => !cloudTaskIds.has(t.id))) return true;

  const cloudPlanIds = new Set(cloud.yearPlans.map((p) => p.id));
  if (local.yearPlans.some((p) => !cloudPlanIds.has(p.id))) return true;

  const cloudNoteIds = new Set(cloud.keepNotes.map((n) => n.id));
  if (local.keepNotes.some((n) => !cloudNoteIds.has(n.id))) return true;

  for (const [date, note] of Object.entries(local.dailyNotes)) {
    if (note.content.trim() !== '' && !(date in cloud.dailyNotes)) {
      return true;
    }
  }

  return false;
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
  const { data, isLoaded, updatePreferences, exportBackup, importBackup } = usePlanner();
  const {
    isConfigured,
    user,
    isAuthLoading,
    authError,
    signInWithGoogle,
    signOut,
    clearAuthError,
  } = useAuth();
  const { theme, weekStartsOnMonday } = data.preferences;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const obsidianFolderInputRef = useRef<HTMLInputElement | null>(null);
  const obsidianFilesInputRef = useRef<HTMLInputElement | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isExportingObsidian, setIsExportingObsidian] = useState(false);
  const [isParsingObsidian, setIsParsingObsidian] = useState(false);
  const [isImportingObsidian, setIsImportingObsidian] = useState(false);
  const [pendingObsidian, setPendingObsidian] = useState<ObsidianImportPreview | null>(null);
  const [obsidianConflictMode, setObsidianConflictMode] = useState<ObsidianConflictMode>('skip');
  const [obsidianStatusMessage, setObsidianStatusMessage] = useState<string | null>(null);
  const [obsidianErrorMessage, setObsidianErrorMessage] = useState<string | null>(null);
  const [isUploadingLocal, setIsUploadingLocal] = useState(false);
  const [localSyncOffer, setLocalSyncOffer] = useState<LocalSyncOffer | null>(null);
  const [cloudStatusMessage, setCloudStatusMessage] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const currentSummary = useMemo(() => getBackupSummary(data), [data]);

  useEffect(() => {
    if (!user || !isLoaded) {
      setLocalSyncOffer(null);
      return;
    }

    try {
      if (window.localStorage.getItem(getDismissedStorageKey(user.uid)) === '1') {
        setLocalSyncOffer(null);
        return;
      }
    } catch {
      // Ignore storage read errors
    }

    let active = true;
    void localStorageProvider.loadAll().then((localData) => {
      if (!active) return;
      const summary = getBackupSummary(localData);
      const hasAny =
        summary.tasks > 0 ||
        summary.yearPlans > 0 ||
        summary.dailyNotes > 0 ||
        summary.keepNotes > 0;

      if (hasAny && hasUnsyncedLocalItems(localData, data)) {
        setLocalSyncOffer({ data: localData, summary });
      } else {
        setLocalSyncOffer(null);
      }
    });

    return () => {
      active = false;
    };
  }, [user, isLoaded, data]);

  useEffect(() => {
    if (!pendingImport && !pendingObsidian) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (pendingImport && !isImporting) {
          setPendingImport(null);
        }
        if (pendingObsidian && !isImportingObsidian) {
          setPendingObsidian(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingImport, isImporting, pendingObsidian, isImportingObsidian]);

  const handleDismissLocalOffer = () => {
    if (user) {
      try {
        window.localStorage.setItem(getDismissedStorageKey(user.uid), '1');
      } catch {
        // Ignore storage write errors
      }
    }
    setLocalSyncOffer(null);
  };

  const handleMergeLocalToCloud = async () => {
    if (!localSyncOffer || isUploadingLocal) return;
    setIsUploadingLocal(true);
    setCloudStatusMessage(null);
    clearAuthError();

    try {
      const merged = await importBackup(localSyncOffer.data, 'merge');
      const mergedSummary = getBackupSummary(merged);
      if (user) {
        try {
          window.localStorage.setItem(getDismissedStorageKey(user.uid), '1');
        } catch {
          // Ignore storage write errors
        }
      }
      setLocalSyncOffer(null);
      setCloudStatusMessage(
        `Local data merged to cloud. Synced ${formatCount(mergedSummary.tasks, 'task')}, ${formatCount(mergedSummary.yearPlans, 'year plan')}, ${formatCount(mergedSummary.dailyNotes, 'daily note')}, and ${formatCount(mergedSummary.keepNotes, 'note')}.`,
      );
    } catch {
      setErrorMessage('Could not upload local data to the cloud. Please try again.');
    } finally {
      setIsUploadingLocal(false);
    }
  };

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
          : `Backup restored. Replaced data with ${formatCount(nextSummary.tasks, 'task')}, ${formatCount(nextSummary.yearPlans, 'year plan')}, ${formatCount(nextSummary.dailyNotes, 'daily note')}, and ${formatCount(nextSummary.keepNotes, 'note')}.`,
      );
    } catch {
      setErrorMessage('Import failed while saving your data. Please try again.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleObsidianSelection = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    const selected = Array.from(files);
    event.target.value = '';

    setObsidianErrorMessage(null);
    setObsidianStatusMessage(null);
    setIsParsingObsidian(true);

    try {
      const preview = await parseObsidianFiles(selected, data);
      setObsidianConflictMode('skip');
      setPendingObsidian(preview);
    } catch (err) {
      setObsidianErrorMessage(
        err instanceof Error ? err.message : 'Could not read the selected Obsidian files.',
      );
    } finally {
      setIsParsingObsidian(false);
    }
  };

  const handleConfirmObsidianImport = async () => {
    if (!pendingObsidian || isImportingObsidian) return;
    setIsImportingObsidian(true);
    setObsidianErrorMessage(null);

    try {
      const result = applyObsidianImport(data, pendingObsidian, obsidianConflictMode);
      await importBackup(result.nextData, 'replace');
      setPendingObsidian(null);

      const parts: string[] = [];
      if (result.addedCount > 0) parts.push(`${formatCount(result.addedCount, 'note')} added`);
      if (result.overwrittenCount > 0) {
        parts.push(`${formatCount(result.overwrittenCount, 'note')} overwritten`);
      }
      if (result.skippedCount > 0) {
        parts.push(`${formatCount(result.skippedCount, 'existing note')} skipped`);
      }
      if (result.foldersAdded > 0) {
        parts.push(`${formatCount(result.foldersAdded, 'folder')} created`);
      }

      setObsidianStatusMessage(
        parts.length > 0
          ? `Obsidian import complete: ${parts.join(', ')}.`
          : 'Obsidian import finished with no changes.',
      );
    } catch {
      setObsidianErrorMessage('Failed to save imported Obsidian notes. Please try again.');
    } finally {
      setIsImportingObsidian(false);
    }
  };

  const handleExportObsidian = async () => {
    if (isExportingObsidian) return;
    setObsidianErrorMessage(null);
    setObsidianStatusMessage(null);
    setIsExportingObsidian(true);
    try {
      const result = await exportObsidianVaultZip(data);
      setObsidianStatusMessage(
        `Exported ${result.filename} (${formatCount(result.noteCount, 'note')}${result.folderCount > 0 ? `, ${formatCount(result.folderCount, 'folder')}` : ''}).`,
      );
    } catch {
      setObsidianErrorMessage('Could not export your notes to an Obsidian .zip archive.');
    } finally {
      setIsExportingObsidian(false);
    }
  };

  return (
    <div className="space-y-8">
      <header className="pb-5 border-b border-hairline">
        <h1 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight text-ink">
          Settings
        </h1>
      </header>

      <div className="space-y-6">
        <section className="rounded-2xl border border-hairline bg-surface p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-medium text-ink">Appearance</h2>

          <div
            role="radiogroup"
            aria-label="Theme mode"
            className="inline-flex flex-wrap rounded-xl border border-hairline bg-track p-1 gap-1"
          >
            <button
              type="button"
              role="radio"
              aria-checked={theme === 'light'}
              onClick={() => void updatePreferences({ theme: 'light' })}
              className={`px-4 py-2 rounded-lg text-sm font-medium cursor-pointer ${
                theme === 'light'
                  ? 'bg-surface-raised text-ink shadow-xs border border-hairline'
                  : 'border border-transparent text-ink-secondary hover:text-ink'
              }`}
            >
              Light
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={theme === 'dark'}
              onClick={() => void updatePreferences({ theme: 'dark' })}
              className={`px-4 py-2 rounded-lg text-sm font-medium cursor-pointer ${
                theme === 'dark'
                  ? 'bg-surface-raised text-ink shadow-xs border border-hairline'
                  : 'border border-transparent text-ink-secondary hover:text-ink'
              }`}
            >
              Dark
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
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-medium text-ink">Cloud Sync</h2>
                {isConfigured && user && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                    <Cloud className="h-3 w-3" strokeWidth={2} />
                    <span>Synced</span>
                  </span>
                )}
              </div>
              <p className="text-sm text-ink-secondary leading-relaxed">
                {!isConfigured
                  ? 'Cloud sync is currently unavailable. Your data is saved locally in this browser.'
                  : user
                    ? 'Your planner syncs automatically across devices and works offline.'
                    : 'Sign in with Google to sync your tasks, calendar, and notes across your phone and laptop.'}
              </p>
            </div>
          </div>

          {!isConfigured ? null : isAuthLoading ? (
            <p className="text-xs text-ink-muted">Checking sign-in status...</p>
          ) : user ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-surface-subtle px-3.5 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-ink truncate">
                    {user.displayName || 'Google Account'}
                  </div>
                  {user.email && (
                    <div className="text-xs text-ink-muted truncate">{user.email}</div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-hairline bg-surface text-xs font-medium text-ink-secondary hover:text-ink transition-colors cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.85} />
                  <span>Sign out</span>
                </button>
              </div>

              {localSyncOffer && (
                <div className="rounded-xl border border-accent/30 bg-accent-soft/45 p-3.5 space-y-2.5">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-ink">
                      Local browser data found ({formatCount(localSyncOffer.summary.tasks, 'task')}
                      , {formatCount(localSyncOffer.summary.yearPlans, 'year plan')},{' '}
                      {formatCount(localSyncOffer.summary.dailyNotes, 'daily note')},{' '}
                      {formatCount(localSyncOffer.summary.keepNotes, 'note')})
                    </p>
                    <p className="text-xs text-ink-secondary leading-relaxed">
                      Merge your existing local items into your synced cloud account without
                      overwriting newer cloud data.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isUploadingLocal}
                      onClick={() => void handleMergeLocalToCloud()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent-solid text-accent-on-solid text-xs font-medium hover:bg-accent-solid-hover disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <Cloud className="h-3.5 w-3.5" strokeWidth={1.85} />
                      <span>
                        {isUploadingLocal ? 'Merging...' : 'Merge local data to cloud'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={isUploadingLocal}
                      onClick={handleDismissLocalOffer}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-ink-secondary hover:text-ink transition-colors cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              {cloudStatusMessage && (
                <div
                  role="status"
                  className="flex items-start justify-between gap-3 rounded-xl border border-hairline bg-surface-subtle px-3.5 py-2.5 text-xs text-ink"
                >
                  <div className="flex items-start gap-2">
                    <CheckCircle2
                      className="h-4 w-4 text-accent shrink-0 mt-0.5"
                      strokeWidth={1.85}
                    />
                    <span className="leading-relaxed">{cloudStatusMessage}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCloudStatusMessage(null)}
                    aria-label="Dismiss cloud status message"
                    className="text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent-solid text-accent-on-solid text-sm font-medium hover:bg-accent-solid-hover transition-colors cursor-pointer"
            >
              <Cloud className="h-4 w-4" strokeWidth={1.85} />
              <span>Sign in with Google</span>
            </button>
          )}

          {authError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.85} />
                <span className="leading-relaxed">{authError}</span>
              </div>
              <button
                type="button"
                onClick={clearAuthError}
                aria-label="Dismiss authentication error"
                className="text-rose-600/80 hover:text-rose-700 dark:text-rose-300/80 dark:hover:text-rose-200 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-hairline bg-surface p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-medium text-ink">Backup</h2>
            <p className="text-sm text-ink-secondary leading-relaxed">
              Export a copy of your planner anytime or restore from a saved backup file.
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
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent-solid text-accent-on-solid text-sm font-medium hover:bg-accent-solid-hover disabled:opacity-50 transition-colors cursor-pointer"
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

        <section className="rounded-2xl border border-hairline bg-surface p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-medium text-ink">Obsidian Vault</h2>
            <p className="text-sm text-ink-secondary leading-relaxed">
              Import an Obsidian folder, <code className="text-xs">.zip</code> vault, or{' '}
              <code className="text-xs">.md</code> files with folders preserved, or export your
              notes as an Obsidian-ready <code className="text-xs">.zip</code> archive.{' '}
              <code className="text-xs">[[Wikilinks]]</code> convert automatically to{' '}
              <code className="text-xs">@mentions</code>,{' '}
              <code className="text-xs">YYYY-MM-DD.md</code> maps to Daily Notes, and YAML
              frontmatter is preserved invisibly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleExportObsidian()}
              disabled={
                isParsingObsidian ||
                isImportingObsidian ||
                isExportingObsidian ||
                data.keepNotes.length === 0
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent-solid text-accent-on-solid text-sm font-medium hover:bg-accent-solid-hover disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4" strokeWidth={1.85} />
              <span>{isExportingObsidian ? 'Exporting...' : 'Export Obsidian .zip'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setObsidianErrorMessage(null);
                obsidianFolderInputRef.current?.click();
              }}
              disabled={isParsingObsidian || isImportingObsidian || isExportingObsidian}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-hairline bg-surface-subtle text-sm font-medium text-ink hover:bg-canvas disabled:opacity-50 transition-colors cursor-pointer"
            >
              <FolderUp className="h-4 w-4 text-accent" strokeWidth={1.85} />
              <span>{isParsingObsidian ? 'Reading...' : 'Import folder'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setObsidianErrorMessage(null);
                obsidianFilesInputRef.current?.click();
              }}
              disabled={isParsingObsidian || isImportingObsidian || isExportingObsidian}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-hairline bg-surface-subtle text-sm font-medium text-ink hover:bg-canvas disabled:opacity-50 transition-colors cursor-pointer"
            >
              <FileUp className="h-4 w-4 text-accent" strokeWidth={1.85} />
              <span>Import .zip / .md</span>
            </button>

            <input
              ref={obsidianFolderInputRef}
              type="file"
              multiple
              aria-label="Import Obsidian vault folder"
              onChange={(e) => void handleObsidianSelection(e)}
              className="hidden"
              {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
            />

            <input
              ref={obsidianFilesInputRef}
              type="file"
              accept=".md,.markdown,.zip,application/zip"
              multiple
              aria-label="Import Obsidian .zip or Markdown files"
              onChange={(e) => void handleObsidianSelection(e)}
              className="hidden"
            />
          </div>

          {obsidianStatusMessage && (
            <div
              role="status"
              className="flex items-start justify-between gap-3 rounded-xl border border-hairline bg-surface-subtle px-3.5 py-2.5 text-xs text-ink"
            >
              <div className="flex items-start gap-2">
                <CheckCircle2
                  className="h-4 w-4 text-accent shrink-0 mt-0.5"
                  strokeWidth={1.85}
                />
                <span className="leading-relaxed">{obsidianStatusMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setObsidianStatusMessage(null)}
                aria-label="Dismiss Obsidian status message"
                className="text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {obsidianErrorMessage && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.85} />
                <span className="leading-relaxed">{obsidianErrorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setObsidianErrorMessage(null)}
                aria-label="Dismiss Obsidian error message"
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
                    This will permanently overwrite your current data. Export a backup first if you
                    want a safety copy.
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
                  className={`px-4 py-2 rounded-xl text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer ${
                    importMode === 'replace'
                      ? 'bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-600 dark:hover:bg-rose-500'
                      : 'bg-accent-solid text-accent-on-solid hover:bg-accent-solid-hover'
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

      {pendingObsidian && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[1px]"
          onClick={() => {
            if (!isImportingObsidian) setPendingObsidian(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="import-obsidian-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-hairline bg-surface shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
              <div className="min-w-0">
                <h2 id="import-obsidian-modal-title" className="font-serif text-xl text-ink">
                  Import Obsidian vault
                </h2>
                <p className="text-xs text-ink-muted mt-0.5 truncate">
                  {pendingObsidian.sourceLabel} · {formatCount(pendingObsidian.entries.length, 'note')} found
                </p>
              </div>
              <button
                type="button"
                disabled={isImportingObsidian}
                onClick={() => setPendingObsidian(null)}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle disabled:opacity-40 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-hairline bg-surface-subtle px-3.5 py-2.5">
                  <div className="text-lg font-medium tabular-nums text-ink">
                    {pendingObsidian.newCount}
                  </div>
                  <div className="text-xs text-ink-muted">New notes</div>
                </div>
                <div className="rounded-xl border border-hairline bg-surface-subtle px-3.5 py-2.5">
                  <div className="text-lg font-medium tabular-nums text-ink">
                    {pendingObsidian.folders.length}
                  </div>
                  <div className="text-xs text-ink-muted">Folders</div>
                </div>
                <div className="rounded-xl border border-hairline bg-surface-subtle px-3.5 py-2.5">
                  <div className="text-lg font-medium tabular-nums text-ink">
                    {pendingObsidian.dailyCount}
                  </div>
                  <div className="text-xs text-ink-muted">Daily notes</div>
                </div>
                <div className="rounded-xl border border-hairline bg-surface-subtle px-3.5 py-2.5">
                  <div className="text-lg font-medium tabular-nums text-ink">
                    {pendingObsidian.convertedLinkCount}
                  </div>
                  <div className="text-xs text-ink-muted">Wikilinks converted</div>
                </div>
              </div>

              {(pendingObsidian.skippedAttachmentsCount > 0 || pendingObsidian.embedCount > 0) && (
                <div className="rounded-xl border border-hairline bg-surface-subtle/70 px-3.5 py-2.5 text-xs text-ink-secondary space-y-1 leading-relaxed">
                  {pendingObsidian.skippedAttachmentsCount > 0 && (
                    <p>
                      {formatCount(pendingObsidian.skippedAttachmentsCount, 'attachment')} (images,
                      PDFs, or other non-Markdown files) will be skipped.
                    </p>
                  )}
                  {pendingObsidian.embedCount > 0 && (
                    <p>
                      {formatCount(pendingObsidian.embedCount, 'Obsidian embed')} (like{' '}
                      <code className="text-[11px]">![[image.png]]</code>) will be kept as plain
                      text.
                    </p>
                  )}
                </div>
              )}

              {pendingObsidian.conflictCount > 0 && (
                <div role="radiogroup" aria-label="Conflict handling" className="space-y-2">
                  <span className="block text-xs font-medium text-ink-secondary">
                    {formatCount(pendingObsidian.conflictCount, 'note')} already{' '}
                    {pendingObsidian.conflictCount === 1 ? 'exists' : 'exist'} with the same folder
                    and title
                  </span>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={obsidianConflictMode === 'skip'}
                    disabled={isImportingObsidian}
                    onClick={() => setObsidianConflictMode('skip')}
                    className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                      obsidianConflictMode === 'skip'
                        ? 'border-accent bg-accent-soft/45'
                        : 'border-hairline bg-surface-subtle/60 hover:bg-surface-subtle'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-ink">Skip existing</span>
                      <span
                        className={`h-3.5 w-3.5 rounded-full border flex items-center justify-center ${
                          obsidianConflictMode === 'skip'
                            ? 'border-accent'
                            : 'border-hairline-strong'
                        }`}
                      >
                        {obsidianConflictMode === 'skip' && (
                          <span className="h-2 w-2 rounded-full bg-accent" />
                        )}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
                      Add only the {formatCount(pendingObsidian.newCount, 'new note')} and leave{' '}
                      {formatCount(pendingObsidian.conflictCount, 'existing note')} untouched.
                    </p>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={obsidianConflictMode === 'overwrite'}
                    disabled={isImportingObsidian}
                    onClick={() => setObsidianConflictMode('overwrite')}
                    className={`w-full text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                      obsidianConflictMode === 'overwrite'
                        ? 'border-amber-500/60 bg-amber-50/60 dark:bg-amber-950/25'
                        : 'border-hairline bg-surface-subtle/60 hover:bg-surface-subtle'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-ink">Overwrite existing</span>
                      <span
                        className={`h-3.5 w-3.5 rounded-full border flex items-center justify-center ${
                          obsidianConflictMode === 'overwrite'
                            ? 'border-amber-600 dark:border-amber-400'
                            : 'border-hairline-strong'
                        }`}
                      >
                        {obsidianConflictMode === 'overwrite' && (
                          <span className="h-2 w-2 rounded-full bg-amber-600 dark:bg-amber-400" />
                        )}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
                      Update {formatCount(pendingObsidian.conflictCount, 'matching note')} with the
                      imported Markdown and add {formatCount(pendingObsidian.newCount, 'new note')}.
                    </p>
                  </button>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-hairline">
                <button
                  type="button"
                  disabled={isImportingObsidian}
                  onClick={() => setPendingObsidian(null)}
                  className="px-4 py-2 rounded-xl border border-hairline bg-surface-subtle text-xs font-medium text-ink-secondary hover:text-ink disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    isImportingObsidian ||
                    (obsidianConflictMode === 'skip' &&
                      pendingObsidian.newCount === 0 &&
                      pendingObsidian.folders.length === 0)
                  }
                  onClick={() => void handleConfirmObsidianImport()}
                  className="px-4 py-2 rounded-xl bg-accent-solid hover:bg-accent-solid-hover text-accent-on-solid text-xs font-medium disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isImportingObsidian
                    ? 'Importing...'
                    : obsidianConflictMode === 'overwrite'
                      ? `Import ${formatCount(pendingObsidian.entries.length, 'note')}`
                      : `Import ${formatCount(pendingObsidian.newCount, 'new note')}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
