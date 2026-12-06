import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { ArrowUpRight, StickyNote } from 'lucide-react';
import type { KeepNote } from '../../types/planner';
import {
  extractMentionedNotes,
  getActiveMentionQuery,
  insertMention,
  type ActiveMentionQuery,
} from '../../utils/noteMentions';

interface MentionTextareaProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  ariaLabel?: string;
  rows?: number;
  className?: string;
  autoResize?: boolean;
  minHeightPx?: number;
  resizeTrigger?: string;
  notes: KeepNote[];
  excludeNoteId?: string;
  onOpenNote: (noteId: string) => void;
}

export function MentionTextarea({
  id,
  value,
  onChange,
  onBlur,
  placeholder,
  ariaLabel,
  rows = 3,
  className = '',
  autoResize = false,
  minHeightPx = 120,
  resizeTrigger,
  notes,
  excludeNoteId,
  onOpenNote,
}: MentionTextareaProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [mentionQuery, setMentionQuery] = useState<ActiveMentionQuery | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const resize = () => {
    if (!autoResize) return;
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(minHeightPx, el.scrollHeight)}px`;
  };

  useEffect(() => {
    const frameId = window.requestAnimationFrame(resize);
    return () => window.cancelAnimationFrame(frameId);
  }, [value, autoResize, minHeightPx, resizeTrigger]);

  const candidates = useMemo(() => {
    if (!mentionQuery) return [];
    const q = mentionQuery.query.trim().toLowerCase();
    return notes
      .filter((note) => {
        if (note.id === excludeNoteId) return false;
        const trimmedTitle = note.title.trim();
        if (!trimmedTitle) return false;
        return q === '' || trimmedTitle.toLowerCase().includes(q);
      })
      .slice(0, 6);
  }, [mentionQuery, notes, excludeNoteId]);

  const mentionedNotes = useMemo(
    () => extractMentionedNotes(value, notes, excludeNoteId),
    [value, notes, excludeNoteId],
  );

  const updateMentionFromCursor = (text: string, cursorPos: number | null) => {
    if (cursorPos === null) {
      setMentionQuery(null);
      return;
    }
    const active = getActiveMentionQuery(text, cursorPos);
    setMentionQuery(active);
    setHighlightedIndex(0);
  };

  const applyCandidate = (note: KeepNote) => {
    const el = textareaRef.current;
    if (!mentionQuery || !el) return;
    const cursorPos = el.selectionStart ?? value.length;
    const trimmedTitle = note.title.trim();
    const { nextText, nextCursor } = insertMention(
      value,
      mentionQuery.start,
      cursorPos,
      trimmedTitle,
    );
    setMentionQuery(null);
    onChange(nextText);

    window.requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      target.focus();
      target.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (candidates.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % candidates.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + candidates.length) % candidates.length);
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      const chosen = candidates[highlightedIndex] ?? candidates[0];
      if (chosen) applyCandidate(chosen);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setMentionQuery(null);
    }
  };

  return (
    <div className="space-y-2">
      <div className="relative">
        <textarea
          ref={textareaRef}
          id={id}
          rows={rows}
          value={value}
          onChange={(e) => {
            const nextVal = e.target.value;
            onChange(nextVal);
            updateMentionFromCursor(nextVal, e.target.selectionStart);
          }}
          onClick={(e) => {
            updateMentionFromCursor(value, e.currentTarget.selectionStart);
          }}
          onKeyUp={(e) => {
            if (
              e.key === 'ArrowDown' ||
              e.key === 'ArrowUp' ||
              e.key === 'Enter' ||
              e.key === 'Tab' ||
              e.key === 'Escape'
            ) {
              return;
            }
            updateMentionFromCursor(e.currentTarget.value, e.currentTarget.selectionStart);
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            setMentionQuery(null);
            onBlur?.();
          }}
          placeholder={placeholder}
          aria-label={ariaLabel}
          className={className}
        />

        {candidates.length > 0 && (
          <div
            role="listbox"
            aria-label="Link to note"
            className="absolute left-0 right-0 z-30 mt-1 max-w-sm rounded-xl border border-hairline bg-surface shadow-lg py-1 overflow-hidden"
          >
            <p className="px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-ink-muted">
              Link note
            </p>
            {candidates.map((note, idx) => {
              const isHighlighted = idx === highlightedIndex;
              return (
                <button
                  key={note.id}
                  type="button"
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyCandidate(note);
                  }}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                    isHighlighted
                      ? 'bg-accent-soft text-accent font-medium'
                      : 'text-ink hover:bg-surface-subtle'
                  }`}
                >
                  <StickyNote className="h-3.5 w-3.5 shrink-0 opacity-75" strokeWidth={1.85} />
                  <span className="truncate">{note.title.trim()}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {mentionedNotes.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {mentionedNotes.map((note) => (
            <button
              key={note.id}
              type="button"
              onClick={() => onOpenNote(note.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-hairline bg-surface-subtle/70 hover:bg-accent-soft hover:border-accent/30 text-xs text-ink-secondary hover:text-accent transition-colors cursor-pointer"
            >
              <span>@{note.title.trim()}</span>
              <ArrowUpRight className="h-3 w-3 shrink-0" strokeWidth={1.85} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
