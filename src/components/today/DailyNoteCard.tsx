import { useEffect, useRef, useState } from 'react';
import type { DailyNote } from '../../types/planner';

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
  const [draft, setDraft] = useState<string>(savedNote?.content ?? '');
  const [saveState, setSaveState] = useState<SaveState>('idle');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingRef = useRef<{ date: string; content: string } | null>(null);
  const timerRef = useRef<number | null>(null);
  const currentDateRef = useRef<string>(date);
  const saveNoteRef = useRef(onSaveNote);
  saveNoteRef.current = onSaveNote;

  const resizeTextarea = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(88, el.scrollHeight)}px`;
  };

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

  useEffect(() => {
    const frameId = window.requestAnimationFrame(resizeTextarea);
    return () => window.cancelAnimationFrame(frameId);
  }, [draft, resizeTrigger]);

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
    <section className="mt-8 pt-5 border-t border-hairline/70 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          Note
        </h2>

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
      </div>

      <textarea
        ref={textareaRef}
        value={draft}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={flushPending}
        placeholder="Daily note..."
        aria-label="Daily Note"
        rows={3}
        className="w-full min-h-[88px] resize-none overflow-hidden rounded-lg p-2 -mx-2 bg-transparent hover:bg-surface-subtle/45 focus:bg-surface-subtle/60 text-sm leading-relaxed text-ink placeholder:text-ink-muted/75 focus:outline-none transition-colors"
      />
    </section>
  );
}
