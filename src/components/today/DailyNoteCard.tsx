import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { usePlanner } from '../../context/PlannerContext';
import type { DailyNote } from '../../types/planner';
import { stripTaskLinkMarkers } from '../../utils/noteMarkdown';
import { MentionTextarea } from '../notes/MentionTextarea';

function restoreTaskLinkMarkers(rawSaved: string, editedDisplay: string): string {
  if (!rawSaved.includes('<!-- task:')) return editedDisplay;
  const markerByCleanLine = new Map<string, string[]>();
  for (const line of rawSaved.replace(/\r\n/g, '\n').split('\n')) {
    const match = line.match(/(\s*<!--\s*task:[a-zA-Z0-9_-]+\s*-->)\s*$/);
    if (!match) continue;
    const clean = line.replace(/\s*<!--\s*task:[a-zA-Z0-9_-]+\s*-->\s*$/, '');
    const list = markerByCleanLine.get(clean) ?? [];
    list.push(match[1]);
    markerByCleanLine.set(clean, list);
  }
  if (markerByCleanLine.size === 0) return editedDisplay;

  return editedDisplay
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      const list = markerByCleanLine.get(line);
      if (list && list.length > 0) {
        const marker = list.shift();
        return `${line}${marker}`;
      }
      return line;
    })
    .join('\n');
}

interface DailyNoteCardProps {
  date: string;
  savedNote: DailyNote | undefined;
  resizeTrigger?: string;
  onSaveNote: (date: string, content: string) => Promise<void>;
}

type SaveState = 'idle' | 'saving' | 'saved';

export function DailyNoteCard({
  date,
  savedNote,
  resizeTrigger,
  onSaveNote,
}: DailyNoteCardProps) {
  const { data, openNote } = usePlanner();
  const [draft, setDraft] = useState<string>(() => stripTaskLinkMarkers(savedNote?.content ?? ''));
  const [saveState, setSaveState] = useState<SaveState>('idle');

  const rawSavedRef = useRef<string>(savedNote?.content ?? '');
  rawSavedRef.current = savedNote?.content ?? '';

  const pendingRef = useRef<{ date: string; content: string } | null>(null);
  const timerRef = useRef<number | null>(null);
  const currentDateRef = useRef<string>(date);
  const saveNoteRef = useRef(onSaveNote);
  saveNoteRef.current = onSaveNote;

  const linkedNote = data.keepNotes.find(
    (n) => n.dailyDate === date || n.id === `daily-${date}`,
  );

  const flushPending = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;

    void saveNoteRef.current(pending.date, pending.content).then(() => {
      if (currentDateRef.current === pending.date) {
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
    currentDateRef.current = date;
    setDraft(stripTaskLinkMarkers(savedNote?.content ?? ''));
    setSaveState('idle');

    return () => {
      flushPending();
    };
    // Flush previous date's pending draft cleanly before switching dates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  useEffect(() => {
    if (!pendingRef.current) {
      setDraft(stripTaskLinkMarkers(savedNote?.content ?? ''));
    }
  }, [savedNote?.content]);

  const handleChange = (nextContent: string) => {
    setDraft(nextContent);
    setSaveState('saving');
    const contentToSave = restoreTaskLinkMarkers(rawSavedRef.current, nextContent);
    pendingRef.current = { date, content: contentToSave };

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      flushPending();
    }, 1000);
  };

  return (
    <section className="mt-8 pt-5 border-t border-hairline/70 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          Note
        </h2>

        <div className="flex items-center gap-3">
          <span
            aria-live="polite"
            className={`text-[11px] transition-opacity ${
              saveState === 'idle'
                ? 'opacity-0'
                : saveState === 'saving'
                  ? 'text-ink-muted opacity-100'
                  : 'text-accent opacity-100'
            }`}
          >
            {saveState === 'saving' ? 'Saving...' : saveState === 'saved' ? 'Saved' : ''}
          </span>

          {linkedNote && (
            <button
              type="button"
              onClick={() => {
                flushPending();
                openNote(linkedNote.id);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:text-accent-hover transition-colors cursor-pointer"
            >
              <span>Open in Notes</span>
              <ArrowUpRight className="h-3 w-3" strokeWidth={1.85} />
            </button>
          )}
        </div>
      </div>

      <MentionTextarea
        value={draft}
        onChange={handleChange}
        onBlur={flushPending}
        autoResize
        minHeightPx={88}
        resizeTrigger={resizeTrigger}
        placeholder="Daily note... Type @ to link a note"
        ariaLabel="Daily Note"
        rows={3}
        notes={data.keepNotes}
        excludeNoteId={linkedNote?.id ?? `daily-${date}`}
        onOpenNote={(noteId) => {
          flushPending();
          openNote(noteId);
        }}
        className="w-full min-h-[88px] resize-none overflow-hidden rounded-lg p-2 -mx-2 bg-transparent hover:bg-surface-subtle/45 focus:bg-surface-subtle/60 text-sm leading-relaxed text-ink placeholder:text-ink-muted/75 focus:outline-none transition-colors"
      />
    </section>
  );
}
