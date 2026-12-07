import { DEFAULT_PREFERENCES } from '../storage/defaults';
import type {
  DailyNote,
  KeepNote,
  KeepNoteChecklistItem,
  PlannerBackup,
  PlannerData,
  Preferences,
  RecurrenceFrequency,
  RecurrenceRule,
  Task,
  YearPlan,
} from '../types/planner';
import { getTodayKey } from './date';
import { normalizeFolderList, normalizeFolderPath } from './noteFolders';

export interface BackupSummary {
  tasks: number;
  yearPlans: number;
  dailyNotes: number;
  keepNotes: number;
}

export type BackupValidationResult =
  | { ok: true; backup: PlannerBackup }
  | { ok: false; error: string };

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_KEY_RE = /^\d{2}:\d{2}$/;
const RECURRENCE_FREQUENCIES: ReadonlySet<RecurrenceFrequency> = new Set([
  'daily',
  'weekdays',
  'weekly',
  'monthly',
  'yearly',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isDateKey(value: unknown): value is string {
  return typeof value === 'string' && DATE_KEY_RE.test(value);
}

function isTimeKey(value: unknown): value is string {
  if (typeof value !== 'string' || !TIME_KEY_RE.test(value)) return false;
  const [hoursStr, minutesStr] = value.split(':');
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr);
  return hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function validateRecurrence(raw: unknown, index: number): RecurrenceRule | string {
  if (!isPlainObject(raw)) {
    return `Task #${index + 1} has an invalid recurrence object.`;
  }
  if (
    typeof raw.frequency !== 'string' ||
    !RECURRENCE_FREQUENCIES.has(raw.frequency as RecurrenceFrequency)
  ) {
    return `Task #${index + 1} has an unsupported recurrence frequency.`;
  }
  const rule: RecurrenceRule = {
    frequency: raw.frequency as RecurrenceFrequency,
  };
  if (raw.interval !== undefined) {
    if (typeof raw.interval !== 'number' || !Number.isFinite(raw.interval) || raw.interval <= 0) {
      return `Task #${index + 1} has an invalid recurrence interval.`;
    }
    rule.interval = raw.interval;
  }
  if (raw.endDate !== undefined && raw.endDate !== '') {
    if (!isDateKey(raw.endDate)) {
      return `Task #${index + 1} has an invalid recurrence endDate.`;
    }
    rule.endDate = raw.endDate;
  }
  return rule;
}

function validateTask(raw: unknown, index: number): Task | string {
  if (!isPlainObject(raw)) {
    return `Task #${index + 1} must be an object.`;
  }
  if (!isNonEmptyString(raw.id)) {
    return `Task #${index + 1} is missing a valid "id".`;
  }
  if (typeof raw.title !== 'string') {
    return `Task #${index + 1} is missing a valid "title".`;
  }
  if (!isDateKey(raw.date)) {
    return `Task #${index + 1} is missing a valid YYYY-MM-DD "date".`;
  }
  if (typeof raw.completed !== 'boolean') {
    return `Task #${index + 1} is missing a boolean "completed" field.`;
  }
  if (!isNonEmptyString(raw.createdAt) || !isNonEmptyString(raw.updatedAt)) {
    return `Task #${index + 1} is missing "createdAt" or "updatedAt".`;
  }

  const normalized: Task = {
    id: raw.id,
    title: raw.title,
    date: raw.date,
    completed: raw.completed,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };

  if (raw.notes !== undefined) {
    if (typeof raw.notes !== 'string') {
      return `Task #${index + 1} has an invalid "notes" field.`;
    }
    if (raw.notes.trim() !== '') {
      normalized.notes = raw.notes;
    }
  }

  if (raw.completedDates !== undefined) {
    if (!isStringArray(raw.completedDates) || !raw.completedDates.every(isDateKey)) {
      return `Task #${index + 1} has invalid "completedDates".`;
    }
    if (raw.completedDates.length > 0) {
      normalized.completedDates = raw.completedDates;
    }
  }

  if (raw.excludedDates !== undefined) {
    if (!isStringArray(raw.excludedDates) || !raw.excludedDates.every(isDateKey)) {
      return `Task #${index + 1} has invalid "excludedDates".`;
    }
    if (raw.excludedDates.length > 0) {
      normalized.excludedDates = raw.excludedDates;
    }
  }

  if (raw.order !== undefined) {
    if (typeof raw.order !== 'number' || !Number.isFinite(raw.order)) {
      return `Task #${index + 1} has an invalid "order" value.`;
    }
    normalized.order = raw.order;
  }

  if (raw.allDay !== undefined) {
    if (typeof raw.allDay !== 'boolean') {
      return `Task #${index + 1} has an invalid "allDay" value.`;
    }
    if (raw.allDay) {
      normalized.allDay = true;
    }
  }

  if (!normalized.allDay && raw.startTime !== undefined && raw.startTime !== '') {
    if (!isTimeKey(raw.startTime)) {
      return `Task #${index + 1} has an invalid "startTime" (expected HH:mm).`;
    }
    normalized.startTime = raw.startTime;
  }

  if (raw.durationMinutes !== undefined) {
    if (
      typeof raw.durationMinutes !== 'number' ||
      !Number.isFinite(raw.durationMinutes) ||
      raw.durationMinutes <= 0
    ) {
      return `Task #${index + 1} has an invalid "durationMinutes" value.`;
    }
    if (normalized.startTime && !normalized.allDay) {
      normalized.durationMinutes = raw.durationMinutes;
    }
  } else if (normalized.startTime && !normalized.allDay) {
    normalized.durationMinutes = 60;
  }

  if (raw.recurrence !== undefined) {
    const validatedRule = validateRecurrence(raw.recurrence, index);
    if (typeof validatedRule === 'string') {
      return validatedRule;
    }
    normalized.recurrence = validatedRule;
  }

  return normalized;
}

function validateYearPlan(raw: unknown, index: number): YearPlan | string {
  if (!isPlainObject(raw)) {
    return `Year plan #${index + 1} must be an object.`;
  }
  if (!isNonEmptyString(raw.id)) {
    return `Year plan #${index + 1} is missing a valid "id".`;
  }
  if (typeof raw.year !== 'number' || !Number.isInteger(raw.year)) {
    return `Year plan #${index + 1} is missing an integer "year".`;
  }
  if (typeof raw.title !== 'string' || typeof raw.description !== 'string') {
    return `Year plan #${index + 1} is missing "title" or "description".`;
  }
  if (typeof raw.order !== 'number' || !Number.isFinite(raw.order)) {
    return `Year plan #${index + 1} is missing a numeric "order".`;
  }
  if (!isNonEmptyString(raw.createdAt) || !isNonEmptyString(raw.updatedAt)) {
    return `Year plan #${index + 1} is missing "createdAt" or "updatedAt".`;
  }

  return {
    id: raw.id,
    year: raw.year,
    title: raw.title,
    description: raw.description,
    order: raw.order,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function validateDailyNoteEntry(key: string, raw: unknown): DailyNote | string {
  if (!isDateKey(key)) {
    return `Daily note key "${key}" is not a valid YYYY-MM-DD date.`;
  }
  if (!isPlainObject(raw)) {
    return `Daily note "${key}" must be an object.`;
  }
  if (typeof raw.date !== 'string' || !isDateKey(raw.date)) {
    return `Daily note "${key}" is missing a valid "date".`;
  }
  if (typeof raw.content !== 'string') {
    return `Daily note "${key}" is missing a string "content".`;
  }
  if (!isNonEmptyString(raw.updatedAt)) {
    return `Daily note "${key}" is missing "updatedAt".`;
  }

  return {
    date: raw.date,
    content: raw.content,
    updatedAt: raw.updatedAt,
  };
}

function validateChecklistItems(raw: unknown, noteIndex: number): KeepNoteChecklistItem[] | string {
  if (!Array.isArray(raw)) {
    return `Note #${noteIndex + 1} has invalid "checklistItems".`;
  }
  const items: KeepNoteChecklistItem[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (
      !isPlainObject(item) ||
      !isNonEmptyString(item.id) ||
      typeof item.text !== 'string' ||
      typeof item.checked !== 'boolean'
    ) {
      return `Note #${noteIndex + 1} has an invalid checklist item at position ${i + 1}.`;
    }
    items.push({
      id: item.id,
      text: item.text,
      checked: item.checked,
    });
  }
  return items;
}

function validateKeepNote(raw: unknown, index: number): KeepNote | string {
  if (!isPlainObject(raw)) {
    return `Note #${index + 1} must be an object.`;
  }
  if (!isNonEmptyString(raw.id)) {
    return `Note #${index + 1} is missing a valid "id".`;
  }
  if (typeof raw.title !== 'string') {
    return `Note #${index + 1} is missing a string "title".`;
  }
  if (raw.mode !== 'text' && raw.mode !== 'checklist') {
    return `Note #${index + 1} has an invalid "mode" (expected "text" or "checklist").`;
  }
  if (typeof raw.content !== 'string') {
    return `Note #${index + 1} is missing a string "content".`;
  }
  if (typeof raw.color !== 'string') {
    return `Note #${index + 1} is missing a string "color".`;
  }
  if (typeof raw.pinned !== 'boolean') {
    return `Note #${index + 1} is missing a boolean "pinned" field.`;
  }
  if (!isNonEmptyString(raw.createdAt) || !isNonEmptyString(raw.updatedAt)) {
    return `Note #${index + 1} is missing "createdAt" or "updatedAt".`;
  }

  const normalized: KeepNote = {
    id: raw.id,
    title: raw.title,
    mode: raw.mode,
    content: raw.content,
    color: raw.color,
    pinned: raw.pinned,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };

  if (raw.folder !== undefined) {
    if (typeof raw.folder !== 'string') {
      return `Note #${index + 1} has an invalid "folder".`;
    }
    const normalizedFolder = normalizeFolderPath(raw.folder);
    if (normalizedFolder) {
      normalized.folder = normalizedFolder;
    }
  }

  if (raw.frontmatter !== undefined) {
    if (typeof raw.frontmatter !== 'string') {
      return `Note #${index + 1} has an invalid "frontmatter".`;
    }
    if (raw.frontmatter.trim() !== '') {
      normalized.frontmatter = raw.frontmatter;
    }
  }

  if (raw.dailyDate !== undefined) {
    if (!isDateKey(raw.dailyDate)) {
      return `Note #${index + 1} has an invalid "dailyDate".`;
    }
    normalized.dailyDate = raw.dailyDate;
  }

  if (raw.checklistItems !== undefined) {
    const items = validateChecklistItems(raw.checklistItems, index);
    if (typeof items === 'string') {
      return items;
    }
    normalized.checklistItems = items;
  }

  return normalized;
}

function normalizePreferences(raw: unknown): Preferences | string {
  if (raw === undefined) {
    return { ...DEFAULT_PREFERENCES };
  }
  if (!isPlainObject(raw)) {
    return 'Backup "data.preferences" must be an object.';
  }

  return {
    theme:
      raw.theme === 'dark' || raw.theme === 'light' || raw.theme === 'system'
        ? raw.theme
        : DEFAULT_PREFERENCES.theme,
    weekStartsOnMonday:
      typeof raw.weekStartsOnMonday === 'boolean'
        ? raw.weekStartsOnMonday
        : DEFAULT_PREFERENCES.weekStartsOnMonday,
    yearFocusCollapsed:
      typeof raw.yearFocusCollapsed === 'boolean'
        ? raw.yearFocusCollapsed
        : DEFAULT_PREFERENCES.yearFocusCollapsed,
    showTimeline:
      typeof raw.showTimeline === 'boolean' ? raw.showTimeline : DEFAULT_PREFERENCES.showTimeline,
  };
}

export function getBackupSummary(data: PlannerData): BackupSummary {
  const dailyNotesCount = Object.values(data.dailyNotes).filter(
    (note) => note.content.trim() !== '',
  ).length;

  return {
    tasks: data.tasks.length,
    yearPlans: data.yearPlans.length,
    dailyNotes: dailyNotesCount,
    keepNotes: data.keepNotes.length,
  };
}

export function parseAndValidateBackup(rawText: string): BackupValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'The selected file is not valid JSON.',
    };
  }

  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      error: 'Backup file must contain a JSON object.',
    };
  }

  if (parsed.schemaVersion !== 1) {
    return {
      ok: false,
      error: `Unsupported backup schema version (${String(parsed.schemaVersion ?? 'missing')}). Expected schemaVersion: 1.`,
    };
  }

  if (!isNonEmptyString(parsed.exportedAt)) {
    return {
      ok: false,
      error: 'Backup file is missing a valid "exportedAt" timestamp.',
    };
  }

  if (!isPlainObject(parsed.data)) {
    return {
      ok: false,
      error: 'Backup file is missing the "data" object.',
    };
  }

  const rawData = parsed.data;

  if (!Array.isArray(rawData.tasks)) {
    return { ok: false, error: 'Backup "data.tasks" must be an array.' };
  }
  const tasks: Task[] = [];
  for (let i = 0; i < rawData.tasks.length; i += 1) {
    const result = validateTask(rawData.tasks[i], i);
    if (typeof result === 'string') {
      return { ok: false, error: result };
    }
    tasks.push(result);
  }

  if (!Array.isArray(rawData.yearPlans)) {
    return { ok: false, error: 'Backup "data.yearPlans" must be an array.' };
  }
  const yearPlans: YearPlan[] = [];
  for (let i = 0; i < rawData.yearPlans.length; i += 1) {
    const result = validateYearPlan(rawData.yearPlans[i], i);
    if (typeof result === 'string') {
      return { ok: false, error: result };
    }
    yearPlans.push(result);
  }

  if (!isPlainObject(rawData.dailyNotes)) {
    return { ok: false, error: 'Backup "data.dailyNotes" must be an object.' };
  }
  const dailyNotes: Record<string, DailyNote> = {};
  for (const [key, value] of Object.entries(rawData.dailyNotes)) {
    const result = validateDailyNoteEntry(key, value);
    if (typeof result === 'string') {
      return { ok: false, error: result };
    }
    dailyNotes[result.date] = result;
  }

  if (!Array.isArray(rawData.keepNotes)) {
    return { ok: false, error: 'Backup "data.keepNotes" must be an array.' };
  }
  const keepNotes: KeepNote[] = [];
  for (let i = 0; i < rawData.keepNotes.length; i += 1) {
    const result = validateKeepNote(rawData.keepNotes[i], i);
    if (typeof result === 'string') {
      return { ok: false, error: result };
    }
    keepNotes.push(result);
  }

  let noteFolders: string[] = [];
  if (rawData.noteFolders !== undefined) {
    if (!isStringArray(rawData.noteFolders)) {
      return { ok: false, error: 'Backup "data.noteFolders" must be an array of strings.' };
    }
    noteFolders = normalizeFolderList(rawData.noteFolders);
  }

  const preferences = normalizePreferences(rawData.preferences);
  if (typeof preferences === 'string') {
    return { ok: false, error: preferences };
  }

  return {
    ok: true,
    backup: {
      schemaVersion: 1,
      exportedAt: parsed.exportedAt,
      data: {
        tasks,
        yearPlans,
        dailyNotes,
        keepNotes,
        noteFolders,
        preferences,
      },
    },
  };
}

function getDailyNoteId(date: string): string {
  return `daily-${date}`;
}

function isLinkedToDailyDate(note: KeepNote, date: string): boolean {
  return note.dailyDate === date || note.id === getDailyNoteId(date);
}

function getLinkedDailyDate(note: KeepNote): string | undefined {
  if (note.dailyDate) return note.dailyDate;
  if (note.id.startsWith('daily-')) {
    const candidate = note.id.slice('daily-'.length);
    if (DATE_KEY_RE.test(candidate)) return candidate;
  }
  return undefined;
}

export function syncDailyAndKeepNotes(data: PlannerData): PlannerData {
  const nextDailyNotes: Record<string, DailyNote> = { ...data.dailyNotes };
  const nextKeepNotes: KeepNote[] = data.keepNotes.map((note) => ({ ...note }));
  const createdKeepNotes: KeepNote[] = [];

  for (const [date, dailyNote] of Object.entries(nextDailyNotes)) {
    const linkedIndex = nextKeepNotes.findIndex((kn) => isLinkedToDailyDate(kn, date));
    if (linkedIndex === -1) {
      if (dailyNote.content.trim() !== '') {
        createdKeepNotes.push({
          id: getDailyNoteId(date),
          dailyDate: date,
          title: date,
          mode: 'text',
          content: dailyNote.content,
          color: 'default',
          pinned: false,
          createdAt: dailyNote.updatedAt,
          updatedAt: dailyNote.updatedAt,
        });
      }
      continue;
    }

    const linkedKeepNote = nextKeepNotes[linkedIndex];
    if (dailyNote.content !== linkedKeepNote.content) {
      if (linkedKeepNote.updatedAt >= dailyNote.updatedAt) {
        nextDailyNotes[date] = {
          ...dailyNote,
          content: linkedKeepNote.content,
          updatedAt: linkedKeepNote.updatedAt,
        };
      } else {
        nextKeepNotes[linkedIndex] = {
          ...linkedKeepNote,
          content: dailyNote.content,
          updatedAt: dailyNote.updatedAt,
        };
      }
    }
  }

  for (const keepNote of nextKeepNotes) {
    const linkedDate = getLinkedDailyDate(keepNote);
    if (linkedDate && !(linkedDate in nextDailyNotes) && keepNote.content.trim() !== '') {
      nextDailyNotes[linkedDate] = {
        date: linkedDate,
        content: keepNote.content,
        updatedAt: keepNote.updatedAt,
      };
    }
  }

  return {
    ...data,
    dailyNotes: nextDailyNotes,
    keepNotes:
      createdKeepNotes.length > 0 ? [...createdKeepNotes, ...nextKeepNotes] : nextKeepNotes,
  };
}

function mergeById<T extends { id: string; updatedAt: string }>(
  currentItems: T[],
  incomingItems: T[],
): T[] {
  const mergedMap = new Map<string, T>();
  const order: string[] = [];

  for (const item of currentItems) {
    mergedMap.set(item.id, item);
    order.push(item.id);
  }

  for (const incoming of incomingItems) {
    const existing = mergedMap.get(incoming.id);
    if (!existing) {
      mergedMap.set(incoming.id, incoming);
      order.push(incoming.id);
    } else if (incoming.updatedAt >= existing.updatedAt) {
      mergedMap.set(incoming.id, incoming);
    }
  }

  return order.map((id) => mergedMap.get(id)!);
}

export function mergePlannerData(current: PlannerData, incoming: PlannerData): PlannerData {
  const mergedTasks = mergeById(current.tasks, incoming.tasks);
  const mergedYearPlans = mergeById(current.yearPlans, incoming.yearPlans);
  const mergedKeepNotes = mergeById(current.keepNotes, incoming.keepNotes);

  const mergedDailyNotes: Record<string, DailyNote> = { ...current.dailyNotes };
  for (const [date, incomingNote] of Object.entries(incoming.dailyNotes)) {
    const existing = mergedDailyNotes[date];
    if (!existing || incomingNote.updatedAt >= existing.updatedAt) {
      mergedDailyNotes[date] = incomingNote;
    }
  }

  const mergedNoteFolders = normalizeFolderList([
    ...(current.noteFolders ?? []),
    ...(incoming.noteFolders ?? []),
  ]);

  return syncDailyAndKeepNotes({
    tasks: mergedTasks,
    yearPlans: mergedYearPlans,
    dailyNotes: mergedDailyNotes,
    keepNotes: mergedKeepNotes,
    noteFolders: mergedNoteFolders,
    preferences: current.preferences,
  });
}

export function buildBackupFilename(dateKey?: string): string {
  return `planner-backup-${dateKey ?? getTodayKey()}.json`;
}

export function downloadBackupFile(backup: PlannerBackup): string {
  const filename = buildBackupFilename();
  const json = JSON.stringify(backup, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
