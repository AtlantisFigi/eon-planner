import { useEffect, useRef, useState } from 'react';
import { BookOpen } from 'lucide-react';
import type { DailyNote } from '../../types/planner';
import { formatShortDate } from '../../utils/date';

interface DailyNoteCardProps {
  date: string;
  savedNote: DailyNote | undefined;
  onSaveNote: (date: string, content: string) => Promise<void>;
}

type SaveState = 'idle' | 'saving' | 'saved';

export function DailyNoteCard({ date, savedNote, onSaveNote }: DailyNoteCardProps) {
  const [draft, setDraft] = useState<string>(savedNote?.content ?? '');
  const [saveState, setSaveState] = useState<SaveState>('idle');

  const pendingRef = useRef<{ date: string; content: string } | null>(null);
  const timerRef = useRef<number | null>(null);
  const currentDateRef = useRef<string>(date);
  const saveNoteRef = useRef(onSaveNote);
  saveNoteRef.current = onSaveNote;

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

  useEffect(() => {
    currentDateRef.current = date;
    setDraft(savedNote?.content ?? '');
    setSaveState('idle');

    return () => {
      flushPending();
    };
    // Flush previous date's pending draft cleanly before switching dates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  useEffect(() => {
    if (!pendingRef.current) {
      setDraft(savedNote?.content ?? '');
    }
  }, [savedNote?.content]);

  const handleChange = (nextContent: string) => {
    setDraft(nextContent);
    setSaveState('saving');
    pendingRef.current = { date, content: nextContent };

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      flushPending();
    }, 450);
  };

  return (
    <section className="rounded-2xl border border-hairline bg-surface p-5 sm:p-6 space-y-3">
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-hairline">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-accent" strokeWidth={1.85} />
          <h2 className="text-base font-medium text-ink">Daily Note</h2>
          <span className="text-xs text-ink-muted">· {formatShortDate(date)}</span>
        </div>

        <span
          aria-live="polite"
          className={`text-xs transition-opacity ${
            saveState === 'idle'
              ? 'opacity-0'
              : saveState === 'saving'
                ? 'text-ink-muted opacity-100'
                : 'text-accent opacity-100'
          }`}
        >
          {saveState === 'saving' ? 'Saving...' : saveState === 'saved' ? 'Saved' : ''}
        </span>
      </div>

      <textarea
        value={draft}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={flushPending}
        placeholder="Jot down reflections, intentions, or anything on your mind today..."
        aria-label="Daily Note"
        className="w-full min-h-[140px] resize-y bg-transparent text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:outline-none"
      />
    </section>
  );
}
