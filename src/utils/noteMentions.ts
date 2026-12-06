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

export function extractMentionedNotes(
  text: string,
  notes: KeepNote[],
  excludeNoteId?: string,
): KeepNote[] {
  if (!text || !text.includes('@')) return [];

  const lowerText = text.toLowerCase();
  const candidates = notes
    .filter((note) => note.id !== excludeNoteId && note.title.trim().length > 0)
    .sort((a, b) => b.title.trim().length - a.title.trim().length);

  const matched: KeepNote[] = [];
  const seenIds = new Set<string>();

  for (const note of candidates) {
    if (seenIds.has(note.id)) continue;
    const trimmedTitle = note.title.trim();
    const token = `@${trimmedTitle.toLowerCase()}`;
    let searchFrom = 0;

    while (searchFrom < lowerText.length) {
      const idx = lowerText.indexOf(token, searchFrom);
      if (idx === -1) break;

      const charBefore = idx > 0 ? text[idx - 1] : undefined;
      const charAfter = text[idx + token.length];
      const validBefore = charBefore === undefined || /[\s(]/.test(charBefore);
      const validAfter = isWordBoundaryAfter(charAfter);

      if (validBefore && validAfter) {
        matched.push(note);
        seenIds.add(note.id);
        break;
      }

      searchFrom = idx + 1;
    }
  }

  return matched;
}

export function getBacklinksForNote(
  targetNote: KeepNote,
  allNotes: KeepNote[],
  allTasks: Task[],
): { notes: KeepNote[]; tasks: Task[] } {
  const trimmedTitle = targetNote.title.trim();
  if (!trimmedTitle) {
    return { notes: [], tasks: [] };
  }

  const linkingNotes = allNotes.filter(
    (other) =>
      other.id !== targetNote.id &&
      extractMentionedNotes(other.content, [targetNote], other.id).length > 0,
  );

  const linkingTasks = allTasks.filter(
    (task) =>
      Boolean(task.notes) &&
      extractMentionedNotes(task.notes ?? '', [targetNote]).length > 0,
  );

  return {
    notes: linkingNotes,
    tasks: linkingTasks,
  };
}
