import type { KeepNote, PlannerData, Task, YearPlan } from '../types/planner';
import { addDays, getDaysInMonth, getNoteDisplayTitle, parseDateKey, toDateKey } from './date';
import { formatNotePreview, stripMarkdown } from './noteMarkdown';
import { isCalendarEvent, isTaskCompletedOnDate, occursOnDate } from './recurrence';

export interface ParsedDateMatch {
  dateKey: string;
  label: string;
}

export interface ParsedQuickCapture {
  title: string;
  date: string;
  hasExplicitDate: boolean;
  startTime?: string;
  durationMinutes?: number;
}

export interface TaskSearchResult {
  task: Task;
  occurrenceDate: string;
  completed: boolean;
  matchedInNotes: boolean;
}

export interface EventSearchResult {
  task: Task;
  occurrenceDate: string;
  matchedInNotes: boolean;
}

export interface NoteSearchResult {
  note: KeepNote;
  isDaily: boolean;
  preview: string;
}

export interface CommandSearchResults {
  tasks: TaskSearchResult[];
  events: EventSearchResult[];
  notes: NoteSearchResult[];
  yearPlans: YearPlan[];
}

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const MONTH_NAMES_PATTERN = Object.keys(MONTH_MAP).join('|');
const WEEKDAY_NAMES_PATTERN = Object.keys(WEEKDAY_MAP).join('|');

function isValidCalendarDate(year: number, monthIndex: number, day: number): boolean {
  if (year < 1900 || year > 2100) return false;
  if (monthIndex < 0 || monthIndex > 11) return false;
  if (day < 1 || day > getDaysInMonth(year, monthIndex)) return false;
  return true;
}

function buildDateWithRollover(
  monthIndex: number,
  day: number,
  explicitYear: number | undefined,
  todayKey: string,
): string | null {
  const todayYear = parseDateKey(todayKey).getFullYear();

  if (explicitYear !== undefined) {
    if (!isValidCalendarDate(explicitYear, monthIndex, day)) return null;
    return toDateKey(new Date(explicitYear, monthIndex, day));
  }

  let year = todayYear;
  if (!isValidCalendarDate(year, monthIndex, day)) {
    // Handle Feb 29 when current year is not a leap year
    if (monthIndex === 1 && day === 29) {
      for (let offset = 1; offset <= 4; offset += 1) {
        if (isValidCalendarDate(todayYear + offset, monthIndex, day)) {
          return toDateKey(new Date(todayYear + offset, monthIndex, day));
        }
      }
    }
    return null;
  }

  let candidate = toDateKey(new Date(year, monthIndex, day));
  const cutoffPast = addDays(todayKey, -30);
  if (candidate < cutoffPast) {
    year += 1;
    if (!isValidCalendarDate(year, monthIndex, day)) return null;
    candidate = toDateKey(new Date(year, monthIndex, day));
  }
  return candidate;
}

function formatDateJumpLabel(dateKey: string, todayKey: string): string {
  const target = parseDateKey(dateKey);
  const today = parseDateKey(todayKey);
  const includeYear = target.getFullYear() !== today.getFullYear();
  const formatted = target.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  });

  if (dateKey === todayKey) return `Today · ${formatted}`;
  if (dateKey === addDays(todayKey, 1)) return `Tomorrow · ${formatted}`;
  if (dateKey === addDays(todayKey, -1)) return `Yesterday · ${formatted}`;
  return formatted;
}

function parseDateExpression(rawExpr: string, todayKey: string): string | null {
  const expr = rawExpr.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!expr) return null;

  if (expr === 'today' || expr === 'tod') {
    return todayKey;
  }
  if (expr === 'tomorrow' || expr === 'tom' || expr === 'tmrw') {
    return addDays(todayKey, 1);
  }
  if (expr === 'yesterday' || expr === 'yest') {
    return addDays(todayKey, -1);
  }

  // Relative offsets: "in 3 days", "in 2 weeks", "+3d", "+2w"
  const offsetMatch = expr.match(
    /^(?:in\s+|\+)(\d+)\s*(d|day|days|w|week|weeks)$/i,
  );
  if (offsetMatch) {
    const amount = Number(offsetMatch[1]);
    const unit = offsetMatch[2].toLowerCase();
    if (amount >= 1 && amount <= 365) {
      const days = unit.startsWith('w') ? amount * 7 : amount;
      return addDays(todayKey, days);
    }
    return null;
  }

  // Weekdays: "monday", "this friday", "next mon"
  const weekdayMatch = expr.match(
    new RegExp(`^(?:(this|next)\\s+)?(${WEEKDAY_NAMES_PATTERN})$`, 'i'),
  );
  if (weekdayMatch) {
    const modifier = weekdayMatch[1]?.toLowerCase();
    const targetWeekday = WEEKDAY_MAP[weekdayMatch[2].toLowerCase()];
    if (targetWeekday === undefined) return null;

    const todayWeekday = parseDateKey(todayKey).getDay();
    const rawDiff = (targetWeekday - todayWeekday + 7) % 7;

    if (modifier === 'this') {
      return addDays(todayKey, rawDiff);
    }
    if (modifier === 'next') {
      // Calendar week (Monday-start): if weekday is today or later in current week, jump +7
      const todayMonIdx = (todayWeekday + 6) % 7;
      const targetMonIdx = (targetWeekday + 6) % 7;
      const daysToAdd = targetMonIdx >= todayMonIdx ? rawDiff + 7 : rawDiff;
      return addDays(todayKey, daysToAdd);
    }

    // Bare weekday: next occurrence within 1..7 days
    return addDays(todayKey, rawDiff === 0 ? 7 : rawDiff);
  }

  // Strict ISO YYYY-MM-DD
  const isoMatch = expr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const monthIndex = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    if (!isValidCalendarDate(year, monthIndex, day)) return null;
    const candidate = toDateKey(new Date(year, monthIndex, day));
    return candidate === expr ? candidate : null;
  }

  // Month name + day: "dec 25", "december 25, 2027"
  const monthFirstMatch = expr.match(
    new RegExp(`^(${MONTH_NAMES_PATTERN})\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?$`, 'i'),
  );
  if (monthFirstMatch) {
    const monthIndex = MONTH_MAP[monthFirstMatch[1].toLowerCase()];
    const day = Number(monthFirstMatch[2]);
    const explicitYear = monthFirstMatch[3] ? Number(monthFirstMatch[3]) : undefined;
    return buildDateWithRollover(monthIndex, day, explicitYear, todayKey);
  }

  // Day + month name: "25 dec", "25 december 2027"
  const dayFirstMatch = expr.match(
    new RegExp(`^(\\d{1,2})\\s+(${MONTH_NAMES_PATTERN})(?:,?\\s+(\\d{4}))?$`, 'i'),
  );
  if (dayFirstMatch) {
    const day = Number(dayFirstMatch[1]);
    const monthIndex = MONTH_MAP[dayFirstMatch[2].toLowerCase()];
    const explicitYear = dayFirstMatch[3] ? Number(dayFirstMatch[3]) : undefined;
    return buildDateWithRollover(monthIndex, day, explicitYear, todayKey);
  }

  // Numeric D/M, D-M, D/M/YYYY, D-M-YYYY (fallback to M/D if second part > 12)
  const numericMatch = expr.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/);
  if (numericMatch) {
    const first = Number(numericMatch[1]);
    const second = Number(numericMatch[2]);
    let day = first;
    let month = second;
    if (second > 12 && first <= 12) {
      month = first;
      day = second;
    }

    let explicitYear: number | undefined;
    if (numericMatch[3]) {
      const rawYear = Number(numericMatch[3]);
      explicitYear = numericMatch[3].length === 2 ? 2000 + rawYear : rawYear;
    }

    return buildDateWithRollover(month - 1, day, explicitYear, todayKey);
  }

  return null;
}

export function parseDateQuery(rawQuery: string, todayKey: string): ParsedDateMatch | null {
  const dateKey = parseDateExpression(rawQuery, todayKey);
  if (!dateKey) return null;
  return {
    dateKey,
    label: formatDateJumpLabel(dateKey, todayKey),
  };
}

function to24HourTime(hours: number, minutes: number, meridiem?: string): string | null {
  if (minutes < 0 || minutes > 59) return null;
  let resolvedHours = hours;

  if (meridiem) {
    const lower = meridiem.toLowerCase();
    if (hours < 1 || hours > 12) return null;
    if (lower === 'am') {
      resolvedHours = hours === 12 ? 0 : hours;
    } else if (lower === 'pm') {
      resolvedHours = hours === 12 ? 12 : hours + 12;
    }
  } else if (hours < 0 || hours > 23) {
    return null;
  }

  return `${String(resolvedHours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function removeSpan(text: string, start: number, end: number): string {
  return `${text.slice(0, start)} ${text.slice(end)}`.replace(/\s+/g, ' ').trim();
}

export function parseQuickCapture(rawQuery: string, todayKey: string): ParsedQuickCapture {
  const trimmedRaw = rawQuery.trim();
  if (!trimmedRaw) {
    return { title: '', date: todayKey, hasExplicitDate: false };
  }

  let working = trimmedRaw;
  let startTime: string | undefined;
  let durationMinutes: number | undefined;
  let parsedDate: string | undefined;

  // 1. Extract time expression (preferring last valid match)
  const timePatterns = [
    /(?:^|\s)(?:at\s+)?(\d{1,2}):(\d{2})(?:\s*(am|pm))?(?=$|\s|[,.])/gi,
    /(?:^|\s)(?:at\s+)?(\d{1,2})\s*(am|pm)(?=$|\s|[,.])/gi,
  ];

  for (const pattern of timePatterns) {
    const matches = Array.from(working.matchAll(pattern));
    for (let i = matches.length - 1; i >= 0; i -= 1) {
      const m = matches[i];
      const fullMatch = m[0];
      const hasColon = pattern === timePatterns[0];
      const hours = Number(m[1]);
      const minutes = hasColon ? Number(m[2]) : 0;
      const meridiem = hasColon ? m[3] : m[2];
      const formatted = to24HourTime(hours, minutes, meridiem);
      if (formatted && m.index !== undefined) {
        startTime = formatted;
        working = removeSpan(working, m.index, m.index + fullMatch.length);
        break;
      }
    }
    if (startTime) break;
  }

  // 2. Extract duration (when a time is also present, e.g. "14:00 45m", "2pm 1.5h")
  if (startTime) {
    const durationPattern =
      /(?:^|\s)(?:for\s+)?(\d+(?:\.\d+)?)\s*(h|hr|hrs|hours?|m|min|mins|minutes?)(?=$|\s|[,.])/gi;
    const matches = Array.from(working.matchAll(durationPattern));
    for (let i = matches.length - 1; i >= 0; i -= 1) {
      const m = matches[i];
      const amount = Number(m[1]);
      const unit = m[2].toLowerCase();
      if (!Number.isFinite(amount) || amount <= 0 || m.index === undefined) continue;
      const rawMins = unit.startsWith('h') ? Math.round(amount * 60) : Math.round(amount);
      durationMinutes = Math.max(15, Math.min(720, rawMins));
      working = removeSpan(working, m.index, m.index + m[0].length);
      break;
    }
  }

  // 3. Extract date phrase (longest / most specific patterns first)
  const dateTokenRegexes = [
    /(?:^|\s)(?:on\s+)?(\d{4}-\d{2}-\d{2})(?=$|\s|[,.])/gi,
    new RegExp(
      `(?:^|\\s)(?:on\\s+)?((?:${MONTH_NAMES_PATTERN})\\s+\\d{1,2}(?:,?\\s+\\d{4})?)(?=$|\\s|[,.])`,
      'gi',
    ),
    new RegExp(
      `(?:^|\\s)(?:on\\s+)?(\\d{1,2}\\s+(?:${MONTH_NAMES_PATTERN})(?:,?\\s+\\d{4})?)(?=$|\\s|[,.])`,
      'gi',
    ),
    /(?:^|\s)(?:on\s+)?(\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)(?=$|\s|[,.])/gi,
    /(?:^|\s)((?:in\s+|\+)\d+\s*(?:d|day|days|w|week|weeks))(?=$|\s|[,.])/gi,
    new RegExp(
      `(?:^|\\s)(?:on\\s+)?((?:this|next)\\s+(?:${WEEKDAY_NAMES_PATTERN}))(?=$|\\s|[,.])`,
      'gi',
    ),
    /(?:^|\s)(?:on\s+)?(today|tod|tomorrow|tom|tmrw|yesterday|yest)(?=$|\s|[,.])/gi,
    new RegExp(`(?:^|\\s)(?:on\\s+)?(${WEEKDAY_NAMES_PATTERN})(?=$|\\s|[,.])`, 'gi'),
  ];

  for (const regex of dateTokenRegexes) {
    const matches = Array.from(working.matchAll(regex));
    for (let i = matches.length - 1; i >= 0; i -= 1) {
      const m = matches[i];
      const expr = m[1];
      if (!expr || m.index === undefined) continue;
      const resolved = parseDateExpression(expr, todayKey);
      if (resolved) {
        parsedDate = resolved;
        working = removeSpan(working, m.index, m.index + m[0].length);
        break;
      }
    }
    if (parsedDate) break;
  }

  const cleanedTitle = working
    .replace(/\s+(?:at|on)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    title: cleanedTitle || trimmedRaw,
    date: parsedDate ?? todayKey,
    hasExplicitDate: Boolean(parsedDate),
    ...(startTime ? { startTime } : {}),
    ...(durationMinutes !== undefined ? { durationMinutes } : {}),
  };
}

export function getNextOccurrenceDate(task: Task, todayKey: string): string {
  if (!task.recurrence) {
    return task.date;
  }

  if (task.recurrence.endDate && task.recurrence.endDate < todayKey) {
    return task.recurrence.endDate >= task.date ? task.recurrence.endDate : task.date;
  }

  const searchStart = task.date > todayKey ? task.date : todayKey;
  for (let offset = 0; offset <= 366; offset += 1) {
    const candidate = addDays(searchStart, offset);
    if (task.recurrence.endDate && candidate > task.recurrence.endDate) {
      break;
    }
    if (occursOnDate(task, candidate)) {
      return candidate;
    }
  }

  return task.date;
}

function scoreItemMatch(
  title: string,
  body: string,
  fullQuery: string,
  tokens: string[],
): { matched: boolean; score: number; matchedInBodyOnly: boolean } {
  const lowerTitle = title.trim().toLowerCase();
  const lowerBody = body.trim().toLowerCase();
  const combined = `${lowerTitle} ${lowerBody}`;

  for (const token of tokens) {
    if (!combined.includes(token)) {
      return { matched: false, score: 0, matchedInBodyOnly: false };
    }
  }

  const allInTitle = tokens.every((token) => lowerTitle.includes(token));
  let score = 30;
  if (lowerTitle === fullQuery) {
    score = 100;
  } else if (lowerTitle.startsWith(fullQuery)) {
    score = 85;
  } else if (lowerTitle.includes(fullQuery)) {
    score = 70;
  } else if (allInTitle) {
    score = 55;
  }

  return {
    matched: true,
    score,
    matchedInBodyOnly: !allInTitle && lowerBody !== '',
  };
}

function buildMatchSnippet(plainText: string, tokens: string[]): string {
  const compact = plainText
    .split('\n')
    .map((line) => line.replace(/[.…]+$/, '').trim())
    .filter(Boolean)
    .join(' · ');
  if (!compact) return '';

  const lower = compact.toLowerCase();
  let firstIdx = -1;
  for (const token of tokens) {
    const idx = lower.indexOf(token);
    if (idx !== -1 && (firstIdx === -1 || idx < firstIdx)) {
      firstIdx = idx;
    }
  }

  if (firstIdx === -1 || compact.length <= 96) {
    if (compact.length <= 96) return compact;
    return `${compact.slice(0, 95).replace(/[.…\s·]+$/, '')}…`;
  }

  const start = Math.max(0, firstIdx - 24);
  const end = Math.min(compact.length, start + 96);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < compact.length ? '…' : '';
  return `${prefix}${compact.slice(start, end).trim().replace(/[.…·]+$/, '')}${suffix}`;
}

export function isDailyKeepNote(note: KeepNote): boolean {
  return Boolean(note.dailyDate) || note.id.startsWith('daily-');
}

export function searchPlannerData(
  query: string,
  data: PlannerData,
  todayKey: string,
): CommandSearchResults {
  const fullQuery = query.trim().toLowerCase();
  if (!fullQuery) {
    return { tasks: [], events: [], notes: [], yearPlans: [] };
  }
  const tokens = fullQuery.split(/\s+/).filter(Boolean);

  // 1. Tasks (non-timed)
  const scoredTasks: { item: TaskSearchResult; score: number }[] = [];
  const scoredEvents: { item: EventSearchResult; score: number }[] = [];

  for (const task of data.tasks) {
    const match = scoreItemMatch(task.title, task.notes ?? '', fullQuery, tokens);
    if (!match.matched) continue;

    const occurrenceDate = getNextOccurrenceDate(task, todayKey);
    if (isCalendarEvent(task)) {
      scoredEvents.push({
        item: {
          task,
          occurrenceDate,
          matchedInNotes: match.matchedInBodyOnly,
        },
        score: match.score,
      });
    } else {
      const completed = isTaskCompletedOnDate(task, occurrenceDate);
      scoredTasks.push({
        item: {
          task,
          occurrenceDate,
          completed,
          matchedInNotes: match.matchedInBodyOnly,
        },
        score: match.score,
      });
    }
  }

  scoredTasks.sort((a, b) => {
    if (a.item.completed !== b.item.completed) {
      return a.item.completed ? 1 : -1;
    }
    if (a.score !== b.score) return b.score - a.score;
    return b.item.occurrenceDate.localeCompare(a.item.occurrenceDate);
  });

  scoredEvents.sort((a, b) => {
    const aUpcoming = a.item.occurrenceDate >= todayKey;
    const bUpcoming = b.item.occurrenceDate >= todayKey;
    if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;
    if (a.score !== b.score) return b.score - a.score;
    if (aUpcoming) {
      return a.item.occurrenceDate.localeCompare(b.item.occurrenceDate);
    }
    return b.item.occurrenceDate.localeCompare(a.item.occurrenceDate);
  });

  // 2. Notes (KeepNotes + any unsynced non-empty DailyNotes)
  const coveredDailyDates = new Set<string>();
  const notePool: KeepNote[] = [];
  for (const note of data.keepNotes) {
    notePool.push(note);
    if (note.dailyDate) {
      coveredDailyDates.add(note.dailyDate);
    } else if (note.id.startsWith('daily-')) {
      coveredDailyDates.add(note.id.slice('daily-'.length));
    }
  }
  for (const dn of Object.values(data.dailyNotes)) {
    if (dn.content.trim() !== '' && !coveredDailyDates.has(dn.date)) {
      notePool.push({
        id: `daily-${dn.date}`,
        dailyDate: dn.date,
        title: dn.date,
        mode: 'text',
        content: dn.content,
        color: 'default',
        pinned: false,
        createdAt: dn.updatedAt,
        updatedAt: dn.updatedAt,
      });
    }
  }

  const scoredNotes: { item: NoteSearchResult; score: number }[] = [];
  for (const note of notePool) {
    const plainContent = stripMarkdown(note.content);
    const searchableTitle = `${note.title || ''} ${getNoteDisplayTitle(note)}`.trim();
    const match = scoreItemMatch(searchableTitle, plainContent, fullQuery, tokens);
    if (!match.matched) continue;

    scoredNotes.push({
      item: {
        note,
        isDaily: isDailyKeepNote(note),
        preview: buildMatchSnippet(formatNotePreview(note.content, 'inline'), tokens),
      },
      score: match.score + (note.pinned ? 5 : 0),
    });
  }

  scoredNotes.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    return b.item.note.updatedAt.localeCompare(a.item.note.updatedAt);
  });

  // 3. Year Plans
  const scoredYearPlans: { item: YearPlan; score: number }[] = [];
  for (const plan of data.yearPlans) {
    const match = scoreItemMatch(
      plan.title || 'Untitled intention',
      plan.description,
      fullQuery,
      tokens,
    );
    if (!match.matched) continue;
    scoredYearPlans.push({ item: plan, score: match.score });
  }

  scoredYearPlans.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    if (a.item.year !== b.item.year) return b.item.year - a.item.year;
    return a.item.order - b.item.order;
  });

  return {
    tasks: scoredTasks.slice(0, 6).map((entry) => entry.item),
    events: scoredEvents.slice(0, 6).map((entry) => entry.item),
    notes: scoredNotes.slice(0, 6).map((entry) => entry.item),
    yearPlans: scoredYearPlans.slice(0, 4).map((entry) => entry.item),
  };
}
