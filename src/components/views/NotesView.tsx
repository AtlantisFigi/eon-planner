import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarClock,
  CheckSquare,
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
import { formatShortDate } from '../../utils/date';
import { stripMarkdown } from '../../utils/noteMarkdown';
import { getBacklinksForNote } from '../../utils/noteMentions';
import { RichNoteEditor, type RichNoteEditorHandle } from '../notes/RichNoteEditor';

type SaveState = 'idle' | 'saving' | 'saved';
type NoteFilter = 'all' | 'notes' | 'daily';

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
  autoFocusTitle: boolean;
  onBack: () => void;
  onUpdate: (
    id: string,
    patch: Partial<Pick<KeepNote, 'title' | 'content' | 'pinned'>>,
  ) => Promise<void>;
  onDelete: (snapshotNote: KeepNote) => Promise<void>;
  onOpenNote: (noteId: string) => void;
  onCreateNote: (title: string) => Promise<KeepNote>;
}

function NoteEditor({
  note,
  allNotes,
  autoFocusTitle,
  onBack,
  onUpdate,
  onDelete,
  onOpenNote,
  onCreateNote,
}: NoteEditorProps) {
  const { data, openTaskDate, setSelectedDate, setActiveTab } = usePlanner();
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const [saveState, setSaveState] = useState<SaveState>('idle');

  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const editorHandleRef = useRef<RichNoteEditorHandle | null>(null);
  const pendingRef = useRef<{ title?: string; content?: string } | null>(null);
  const timerRef = useRef<number | null>(null);
  const currentIdRef = useRef(note.id);
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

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

    return () => {
      flushPending();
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
    setTitle(nextTitle);
    scheduleUpdate({ title: nextTitle });
  };

  const handleContentChange = (nextContent: string) => {
    setContent(nextContent);
    scheduleUpdate({ content: nextContent });
  };

  const handleTitleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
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

  const backlinks = useMemo(
    () => getBacklinksForNote(note, allNotes, data.tasks),
    [note, allNotes, data.tasks],
  );

  const hasBacklinks = backlinks.notes.length > 0 || backlinks.tasks.length > 0;
  const linkedDailyDate = getLinkedDailyDate(note);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-hairline">
        <button
          type="button"
          onClick={handleBack}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 -ml-2.5 rounded-lg text-sm font-medium text-ink-secondary hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.85} />
          <span>Back to notes</span>
        </button>

        <div className="flex items-center gap-1.5">
          {saveState !== 'idle' && (
            <span
              aria-live="polite"
              className={`mr-1.5 text-xs ${
                saveState === 'saving' ? 'text-ink-muted' : 'text-accent'
              }`}
            >
              {saveState === 'saving' ? 'Saving...' : 'Saved'}
            </span>
          )}

          {linkedDailyDate && (
            <button
              type="button"
              onClick={() => {
                flushPending();
                setSelectedDate(linkedDailyDate);
                setActiveTab('tasks');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-hairline bg-surface-subtle text-ink-secondary hover:text-ink transition-colors cursor-pointer"
            >
              <span>Tasks · {formatShortDate(linkedDailyDate)}</span>
              <ArrowUpRight className="h-3 w-3" strokeWidth={1.85} />
            </button>
          )}

          <button
            type="button"
            onClick={() => void onUpdate(note.id, { pinned: !note.pinned })}
            aria-pressed={note.pinned}
            aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
            title={note.pinned ? 'Unpin note' : 'Pin note'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              note.pinned
                ? 'bg-accent-soft text-accent border-accent/30'
                : 'bg-surface-subtle text-ink-secondary border-hairline hover:text-ink'
            }`}
          >
            <Pin className="h-3.5 w-3.5" strokeWidth={1.85} />
            <span>{note.pinned ? 'Pinned' : 'Pin'}</span>
          </button>

          <button
            type="button"
            onClick={handleDelete}
            aria-label="Delete note"
            title="Delete note"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.85} />
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <input
          ref={titleInputRef}
          type="text"
          value={title}
          onChange={(e) => handleTitleChange(e.target.value)}
          onBlur={flushPending}
          onKeyDown={handleTitleKeyDown}
          placeholder="Note title..."
          aria-label="Note title"
          className="w-full bg-transparent font-serif text-2xl sm:text-3xl font-normal tracking-tight text-ink placeholder:text-ink-muted/65 focus:outline-none"
        />

        <RichNoteEditor
          ref={editorHandleRef}
          noteId={note.id}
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
      </div>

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
                <span>{refNote.title.trim() || 'Untitled note'}</span>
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
  );
}

const FILTER_OPTIONS: { value: NoteFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'notes', label: 'Notes' },
  { value: 'daily', label: 'Daily' },
];

export function NotesView() {
  const {
    data,
    activeNoteId,
    setActiveNoteId,
    openNote,
    addNote,
    updateNote,
    deleteNote,
    restoreNote,
  } = usePlanner();

  const [searchQuery, setSearchQuery] = useState('');
  const [noteFilter, setNoteFilter] = useState<NoteFilter>('all');
  const [newlyCreatedId, setNewlyCreatedId] = useState<string | null>(null);
  const [deletedSnapshot, setDeletedSnapshot] = useState<DeletedNoteSnapshot | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const clearUndoTimer = () => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  };

  useEffect(() => clearUndoTimer, []);

  const activeNote = useMemo(
    () => (activeNoteId ? data.keepNotes.find((n) => n.id === activeNoteId) ?? null : null),
    [data.keepNotes, activeNoteId],
  );

  const { pinnedNotes, regularNotes } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = data.keepNotes
      .filter((note) => {
        if (noteFilter === 'notes' && isDailyKeepNote(note)) return false;
        if (noteFilter === 'daily' && !isDailyKeepNote(note)) return false;
        if (q === '') return true;
        if (note.title.toLowerCase().includes(q)) return true;
        return stripMarkdown(note.content).toLowerCase().includes(q);
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    return {
      pinnedNotes: filtered.filter((note) => note.pinned),
      regularNotes: filtered.filter((note) => !note.pinned),
    };
  }, [data.keepNotes, searchQuery, noteFilter]);

  const handleCreateNote = async () => {
    const created = await addNote();
    setNewlyCreatedId(created.id);
    setActiveNoteId(created.id);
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

  if (activeNote) {
    return (
      <>
        <NoteEditor
          key={activeNote.id}
          note={activeNote}
          allNotes={data.keepNotes}
          autoFocusTitle={
            activeNote.id === newlyCreatedId ||
            (activeNote.title === '' && activeNote.content === '')
          }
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
          onCreateNote={(newTitle) => addNote({ title: newTitle })}
        />
        {undoToast}
      </>
    );
  }

  const renderNoteRow = (note: KeepNote) => {
    const preview = stripMarkdown(note.content);

    return (
      <div
        key={note.id}
        className="group flex items-start gap-3 py-3.5 px-2 -mx-2 rounded-xl hover:bg-surface-subtle/55 transition-colors"
      >
        <button
          type="button"
          onClick={() => {
            setNewlyCreatedId(null);
            setActiveNoteId(note.id);
          }}
          className="flex-1 min-w-0 text-left cursor-pointer space-y-1"
        >
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-medium text-ink truncate">
              {note.title.trim() || 'Untitled note'}
            </span>
            {note.pinned && (
              <Pin className="h-3 w-3 shrink-0 text-accent" strokeWidth={2} aria-label="Pinned" />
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

        <div className="flex items-center gap-0.5 shrink-0 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={() => void updateNote(note.id, { pinned: !note.pinned })}
            aria-label={note.pinned ? `Unpin "${note.title || 'note'}"` : `Pin "${note.title || 'note'}"`}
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
            aria-label={`Delete "${note.title || 'note'}"`}
            title="Delete"
            className="inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-surface transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
          </button>
        </div>
      </div>
    );
  };

  const totalMatching = pinnedNotes.length + regularNotes.length;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-hairline">
        <h1 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight text-ink">
          Notes
        </h1>

        <button
          type="button"
          onClick={() => void handleCreateNote()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-accent bg-accent-soft/55 hover:bg-accent-soft hover:text-accent-hover transition-colors cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          <span>New note</span>
        </button>
      </header>

      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-muted"
            strokeWidth={1.85}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search notes..."
            aria-label="Search notes"
            className="w-full rounded-xl border border-hairline bg-surface pl-9 pr-9 py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent transition-colors"
          />
          {searchQuery !== '' && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Filter notes"
          className="inline-flex self-start sm:self-auto items-center rounded-xl border border-hairline bg-surface-subtle p-1"
        >
          {FILTER_OPTIONS.map((option) => {
            const active = noteFilter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setNoteFilter(option.value)}
                aria-pressed={active}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {data.keepNotes.length === 0 ? (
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
      ) : totalMatching === 0 ? (
        <p className="py-6 text-sm text-ink-muted">
          {searchQuery.trim() !== ''
            ? `No notes matching "${searchQuery.trim()}".`
            : noteFilter === 'daily'
              ? 'No daily notes yet.'
              : 'No standalone notes yet.'}
        </p>
      ) : (
        <div className="space-y-6">
          {pinnedNotes.length > 0 && (
            <section className="space-y-1">
              <h2 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                Pinned
              </h2>
              <div className="divide-y divide-hairline/70">
                {pinnedNotes.map(renderNoteRow)}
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
                {regularNotes.map(renderNoteRow)}
              </div>
            </section>
          )}
        </div>
      )}

      {undoToast}
    </div>
  );
}
