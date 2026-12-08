import type { KeepNote, Task } from '../types/planner';

export interface ActiveMentionQuery {
  start: number;
  query: string;
}

export function getActiveMentionQuery(text: string, cursorPos: number): ActiveMentionQuery | null {
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length));
  const beforeCursor = text.slice(0, safeCursor);
  const lastNewline = beforeCursor.lastIndexOf('\n');
  const lineStart = lastNewline === -1 ? 0 : lastNewline + 1;
  const linePrefix = beforeCursor.slice(lineStart);
  const atOffset = linePrefix.lastIndexOf('@');

  if (atOffset === -1) return null;

  const absoluteAt = lineStart + atOffset;
  if (absoluteAt > 0) {
    const charBefore = text[absoluteAt - 1];
    if (!/\s|\(/.test(charBefore)) {
      return null;
    }
  }

  const query = text.slice(absoluteAt + 1, safeCursor);
  if (query.length > 40) return null;

  return { start: absoluteAt, query };
}

export function insertMention(
  text: string,
  mentionStart: number,
  cursorPos: number,
  noteTitle: string,
): { nextText: string; nextCursor: number } {
  const safeStart = Math.max(0, Math.min(mentionStart, text.length));
  const safeCursor = Math.max(safeStart, Math.min(cursorPos, text.length));
  const insertion = `@${noteTitle} `;
  const nextText = text.slice(0, safeStart) + insertion + text.slice(safeCursor);
  return {
    nextText,
    nextCursor: safeStart + insertion.length,
  };
}

function isWordBoundaryAfter(char: string | undefined): boolean {
  if (!char) return true;
  return /[\s.,;:!?)]/.test(char);
}

interface TextInterval {
  start: number;
  end: number;
}

export interface MentionSpan {
  note: KeepNote;
  start: number;
  end: number;
}

function overlapsAnyInterval(start: number, end: number, intervals: TextInterval[]): boolean {
  for (const interval of intervals) {
    if (start < interval.end && end > interval.start) {
      return true;
    }
  }
  return false;
}

function collectIgnoredIntervals(text: string): TextInterval[] {
  const intervals: TextInterval[] = [];

  const addMatches = (regex: RegExp) => {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      if (match[0].length === 0) {
        regex.lastIndex += 1;
        continue;
      }
      intervals.push({ start: match.index, end: match.index + match[0].length });
    }
  };

  // 1. Fenced code blocks (closed or unclosed trailing)
  addMatches(/```[\s\S]*?(?:```|$)/g);
  // 2. Inline code spans
  addMatches(/`[^`\n]+`/g);
  // 3. Explicit Markdown links [label](url)
  addMatches(/\[[^\]]+\]\([^)\s]+\)/g);
  // 4. Bare http(s) URLs
  addMatches(/https?:\/\/[^\s<>"')]+/g);

  return intervals;
}

export function findMentionSpans(
  text: string,
  notes: KeepNote[],
  excludeNoteId?: string,
): MentionSpan[] {
  if (!text || !text.includes('@')) return [];

  const lowerText = text.toLowerCase();
  const candidates = notes
    .filter((note) => note.id !== excludeNoteId && note.title.trim().length > 0)
    .sort((a, b) => b.title.trim().length - a.title.trim().length);

  if (candidates.length === 0) return [];

  const claimedIntervals = collectIgnoredIntervals(text);
  const spans: MentionSpan[] = [];

  for (const note of candidates) {
    const trimmedTitle = note.title.trim();
    const token = `@${trimmedTitle.toLowerCase()}`;
    let searchFrom = 0;

    while (searchFrom < lowerText.length) {
      const idx = lowerText.indexOf(token, searchFrom);
      if (idx === -1) break;

      const end = idx + token.length;
      const charBefore = idx > 0 ? text[idx - 1] : undefined;
      const charAfter = text[end];
      const validBefore = charBefore === undefined || /[\s(]/.test(charBefore);
      const validAfter = isWordBoundaryAfter(charAfter);

      if (validBefore && validAfter && !overlapsAnyInterval(idx, end, claimedIntervals)) {
        spans.push({ note, start: idx, end });
        claimedIntervals.push({ start: idx, end });
        searchFrom = end;
      } else {
        searchFrom = idx + 1;
      }
    }
  }

  return spans.sort((a, b) => a.start - b.start);
}

export function extractMentionedNotes(
  text: string,
  notes: KeepNote[],
  excludeNoteId?: string,
): KeepNote[] {
  const spans = findMentionSpans(text, notes, excludeNoteId);
  const matched: KeepNote[] = [];
  const seenIds = new Set<string>();

  for (const span of spans) {
    if (!seenIds.has(span.note.id)) {
      seenIds.add(span.note.id);
      matched.push(span.note);
    }
  }

  return matched;
}

export function replaceMentionTitleInText(
  text: string,
  targetNoteId: string,
  oldTitle: string,
  newTitle: string,
  allNotes: KeepNote[],
): string {
  const trimmedOld = oldTitle.trim();
  const trimmedNew = newTitle.trim();
  if (!trimmedOld || !trimmedNew || trimmedOld === trimmedNew || !text.includes('@')) {
    return text;
  }

  const hasTarget = allNotes.some((n) => n.id === targetNoteId);
  const candidateNotes: KeepNote[] = allNotes.map((n) =>
    n.id === targetNoteId ? { ...n, title: trimmedOld } : n,
  );
  if (!hasTarget) {
    candidateNotes.push({
      id: targetNoteId,
      title: trimmedOld,
      mode: 'text',
      content: '',
      color: 'default',
      pinned: false,
      createdAt: '',
      updatedAt: '',
    });
  }

  const matchingSpans = findMentionSpans(text, candidateNotes)
    .filter((span) => span.note.id === targetNoteId)
    .sort((a, b) => b.start - a.start);

  if (matchingSpans.length === 0) {
    return text;
  }

  let nextText = text;
  for (const span of matchingSpans) {
    nextText = `${nextText.slice(0, span.start)}@${trimmedNew}${nextText.slice(span.end)}`;
  }
  return nextText;
}

export function getBacklinksForNote(
  targetNote: KeepNote,
  allNotes: KeepNote[],
  allTasks: Task[],
): { notes: KeepNote[]; tasks: Task[] } {
  const trimmedTitle = targetNote.title.trim();

  const linkingNotes = trimmedTitle
    ? allNotes.filter(
        (other) =>
          other.id !== targetNote.id &&
          extractMentionedNotes(other.content, allNotes, other.id).some(
            (mentioned) => mentioned.id === targetNote.id,
          ),
      )
    : [];

  const linkingTasks = allTasks.filter((task) => {
    if (task.sourceNoteId === targetNote.id) return true;
    if (!trimmedTitle || !task.notes) return false;
    return extractMentionedNotes(task.notes, allNotes).some(
      (mentioned) => mentioned.id === targetNote.id,
    );
  });

  return {
    notes: linkingNotes,
    tasks: linkingTasks,
  };
}
