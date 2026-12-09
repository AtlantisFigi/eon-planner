import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarClock,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  FileDown,
  Folder,
  FolderOpen,
  FolderPlus,
  List,
  ListFilter,
  Maximize2,
  Minus,
  MoreHorizontal,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import type { DailyNote, KeepNote } from '../../types/planner';
import {
  formatDailyNoteTitle,
  formatNoteEditedAt,
  formatShortDate,
  getNoteDisplayTitle,
} from '../../utils/date';
import {
  buildFolderTree,
  collectAllFolders,
  getAncestorFolders,
  getParentFolder,
  normalizeFolderPath,
  type FolderTreeNode,
} from '../../utils/noteFolders';
import { buildNoteGraph } from '../../utils/noteGraph';
import { formatNotePreview, stripMarkdown } from '../../utils/noteMarkdown';
import { getBacklinksForNote } from '../../utils/noteMentions';
import { exportNoteAsPdf } from '../../utils/notePdfExport';
import { FolderPickerPopover } from '../notes/FolderPickerPopover';
import { NotesGraphView, type NotesGraphViewHandle } from '../notes/NotesGraphView';
import { RichNoteEditor, type RichNoteEditorHandle } from '../notes/RichNoteEditor';
import { SegmentedControl } from '../ui/SegmentedControl';

type SaveState = 'idle' | 'saving' | 'saved';
type NoteFilter = 'all' | 'notes' | 'daily';
type NotesViewMode = 'list' | 'graph';

interface DeletedNoteSnapshot {
  note: KeepNote;
  dailyNote?: DailyNote;
  label: string;
}

function getLinkedDailyDate(note: KeepNote): string | undefined {
  if (note.dailyDate) return note.dailyDate;
  if (note.id.startsWith('daily-')) return note.id.slice('daily-'.length);
  return undefined;
}

function isDailyKeepNote(note: KeepNote): boolean {
  return Boolean(getLinkedDailyDate(note));
}

interface NoteEditorProps {
  note: KeepNote;
  allNotes: KeepNote[];
  allFolders: string[];
  autoFocusTitle: boolean;
  splitListCollapsed?: boolean;
  onToggleSplitList?: () => void;
  onBack: () => void;
  onUpdate: (
    id: string,
    patch: Partial<Pick<KeepNote, 'title' | 'content' | 'pinned' | 'folder'>>,
  ) => Promise<void>;
  onDelete: (snapshotNote: KeepNote) => Promise<void>;
  onOpenNote: (noteId: string) => void;
  onCreateNote: (title: string) => Promise<KeepNote>;
  onCreateFolder: (folderPath: string) => Promise<string | null>;
}

function NoteEditor({
  note,
  allNotes,
  allFolders,
  autoFocusTitle,
  splitListCollapsed = false,
  onToggleSplitList,
  onBack,
  onUpdate,
  onDelete,
  onOpenNote,
  onCreateNote,
  onCreateFolder,
}: NoteEditorProps) {
  const { data, openTaskDate, setSelectedDate, setActiveTab } = usePlanner();
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [isTitleScrolled, setIsTitleScrolled] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  const titleInputRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const editorHandleRef = useRef<RichNoteEditorHandle | null>(null);
  const pendingRef = useRef<{ title?: string; content?: string } | null>(null);
  const timerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const currentIdRef = useRef(note.id);
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  const syncTitleHeight = useCallback(() => {
    const el = titleInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  const flushPending = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    const targetId = currentIdRef.current;

    void onUpdateRef.current(targetId, pending).then(() => {
      if (currentIdRef.current === targetId) {
        setSaveState('saved');
      }
    });
  };

  const flushPendingRef = useRef(flushPending);
  flushPendingRef.current = flushPending;

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingRef.current();
      }
    };
    const handlePageHide = () => {
      flushPendingRef.current();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  useEffect(() => {
    currentIdRef.current = note.id;
    setTitle(note.title);
    setContent(note.content);
    setSaveState('idle');
    setIsTitleScrolled(false);
    setIsMoreMenuOpen(false);
    setCopiedMarkdown(false);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }

    return () => {
      flushPending();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
    // Flush pending draft cleanly when switching notes or unmounting
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id]);

  useEffect(() => {
    if (!pendingRef.current) {
      setTitle(note.title);
      setContent(note.content);
    }
  }, [note.title, note.content]);

  useEffect(() => {
    if (autoFocusTitle) {
      titleInputRef.current?.focus();
    }
  }, [autoFocusTitle, note.id]);

  useEffect(() => {
    syncTitleHeight();
  }, [title, note.id, syncTitleHeight]);

  useEffect(() => {
    window.addEventListener('resize', syncTitleHeight);
    return () => window.removeEventListener('resize', syncTitleHeight);
  }, [syncTitleHeight]);

  useEffect(() => {
    const titleEl = titleInputRef.current;
    const rootEl = scrollContainerRef.current;
    if (!titleEl || !rootEl || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsTitleScrolled(!entry.isIntersecting);
      },
      {
        root: rootEl,
        threshold: 0,
      },
    );

    observer.observe(titleEl);
    return () => observer.disconnect();
  }, [note.id]);

  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (moreMenuRef.current && target && moreMenuRef.current.contains(target)) {
        return;
      }
      setIsMoreMenuOpen(false);
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMoreMenuOpen]);

  const scheduleUpdate = (patch: { title?: string; content?: string }) => {
    setSaveState('saving');
    pendingRef.current = {
      ...(pendingRef.current ?? {}),
      ...patch,
    };
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      flushPending();
    }, 1000);
  };

  const handleTitleChange = (nextTitle: string) => {
    const singleLine = nextTitle.replace(/\r?\n/g, ' ');
    setTitle(singleLine);
    scheduleUpdate({ title: singleLine });
  };

  const handleContentChange = (nextContent: string) => {
    setContent(nextContent);
    scheduleUpdate({ content: nextContent });
  };

  const handleTitleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      editorHandleRef.current?.focus();
    }
  };

  const handleBack = () => {
    flushPending();
    onBack();
  };

  const handleDelete = () => {
    setIsMoreMenuOpen(false);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingRef.current = null;
    void onDelete({
      ...note,
      title,
      content,
    });
  };

  const handleCopyMarkdown = async () => {
    const trimmedTitle = title.trim();
    const markdown = trimmedTitle ? `# ${trimmedTitle}\n\n${content}` : content;
    try {
      await navigator.clipboard.writeText(markdown);
      setCopiedMarkdown(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedMarkdown(false);
        setIsMoreMenuOpen(false);
      }, 900);
    } catch {
      setIsMoreMenuOpen(false);
    }
  };

  const handleExportPdf = () => {
    setIsMoreMenuOpen(false);
    flushPending();
    const displayTitle = getNoteDisplayTitle({ ...note, title });
    const visibleHeading = title.trim() || linkedDailyDate ? displayTitle : '';
    void exportNoteAsPdf({
      title: displayTitle,
      heading: visibleHeading,
      content,
      allNotes,
      excludeNoteId: note.id,
    });
  };

  const backlinks = useMemo(
    () => getBacklinksForNote(note, allNotes, data.tasks),
    [note, allNotes, data.tasks],
  );

  const { wordCount, charCount } = useMemo(() => {
    const plain = stripMarkdown(content).trim();
    if (!plain) return { wordCount: 0, charCount: 0 };
    return {
      wordCount: plain.split(/\s+/).filter(Boolean).length,
      charCount: plain.length,
    };
  }, [content]);

  const editedLabel = formatNoteEditedAt(note.updatedAt);
  const compactDisplayTitle = getNoteDisplayTitle({ ...note, title });

  const hasBacklinks = backlinks.notes.length > 0 || backlinks.tasks.length > 0;
  const linkedDailyDate = getLinkedDailyDate(note);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <header className="shrink-0 h-14 px-3 sm:px-5 border-b border-hairline bg-canvas/95 backdrop-blur-md z-20 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {onToggleSplitList && (
            <button
              type="button"
              onClick={onToggleSplitList}
              aria-label={splitListCollapsed ? 'Show notes list' : 'Hide notes list'}
              title={splitListCollapsed ? 'Show notes list' : 'Hide notes list'}
              className="hidden xl:inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer shrink-0"
            >
              {splitListCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" strokeWidth={1.85} />
              ) : (
                <PanelLeftClose className="h-4 w-4" strokeWidth={1.85} />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleBack}
            className="xl:hidden inline-flex items-center gap-1.5 h-8 px-2 -ml-1 rounded-lg text-sm font-medium text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.85} />
            <span className="sm:hidden">Notes</span>
            <span className="hidden sm:inline">Back to notes</span>
          </button>

          <button
            type="button"
            onClick={() => scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
            tabIndex={isTitleScrolled ? 0 : -1}
            aria-hidden={!isTitleScrolled}
            title={compactDisplayTitle}
            className={`min-w-0 truncate text-left font-serif text-sm sm:text-[15px] text-ink px-1.5 py-1 rounded-md hover:bg-surface-subtle/70 transition-all duration-150 cursor-pointer ${
              isTitleScrolled
                ? 'opacity-100 translate-y-0'
                : 'opacity-0 translate-y-1 pointer-events-none'
            }`}
          >
            {compactDisplayTitle}
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {saveState !== 'idle' && (
            <span
              aria-live="polite"
              className={`mr-0.5 text-[11px] sm:text-xs shrink-0 ${
                saveState === 'saving' ? 'text-ink-muted' : 'text-accent'
              }`}
            >
              {saveState === 'saving' ? 'Saving...' : 'Saved'}
            </span>
          )}

          <FolderPickerPopover
            currentFolder={note.folder}
            folders={allFolders}
            onSelect={(nextFolder) => {
              flushPending();
              void onUpdate(note.id, { folder: nextFolder });
            }}
            onCreateFolder={onCreateFolder}
            variant="pill"
            ariaLabel="Change note folder"
          />

          <button
            type="button"
            onClick={() => void onUpdate(note.id, { pinned: !note.pinned })}
            aria-pressed={note.pinned}
            aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
            title={note.pinned ? 'Unpin note' : 'Pin note'}
            className={`inline-flex items-center justify-center gap-1.5 h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
              note.pinned
                ? 'bg-accent-soft text-accent border-accent/30'
                : 'bg-surface-subtle text-ink-secondary border-hairline hover:text-ink'
            }`}
          >
            <Pin className="h-3.5 w-3.5" strokeWidth={1.85} />
            <span className="hidden sm:inline">{note.pinned ? 'Pinned' : 'Pin'}</span>
          </button>

          <div ref={moreMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setIsMoreMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={isMoreMenuOpen}
              aria-label="More note options"
              title="More options"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors cursor-pointer shrink-0 ${
                isMoreMenuOpen
                  ? 'bg-surface-subtle text-ink'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-subtle'
              }`}
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={1.85} />
            </button>

            {isMoreMenuOpen && (
              <div
                role="menu"
                aria-label="Note options"
                className="absolute right-0 top-full mt-1.5 z-40 w-56 rounded-xl border border-hairline bg-surface shadow-xl py-1.5 text-xs text-ink"
              >
                <div className="px-3 py-1.5 space-y-0.5 text-[11px] text-ink-muted">
                  <p className="tabular-nums">
                    {wordCount} {wordCount === 1 ? 'word' : 'words'} · {charCount} chars
                  </p>
                  {editedLabel && <p>Edited {editedLabel}</p>}
                </div>

                <div className="my-1 h-px bg-hairline" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleCopyMarkdown()}
                  className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  {copiedMarkdown ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-accent" strokeWidth={2} />
                  ) : (
                    <Copy className="h-3.5 w-3.5 shrink-0 opacity-80" strokeWidth={1.85} />
                  )}
                  <span className={copiedMarkdown ? 'text-accent font-medium' : ''}>
                    {copiedMarkdown ? 'Copied!' : 'Copy as Markdown'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleExportPdf}
                  className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  <FileDown className="h-3.5 w-3.5 shrink-0 opacity-80" strokeWidth={1.85} />
                  <span>Export as PDF</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsMoreMenuOpen(false);
                    handleBack();
                  }}
                  className="hidden xl:flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0 opacity-80" strokeWidth={1.85} />
                  <span>Close note</span>
                </button>

                <div className="my-1 h-px bg-hairline" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleDelete}
                  className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0 opacity-85" strokeWidth={1.85} />
                  <span>Delete note</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div
        ref={scrollContainerRef}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            editorHandleRef.current?.focus();
          }
        }}
        className="flex-1 min-h-0 overflow-y-auto"
      >
        <div className="max-w-3xl mx-auto px-5 sm:px-8 pt-6 sm:pt-10 pb-28 md:pb-16 space-y-4 sm:space-y-5">
          {linkedDailyDate && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-muted">
                {formatDailyNoteTitle(linkedDailyDate)} · Daily note
              </span>

              <button
                type="button"
                onClick={() => {
                  flushPending();
                  setSelectedDate(linkedDailyDate);
                  setActiveTab('tasks');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border border-hairline bg-surface-subtle text-ink-secondary hover:text-ink transition-colors cursor-pointer"
              >
                <span>Tasks · {formatShortDate(linkedDailyDate)}</span>
                <ArrowUpRight className="h-3 w-3" strokeWidth={1.85} />
              </button>
            </div>
          )}

          <div className="pb-3 md:pb-0 border-b border-hairline/50 md:border-b-0">
            <textarea
              ref={titleInputRef}
              rows={1}
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              onBlur={flushPending}
              onKeyDown={handleTitleKeyDown}
              placeholder="Note title..."
              aria-label="Note title"
              className="w-full resize-none overflow-hidden bg-transparent font-serif text-[1.875rem] sm:text-[2.25rem] leading-[1.18] font-normal tracking-tight text-ink placeholder:text-ink-muted/60 focus:outline-none"
            />
          </div>

          <RichNoteEditor
            ref={editorHandleRef}
            noteId={note.id}
            dailyNoteDate={linkedDailyDate}
            value={content}
            onChange={handleContentChange}
            onBlur={flushPending}
            notes={allNotes}
            excludeNoteId={note.id}
            onOpenNote={(targetId) => {
              flushPending();
              onOpenNote(targetId);
            }}
            onCreateNote={onCreateNote}
          />

          {hasBacklinks && (
            <section
              aria-label="Linked from"
              className="pt-5 border-t border-hairline/70 space-y-2.5"
            >
              <h2 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Linked from
              </h2>

              <div className="flex flex-wrap gap-2">
                {backlinks.notes.map((refNote) => (
                  <button
                    key={refNote.id}
                    type="button"
                    onClick={() => {
                      flushPending();
                      onOpenNote(refNote.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-hairline bg-surface hover:bg-surface-subtle text-xs text-ink transition-colors cursor-pointer"
                  >
                    <StickyNote className="h-3.5 w-3.5 text-accent shrink-0" strokeWidth={1.85} />
                    <span>{getNoteDisplayTitle(refNote)}</span>
                    <ArrowUpRight className="h-3 w-3 text-ink-muted" strokeWidth={1.85} />
                  </button>
                ))}

                {backlinks.tasks.map((refTask) => (
                  <button
                    key={refTask.id}
                    type="button"
                    onClick={() => {
                      flushPending();
                      openTaskDate(refTask);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-hairline bg-surface hover:bg-surface-subtle text-xs text-ink transition-colors cursor-pointer"
                  >
                    {refTask.startTime ? (
                      <CalendarClock className="h-3.5 w-3.5 text-accent shrink-0" strokeWidth={1.85} />
                    ) : (
                      <CheckSquare className="h-3.5 w-3.5 text-accent shrink-0" strokeWidth={1.85} />
                    )}
                    <span>{refTask.title}</span>
                    <span className="text-ink-muted">· {formatShortDate(refTask.date)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

const FILTER_OPTIONS: { value: NoteFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'notes', label: 'Notes' },
  { value: 'daily', label: 'Daily' },
];

interface NotesViewProps {
  onFullBleedChange?: (fullBleed: boolean) => void;
}

export function NotesView({ onFullBleedChange }: NotesViewProps = {}) {
  const {
    data,
    activeNoteId,
    setActiveNoteId,
    openNote,
    addNote,
    updateNote,
    deleteNote,
    restoreNote,
    createNoteFolder,
    renameNoteFolder,
    deleteNoteFolder,
  } = usePlanner();

  const [searchQuery, setSearchQuery] = useState('');
  const [noteFilter, setNoteFilter] = useState<NoteFilter>('all');
  const [viewMode, setViewMode] = useState<NotesViewMode>('list');
  const [newlyCreatedId, setNewlyCreatedId] = useState<string | null>(null);
  const [deletedSnapshot, setDeletedSnapshot] = useState<DeletedNoteSnapshot | null>(null);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [creatingFolderParent, setCreatingFolderParent] = useState<string | null | undefined>(
    undefined,
  );
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderPath, setRenamingFolderPath] = useState<string | null>(null);
  const [renameFolderDraft, setRenameFolderDraft] = useState('');
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState<string | null>(null);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [openFolderMenuPath, setOpenFolderMenuPath] = useState<string | null>(null);
  const [openNoteMenuKey, setOpenNoteMenuKey] = useState<string | null>(null);
  const [splitListCollapsed, setSplitListCollapsed] = useState(false);

  const undoTimerRef = useRef<number | null>(null);
  const newFolderInputRef = useRef<HTMLInputElement | null>(null);
  const renameFolderInputRef = useRef<HTMLInputElement | null>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement | null>(null);
  const graphRef = useRef<NotesGraphViewHandle | null>(null);

  const clearUndoTimer = () => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  };

  useEffect(() => clearUndoTimer, []);

  useEffect(() => {
    if (creatingFolderParent !== undefined) {
      newFolderInputRef.current?.focus();
    }
  }, [creatingFolderParent]);

  useEffect(() => {
    if (renamingFolderPath !== null) {
      renameFolderInputRef.current?.focus();
      renameFolderInputRef.current?.select();
    }
  }, [renamingFolderPath]);

  useEffect(() => {
    if (mobileSearchOpen) {
      mobileSearchInputRef.current?.focus();
    }
  }, [mobileSearchOpen]);

  useEffect(() => {
    if (openFolderMenuPath === null) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-folder-menu]')) return;
      setOpenFolderMenuPath(null);
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenFolderMenuPath(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openFolderMenuPath]);

  useEffect(() => {
    if (openNoteMenuKey === null) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-note-row-menu]')) return;
      setOpenNoteMenuKey(null);
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenNoteMenuKey(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openNoteMenuKey]);

  const activeNote = useMemo(
    () => (activeNoteId ? data.keepNotes.find((n) => n.id === activeNoteId) ?? null : null),
    [data.keepNotes, activeNoteId],
  );

  useEffect(() => {
    onFullBleedChange?.(true);
    return () => {
      onFullBleedChange?.(false);
    };
  }, [onFullBleedChange]);

  const allFolders = useMemo(
    () => collectAllFolders(data.noteFolders, data.keepNotes),
    [data.noteFolders, data.keepNotes],
  );

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const isSearching = trimmedQuery !== '';

  const filterScopedNotes = useMemo(
    () =>
      data.keepNotes.filter((note) => {
        if (noteFilter === 'notes' && isDailyKeepNote(note)) return false;
        if (noteFilter === 'daily' && !isDailyKeepNote(note)) return false;
        return true;
      }),
    [data.keepNotes, noteFilter],
  );

  const { allFilteredNotes, pinnedNotes, regularNotes } = useMemo(() => {
    const filtered = filterScopedNotes
      .filter((note) => {
        if (trimmedQuery === '') return true;
        if (note.title.toLowerCase().includes(trimmedQuery)) return true;
        if (getNoteDisplayTitle(note).toLowerCase().includes(trimmedQuery)) return true;
        if (note.folder && note.folder.toLowerCase().includes(trimmedQuery)) return true;
        return stripMarkdown(note.content).toLowerCase().includes(trimmedQuery);
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return {
      allFilteredNotes: filtered,
      pinnedNotes: filtered.filter((note) => note.pinned),
      regularNotes: filtered.filter((note) => !note.pinned),
    };
  }, [filterScopedNotes, trimmedQuery]);

  const folderTree = useMemo(
    () =>
      buildFolderTree(data.noteFolders, allFilteredNotes, {
        includeEmptyFolders: noteFilter !== 'daily',
      }),
    [data.noteFolders, allFilteredNotes, noteFilter],
  );

  const unpinnedRootNotes = useMemo(
    () => folderTree.rootNotes.filter((note) => !note.pinned),
    [folderTree.rootNotes],
  );

  const noteGraph = useMemo(
    () =>
      viewMode === 'graph'
        ? buildNoteGraph(filterScopedNotes, data.keepNotes)
        : null,
    [viewMode, filterScopedNotes, data.keepNotes],
  );

  const expandFolderWithAncestors = (folderPath: string) => {
    const ancestors = getAncestorFolders(folderPath);
    if (ancestors.length === 0) return;
    setExpandedFolders((prev) => {
      const next = { ...prev };
      for (const ancestor of ancestors) {
        next[ancestor] = true;
      }
      return next;
    });
  };

  const toggleFolderExpanded = (folderPath: string) => {
    setExpandedFolders((prev) => ({
      ...prev,
      [folderPath]: !prev[folderPath],
    }));
  };

  const handleCreateNote = async (folder?: string) => {
    if (folder) {
      expandFolderWithAncestors(folder);
    }
    const created = await addNote(folder ? { folder } : undefined);
    setNewlyCreatedId(created.id);
    setActiveNoteId(created.id);
  };

  const startCreateFolder = (parentPath: string | null) => {
    setRenamingFolderPath(null);
    setConfirmDeleteFolder(null);
    setNewFolderName('');
    setCreatingFolderParent(parentPath);
    if (parentPath) {
      expandFolderWithAncestors(parentPath);
    }
  };

  const handleSubmitNewFolder = async () => {
    const rawSegment = newFolderName.trim();
    if (!rawSegment) {
      setCreatingFolderParent(undefined);
      return;
    }
    const targetPath = creatingFolderParent ? `${creatingFolderParent}/${rawSegment}` : rawSegment;
    const created = await createNoteFolder(targetPath);
    setCreatingFolderParent(undefined);
    setNewFolderName('');
    if (created) {
      expandFolderWithAncestors(created);
    }
  };

  const startRenameFolder = (folderPath: string, currentName: string) => {
    setCreatingFolderParent(undefined);
    setConfirmDeleteFolder(null);
    setRenamingFolderPath(folderPath);
    setRenameFolderDraft(currentName);
  };

  const handleSubmitRenameFolder = async () => {
    if (!renamingFolderPath) return;
    const trimmed = renameFolderDraft.trim();
    const oldPath = renamingFolderPath;
    setRenamingFolderPath(null);
    setRenameFolderDraft('');

    if (!trimmed) return;
    const parent = getParentFolder(oldPath);
    const nextPath = normalizeFolderPath(parent ? `${parent}/${trimmed}` : trimmed);
    if (!nextPath || nextPath === oldPath) return;

    const renamed = await renameNoteFolder(oldPath, nextPath);
    if (renamed) {
      setExpandedFolders((prev) => {
        const next: Record<string, boolean> = {};
        for (const [key, isOpen] of Object.entries(prev)) {
          if (key === oldPath) {
            next[renamed] = isOpen;
          } else if (key.startsWith(`${oldPath}/`)) {
            next[`${renamed}${key.slice(oldPath.length)}`] = isOpen;
          } else {
            next[key] = isOpen;
          }
        }
        return next;
      });
    }
  };

  const handleRequestDeleteFolder = (node: FolderTreeNode) => {
    setCreatingFolderParent(undefined);
    setRenamingFolderPath(null);
    const hasNotesInSubtree = data.keepNotes.some(
      (note) =>
        note.folder === node.path || Boolean(note.folder?.startsWith(`${node.path}/`)),
    );
    if (!hasNotesInSubtree && node.children.length === 0) {
      void deleteNoteFolder(node.path, 'move-to-root');
      return;
    }
    setConfirmDeleteFolder(node.path);
  };

  const handleConfirmDeleteFolder = async (
    folderPath: string,
    mode: 'move-to-root' | 'delete-notes',
  ) => {
    setConfirmDeleteFolder(null);
    await deleteNoteFolder(folderPath, mode);
  };

  const handleDeleteNoteWithUndo = async (targetNote: KeepNote) => {
    clearUndoTimer();
    const linkedDate = getLinkedDailyDate(targetNote);
    const dailyNote = linkedDate ? data.dailyNotes[linkedDate] : undefined;

    setDeletedSnapshot({
      note: targetNote,
      dailyNote,
      label: isDailyKeepNote(targetNote) ? 'Daily note deleted' : 'Note deleted',
    });

    await deleteNote(targetNote.id);

    undoTimerRef.current = window.setTimeout(() => {
      setDeletedSnapshot(null);
      undoTimerRef.current = null;
    }, 6000);
  };

  const handleUndoDelete = async () => {
    if (!deletedSnapshot) return;
    const snapshot = deletedSnapshot;
    clearUndoTimer();
    setDeletedSnapshot(null);
    await restoreNote(snapshot.note, snapshot.dailyNote);
  };

  const undoToast = deletedSnapshot ? (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-xl border border-hairline bg-surface px-4 py-2.5 shadow-xl text-xs sm:text-sm text-ink"
    >
      <span>{deletedSnapshot.label}</span>
      <button
        type="button"
        onClick={() => void handleUndoDelete()}
        className="inline-flex items-center gap-1 font-medium text-accent hover:text-accent-hover transition-colors cursor-pointer"
      >
        <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
        <span>Undo</span>
      </button>
      <button
        type="button"
        onClick={() => {
          clearUndoTimer();
          setDeletedSnapshot(null);
        }}
        aria-label="Dismiss"
        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  ) : null;

  const renderNoteRow = (
    note: KeepNote,
    options?: { showFolderBadge?: boolean; sectionKey?: string },
  ) => {
    const preview = formatNotePreview(note.content, 'multiline');
    const displayTitle = getNoteDisplayTitle(note);
    const isDaily = isDailyKeepNote(note);
    const isActiveRow = activeNote?.id === note.id;
    const showFolderBadge = Boolean(options?.showFolderBadge && note.folder);
    const rowMenuKey = `${options?.sectionKey ?? 'root'}::${note.id}`;

    return (
      <div
        key={rowMenuKey}
        className={`group flex items-start gap-2.5 sm:gap-3 py-3 px-2 -mx-2 rounded-xl transition-colors ${
          isActiveRow ? 'bg-accent-soft/60' : 'hover:bg-surface-subtle/55'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            setNewlyCreatedId(null);
            setActiveNoteId(note.id);
          }}
          className="flex-1 min-w-0 text-left cursor-pointer space-y-1"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-[15px] font-medium text-ink truncate">
              {displayTitle}
            </span>
            {note.pinned && (
              <Pin className="h-3 w-3 shrink-0 text-accent" strokeWidth={2} aria-label="Pinned" />
            )}
            {isDaily && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-surface-subtle border border-hairline/70 text-[10px] font-medium text-ink-muted">
                Daily
              </span>
            )}
            {showFolderBadge && note.folder && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-surface-subtle border border-hairline/70 text-[11px] text-ink-muted max-w-[180px]">
                <Folder className="h-2.5 w-2.5 shrink-0" strokeWidth={1.85} />
                <span className="truncate">{note.folder}</span>
              </span>
            )}
            <span className="text-[11px] text-ink-muted shrink-0">
              {formatShortDate(note.updatedAt.slice(0, 10))}
            </span>
          </div>

          {preview !== '' && (
            <p className="text-sm text-ink-secondary line-clamp-2 leading-relaxed whitespace-pre-line">
              {preview}
            </p>
          )}
        </button>

        <div className="relative sm:hidden shrink-0 -my-1" data-note-row-menu>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOpenNoteMenuKey((prev) => (prev === rowMenuKey ? null : rowMenuKey));
            }}
            aria-expanded={openNoteMenuKey === rowMenuKey}
            aria-haspopup="menu"
            aria-label={`Actions for "${displayTitle}"`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <MoreHorizontal className="h-4 w-4" strokeWidth={1.85} />
          </button>

          {openNoteMenuKey === rowMenuKey && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-1 z-30 w-44 rounded-xl border border-hairline bg-surface shadow-lg py-1 text-xs"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenNoteMenuKey(null);
                  void updateNote(note.id, { pinned: !note.pinned });
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                <Pin className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.85} />
                <span>{note.pinned ? 'Unpin note' : 'Pin note'}</span>
              </button>
              {allFolders.length > 0 && (
                <>
                  <div className="my-1 border-t border-hairline" />
                  <div className="px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                    Move to folder
                  </div>
                  {note.folder && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenNoteMenuKey(null);
                        void updateNote(note.id, { folder: undefined });
                      }}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-ink-secondary hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                      <span className="truncate">No folder (root)</span>
                    </button>
                  )}
                  {allFolders.slice(0, 6).map((folderPath) => (
                    <button
                      key={folderPath}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenNoteMenuKey(null);
                        expandFolderWithAncestors(folderPath);
                        void updateNote(note.id, { folder: folderPath });
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <Folder className="h-3 w-3 shrink-0 text-ink-muted" strokeWidth={1.85} />
                        <span className="truncate">{folderPath}</span>
                      </span>
                      {note.folder === folderPath && (
                        <Check className="h-3 w-3 shrink-0 text-accent" strokeWidth={2} />
                      )}
                    </button>
                  ))}
                </>
              )}
              <div className="my-1 border-t border-hairline" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenNoteMenuKey(null);
                  void handleDeleteNoteWithUndo(note);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                <span>Delete note</span>
              </button>
            </div>
          )}
        </div>

        <div className="hidden sm:flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
          <FolderPickerPopover
            currentFolder={note.folder}
            folders={allFolders}
            onSelect={(nextFolder) => {
              if (nextFolder) {
                expandFolderWithAncestors(nextFolder);
              }
              void updateNote(note.id, { folder: nextFolder });
            }}
            onCreateFolder={createNoteFolder}
            ariaLabel={`Move "${displayTitle}" to folder`}
          />

          <button
            type="button"
            onClick={() => void updateNote(note.id, { pinned: !note.pinned })}
            aria-label={note.pinned ? `Unpin "${displayTitle}"` : `Pin "${displayTitle}"`}
            title={note.pinned ? 'Unpin' : 'Pin'}
            className={`inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-lg transition-colors cursor-pointer ${
              note.pinned
                ? 'text-accent hover:bg-surface'
                : 'text-ink-muted hover:text-ink hover:bg-surface'
            }`}
          >
            <Pin className="h-3.5 w-3.5" strokeWidth={1.85} />
          </button>

          <button
            type="button"
            onClick={() => void handleDeleteNoteWithUndo(note)}
            aria-label={`Delete "${displayTitle}"`}
            title="Delete"
            className="inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-surface transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
          </button>
        </div>
      </div>
    );
  };

  const renderInlineNewFolderForm = (placeholder: string) => (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void handleSubmitNewFolder();
      }}
      className="flex items-center gap-2 py-2 px-2 -mx-2 rounded-xl bg-surface-subtle/70 border border-hairline"
    >
      <FolderPlus className="h-4 w-4 text-accent shrink-0" strokeWidth={1.85} />
      <input
        ref={newFolderInputRef}
        type="text"
        value={newFolderName}
        onChange={(event) => setNewFolderName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setCreatingFolderParent(undefined);
            setNewFolderName('');
          }
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className="flex-1 min-w-0 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
      />
      <button
        type="submit"
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-accent-soft text-accent hover:bg-accent-soft/80 transition-colors cursor-pointer"
      >
        <Check className="h-3.5 w-3.5" strokeWidth={2} />
        <span>Create</span>
      </button>
      <button
        type="button"
        onClick={() => {
          setCreatingFolderParent(undefined);
          setNewFolderName('');
        }}
        aria-label="Cancel folder creation"
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </form>
  );

  const renderFolderBranch = (node: FolderTreeNode) => {
    const isExpanded = Boolean(expandedFolders[node.path]);
    const isRenaming = renamingFolderPath === node.path;
    const isConfirmingDelete = confirmDeleteFolder === node.path;
    const isCreatingSubfolder = creatingFolderParent === node.path;

    return (
      <div key={node.path} className="space-y-0.5">
        <div className="group flex items-center gap-1.5 py-2 px-2 -mx-2 rounded-xl hover:bg-surface-subtle/55 transition-colors">
          {isRenaming ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleSubmitRenameFolder();
              }}
              className="flex flex-1 items-center gap-2 min-w-0"
            >
              <Folder className="h-4 w-4 text-accent shrink-0" strokeWidth={1.85} />
              <input
                ref={renameFolderInputRef}
                type="text"
                value={renameFolderDraft}
                onChange={(event) => setRenameFolderDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    setRenamingFolderPath(null);
                    setRenameFolderDraft('');
                  }
                }}
                aria-label={`Rename folder "${node.name}"`}
                className="flex-1 min-w-0 rounded-md border border-accent/50 bg-surface px-2 py-0.5 text-sm text-ink focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Save folder name"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent hover:bg-accent-soft/80 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setRenamingFolderPath(null);
                  setRenameFolderDraft('');
                }}
                aria-label="Cancel rename"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <>
              <button
                type="button"
                onClick={() => toggleFolderExpanded(node.path)}
                aria-expanded={isExpanded}
                className="flex flex-1 items-center gap-2 min-w-0 text-left cursor-pointer"
              >
                {isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 text-ink-muted shrink-0" strokeWidth={2} />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-ink-muted shrink-0" strokeWidth={2} />
                )}
                {isExpanded ? (
                  <FolderOpen className="h-4 w-4 text-accent shrink-0" strokeWidth={1.85} />
                ) : (
                  <Folder className="h-4 w-4 text-ink-secondary shrink-0" strokeWidth={1.85} />
                )}
                <span className="text-sm font-medium text-ink truncate">{node.name}</span>
                <span className="text-[11px] text-ink-muted shrink-0">
                  {node.totalNoteCount}
                </span>
              </button>

              <div className="hidden sm:flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={() => void handleCreateNote(node.path)}
                  aria-label={`New note in "${node.name}"`}
                  title="New note in folder"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-accent hover:bg-surface transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
                <button
                  type="button"
                  onClick={() => startCreateFolder(node.path)}
                  aria-label={`New subfolder in "${node.name}"`}
                  title="New subfolder"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
                >
                  <FolderPlus className="h-3.5 w-3.5" strokeWidth={1.85} />
                </button>
                <button
                  type="button"
                  onClick={() => startRenameFolder(node.path, node.name)}
                  aria-label={`Rename "${node.name}"`}
                  title="Rename folder"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" strokeWidth={1.85} />
                </button>
                <button
                  type="button"
                  onClick={() => handleRequestDeleteFolder(node)}
                  aria-label={`Delete "${node.name}"`}
                  title="Delete folder"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-surface transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                </button>
              </div>

              <div className="relative sm:hidden shrink-0" data-folder-menu>
                <button
                  type="button"
                  onClick={() =>
                    setOpenFolderMenuPath((prev) => (prev === node.path ? null : node.path))
                  }
                  aria-expanded={openFolderMenuPath === node.path}
                  aria-haspopup="menu"
                  aria-label={`Actions for folder "${node.name}"`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  <MoreHorizontal className="h-4 w-4" strokeWidth={1.85} />
                </button>

                {openFolderMenuPath === node.path && (
                  <div
                    role="menu"
                    className="absolute right-0 top-full mt-1 z-30 w-44 rounded-xl border border-hairline bg-surface shadow-lg py-1 text-xs"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenFolderMenuPath(null);
                        void handleCreateNote(node.path);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5 text-accent" strokeWidth={2} />
                      <span>New note</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenFolderMenuPath(null);
                        startCreateFolder(node.path);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                      <FolderPlus className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.85} />
                      <span>New subfolder</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenFolderMenuPath(null);
                        startRenameFolder(node.path, node.name);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.85} />
                      <span>Rename</span>
                    </button>
                    <div className="my-1 border-t border-hairline" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenFolderMenuPath(null);
                        handleRequestDeleteFolder(node);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-rose-600 dark:text-rose-400 hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                      <span>Delete folder</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {isConfirmingDelete && (
          <div className="ml-5 my-1.5 rounded-xl border border-hairline bg-surface-subtle/80 p-3 space-y-2 text-xs">
            <p className="text-ink">
              Delete folder <span className="font-medium">{node.name}</span>?
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleConfirmDeleteFolder(node.path, 'move-to-root')}
                className="px-2.5 py-1 rounded-lg font-medium border border-hairline bg-surface text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                Keep notes
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteFolder(node.path, 'delete-notes')}
                className="px-2.5 py-1 rounded-lg font-medium bg-rose-600/10 text-rose-600 dark:text-rose-400 hover:bg-rose-600/20 transition-colors cursor-pointer"
              >
                Delete folder &amp; notes
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteFolder(null)}
                className="px-2 py-1 rounded-lg text-ink-muted hover:text-ink transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {isExpanded && (
          <div className="ml-3 pl-3.5 border-l border-hairline/70 space-y-0.5">
            {isCreatingSubfolder && renderInlineNewFolderForm(`Subfolder in ${node.name}...`)}

            {node.children.map((child) => renderFolderBranch(child))}

            {node.notes.length > 0 && (
              <div className="divide-y divide-hairline/60">
                {node.notes.map((note) =>
                  renderNoteRow(note, { sectionKey: `folder:${node.path}` }),
                )}
              </div>
            )}

            {!isCreatingSubfolder && node.children.length === 0 && node.notes.length === 0 && (
              <p className="py-2 text-xs text-ink-muted italic">Empty folder</p>
            )}
          </div>
        )}
      </div>
    );
  };

  const totalMatching = pinnedNotes.length + regularNotes.length;
  const hasVisibleFolders = !isSearching && folderTree.folders.length > 0;
  const hasAnyNotesOrFolders =
    data.keepNotes.length > 0 || allFolders.length > 0 || creatingFolderParent !== undefined;

  const notesListBody = !hasAnyNotesOrFolders ? (
    <div className="py-8 space-y-4">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent border border-hairline">
          <StickyNote className="h-4 w-4" strokeWidth={1.85} />
        </span>
        <p className="text-sm text-ink">No notes yet.</p>
      </div>

      <button
        type="button"
        onClick={() => void handleCreateNote()}
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium text-accent bg-accent-soft/55 hover:bg-accent-soft hover:text-accent-hover transition-colors cursor-pointer"
      >
        <Plus className="h-4 w-4" strokeWidth={2} />
        <span>New note</span>
      </button>
    </div>
  ) : isSearching ? (
    totalMatching === 0 ? (
      <p className="py-6 text-sm text-ink-muted">
        No notes matching &ldquo;{searchQuery.trim()}&rdquo;.
      </p>
    ) : (
      <div className="space-y-6">
        {pinnedNotes.length > 0 && (
          <section className="space-y-1">
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Pinned
            </h2>
            <div className="divide-y divide-hairline/70">
              {pinnedNotes.map((note) =>
                renderNoteRow(note, { showFolderBadge: true, sectionKey: 'search-pinned' }),
              )}
            </div>
          </section>
        )}

        {regularNotes.length > 0 && (
          <section className="space-y-1">
            {pinnedNotes.length > 0 && (
              <h2 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Notes
              </h2>
            )}
            <div className="divide-y divide-hairline/70">
              {regularNotes.map((note) =>
                renderNoteRow(note, { showFolderBadge: true, sectionKey: 'search-regular' }),
              )}
            </div>
          </section>
        )}
      </div>
    )
  ) : totalMatching === 0 && !hasVisibleFolders && creatingFolderParent === undefined ? (
    <p className="py-6 text-sm text-ink-muted">
      {noteFilter === 'daily' ? 'No daily notes yet.' : 'No standalone notes yet.'}
    </p>
  ) : (
    <div className="space-y-6">
      {pinnedNotes.length > 0 && (
        <section className="space-y-1">
          <h2 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Pinned
          </h2>
          <div className="divide-y divide-hairline/70">
            {pinnedNotes.map((note) =>
              renderNoteRow(note, { showFolderBadge: true, sectionKey: 'pinned' }),
            )}
          </div>
        </section>
      )}

      {(hasVisibleFolders || creatingFolderParent === null) && (
        <section className="space-y-1">
          <h2 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
            Folders
          </h2>
          <div className="space-y-0.5">
            {creatingFolderParent === null &&
              renderInlineNewFolderForm('Folder name (e.g. Projects or Work/Q4)...')}
            {folderTree.folders.map((folderNode) => renderFolderBranch(folderNode))}
          </div>
        </section>
      )}

      {unpinnedRootNotes.length > 0 && (
        <section className="space-y-1">
          {(pinnedNotes.length > 0 || hasVisibleFolders || creatingFolderParent === null) && (
            <h2 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Notes
            </h2>
          )}
          <div className="divide-y divide-hairline/70">
            {unpinnedRootNotes.map((note) =>
              renderNoteRow(note, { sectionKey: 'root' }),
            )}
          </div>
        </section>
      )}
    </div>
  );

  if (activeNote) {
    return (
      <div className="flex flex-1 min-h-0 w-full">
        {!splitListCollapsed && (
          <aside
            aria-label="Notes list"
            className="hidden xl:flex xl:flex-col w-[320px] 2xl:w-[360px] shrink-0 border-r border-hairline bg-sidebar/35 min-h-0"
          >
            <div className="shrink-0 px-4 pt-6 pb-3 border-b border-hairline space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif text-xl font-normal tracking-tight text-ink">Notes</h2>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveNoteId(null);
                      setViewMode('graph');
                    }}
                    aria-label="Open graph view"
                    title="Graph view"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <Network className="h-3.5 w-3.5" strokeWidth={1.85} />
                  </button>
                  <button
                    type="button"
                    onClick={() => startCreateFolder(null)}
                    aria-label="New folder"
                    title="New folder"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <FolderPlus className="h-3.5 w-3.5" strokeWidth={1.85} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCreateNote()}
                    aria-label="New note"
                    title="New note"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-accent bg-accent-soft/65 hover:bg-accent-soft transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted"
                  strokeWidth={1.85}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search notes..."
                  aria-label="Search notes"
                  className="w-full h-8 rounded-xl border border-hairline bg-surface pl-8 pr-8 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent transition-colors"
                />
                {searchQuery !== '' && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-5 w-5 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              <SegmentedControl
                value={noteFilter}
                onChange={setNoteFilter}
                role="group"
                ariaLabel="Filter notes"
                size="sm"
                fullWidth
                options={FILTER_OPTIONS}
              />
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3">
              {notesListBody}
            </div>
          </aside>
        )}

        <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-canvas">
          <NoteEditor
            key={activeNote.id}
            note={activeNote}
            allNotes={data.keepNotes}
            allFolders={allFolders}
            autoFocusTitle={
              activeNote.id === newlyCreatedId ||
              (activeNote.title === '' && activeNote.content === '')
            }
            splitListCollapsed={splitListCollapsed}
            onToggleSplitList={() => setSplitListCollapsed((prev) => !prev)}
            onBack={() => {
              setNewlyCreatedId(null);
              setActiveNoteId(null);
            }}
            onUpdate={updateNote}
            onDelete={handleDeleteNoteWithUndo}
            onOpenNote={(targetId) => {
              setNewlyCreatedId(null);
              openNote(targetId);
            }}
            onCreateNote={(newTitle) =>
              addNote({ title: newTitle, folder: activeNote.folder })
            }
            onCreateFolder={createNoteFolder}
          />
        </div>

        {undoToast}
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full">
      <div className="shrink-0 bg-canvas">
        <div className="max-w-5xl mx-auto px-5 sm:px-8 pt-5 sm:pt-10 pb-3 sm:pb-4 space-y-3 sm:space-y-4">
          <header className="flex items-center justify-between gap-2 pb-4 sm:pb-5 border-b border-hairline">
            <div className="flex items-center gap-3 min-w-0">
              <h1 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight text-ink">
                Notes
              </h1>

              <div className="hidden sm:inline-flex">
                <SegmentedControl
                  value={viewMode}
                  onChange={setViewMode}
                  role="group"
                  ariaLabel="Notes view mode"
                  size="sm"
                  options={[
                    { value: 'list', label: 'List', icon: List },
                    { value: 'graph', label: 'Graph', icon: Network },
                  ]}
                />
              </div>
            </div>

            {/* Mobile compact actions */}
            <div className="flex sm:hidden items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (mobileSearchOpen || searchQuery !== '') {
                    setSearchQuery('');
                    setMobileSearchOpen(false);
                  } else {
                    setMobileSearchOpen(true);
                  }
                }}
                aria-pressed={mobileSearchOpen || searchQuery !== ''}
                aria-label={mobileSearchOpen || searchQuery !== '' ? 'Close filter' : 'Filter notes'}
                title="Filter notes"
                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                  mobileSearchOpen || searchQuery !== ''
                    ? 'bg-accent-soft text-accent'
                    : 'text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                <ListFilter className="h-4 w-4" strokeWidth={1.85} />
              </button>

              <button
                type="button"
                onClick={() => setViewMode((prev) => (prev === 'list' ? 'graph' : 'list'))}
                aria-pressed={viewMode === 'graph'}
                aria-label={viewMode === 'list' ? 'Switch to graph view' : 'Switch to list view'}
                title={viewMode === 'list' ? 'Graph view' : 'List view'}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'graph'
                    ? 'bg-surface-subtle text-accent border border-hairline'
                    : 'text-ink-secondary hover:text-ink hover:bg-surface-subtle'
                }`}
              >
                {viewMode === 'list' ? (
                  <Network className="h-4 w-4" strokeWidth={1.85} />
                ) : (
                  <List className="h-4 w-4" strokeWidth={1.85} />
                )}
              </button>

              {viewMode === 'list' && (
                <button
                  type="button"
                  onClick={() => startCreateFolder(null)}
                  aria-label="New folder"
                  title="New folder"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  <FolderPlus className="h-4 w-4" strokeWidth={1.85} />
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleCreateNote()}
                aria-label="New note"
                className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1.5 ml-0.5 rounded-lg text-xs font-medium text-accent bg-accent-soft/55 hover:bg-accent-soft hover:text-accent-hover transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                <span>New</span>
              </button>
            </div>

            {/* Desktop actions */}
            <div className="hidden sm:flex items-center gap-2 shrink-0">
              {viewMode === 'list' && (
                <button
                  type="button"
                  onClick={() => startCreateFolder(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-ink-secondary border border-hairline bg-surface hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FolderPlus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
                  <span>New folder</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleCreateNote()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-accent bg-accent-soft/55 hover:bg-accent-soft hover:text-accent-hover transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                <span>New note</span>
              </button>
            </div>
          </header>

          {/* Mobile expandable search + lightweight filter strip */}
          <div className="sm:hidden space-y-2.5">
            {(mobileSearchOpen || searchQuery !== '') && (
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted"
                  strokeWidth={1.85}
                />
                <input
                  ref={mobileSearchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchQuery('');
                      setMobileSearchOpen(false);
                    }
                  }}
                  placeholder={viewMode === 'graph' ? 'Highlight notes...' : 'Search notes...'}
                  aria-label="Search notes"
                  className="w-full h-9 rounded-xl border border-hairline bg-surface pl-9 pr-9 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent transition-colors"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setMobileSearchOpen(false);
                  }}
                  aria-label="Close search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <SegmentedControl
              value={noteFilter}
              onChange={setNoteFilter}
              role="group"
              ariaLabel="Filter notes"
              size="sm"
              options={FILTER_OPTIONS}
            />
          </div>

          {/* Desktop search + filter + graph zoom row */}
          <div className="hidden sm:flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted"
                strokeWidth={1.85}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={viewMode === 'graph' ? 'Highlight notes...' : 'Search notes...'}
                aria-label="Search notes"
                className="w-full h-9 rounded-xl border border-hairline bg-surface pl-9 pr-9 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent transition-colors"
              />
              {searchQuery !== '' && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <SegmentedControl
                value={noteFilter}
                onChange={setNoteFilter}
                role="group"
                ariaLabel="Filter notes"
                size="sm"
                options={FILTER_OPTIONS}
              />

              {viewMode === 'graph' && noteGraph && (
                <div
                  role="group"
                  aria-label="Graph zoom controls"
                  className="inline-flex h-9 items-center gap-0.5 rounded-xl border border-hairline bg-surface p-1"
                >
                  <button
                    type="button"
                    onClick={() => graphRef.current?.zoomIn()}
                    aria-label="Zoom in"
                    title="Zoom in"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    onClick={() => graphRef.current?.zoomOut()}
                    aria-label="Zoom out"
                    title="Zoom out"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    onClick={() => graphRef.current?.fitToView()}
                    aria-label="Fit graph to view"
                    title="Fit to view (or double-click canvas)"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {viewMode === 'graph' && noteGraph ? (
        <div className="flex-1 min-h-0 flex flex-col w-full border-t border-hairline">
          <NotesGraphView
            ref={graphRef}
            graph={noteGraph}
            totalNotesCount={data.keepNotes.length}
            searchQuery={searchQuery}
            onCreateNote={() => void handleCreateNote()}
            theme={data.preferences.theme}
            onOpenNote={(targetId) => {
              setNewlyCreatedId(null);
              setActiveNoteId(targetId);
            }}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="max-w-5xl mx-auto px-5 sm:px-8 pt-1 pb-24 md:pb-12">
            {notesListBody}
          </div>
        </div>
      )}

      {undoToast}
    </div>
  );
}
