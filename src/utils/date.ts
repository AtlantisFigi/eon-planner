export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayKey(): string {
  return toDateKey(new Date());
}

export function parseDateKey(dateKey: string): Date {
  const [yearStr, monthStr, dayStr] = dateKey.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  return new Date(year, month - 1, day);
}

export function addDays(dateKey: string, delta: number): string {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + delta);
  return toDateKey(date);
}

export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function addMonths(dateKey: string, delta: number): string {
  const source = parseDateKey(dateKey);
  const targetYear = source.getFullYear();
  const targetMonthIndex = source.getMonth() + delta;
  const firstOfTarget = new Date(targetYear, targetMonthIndex, 1);
  const maxDay = getDaysInMonth(firstOfTarget.getFullYear(), firstOfTarget.getMonth());
  const clampedDay = Math.min(source.getDate(), maxDay);
  return toDateKey(
    new Date(firstOfTarget.getFullYear(), firstOfTarget.getMonth(), clampedDay),
  );
}

export function getWeekDates(dateKey: string, weekStartsOnMonday: boolean): string[] {
  const anchor = parseDateKey(dateKey);
  const weekday = anchor.getDay(); // 0 = Sun .. 6 = Sat
  const offsetFromStart = weekStartsOnMonday ? (weekday + 6) % 7 : weekday;
  const start = new Date(
    anchor.getFullYear(),
    anchor.getMonth(),
    anchor.getDate() - offsetFromStart,
  );
  return Array.from({ length: 7 }, (_, idx) =>
    toDateKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + idx)),
  );
}

export function formatWeekRange(weekDates: string[]): string {
  if (weekDates.length === 0) return '';
  const start = parseDateKey(weekDates[0]);
  const end = parseDateKey(weekDates[weekDates.length - 1]);
  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = sameYear && start.getMonth() === end.getMonth();

  if (sameMonth) {
    const monthName = start.toLocaleDateString('en-US', { month: 'short' });
    return `${monthName} ${start.getDate()} – ${end.getDate()}, ${end.getFullYear()}`;
  }
  if (sameYear) {
    const startLabel = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const endLabel = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return `${startLabel} – ${endLabel}, ${end.getFullYear()}`;
  }
  const startLabel = start.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const endLabel = end.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return `${startLabel} – ${endLabel}`;
}

export function formatWeekdayShort(dateKey: string): string {
  return parseDateKey(dateKey).toLocaleDateString('en-US', { weekday: 'short' });
}

export function formatWeekdayLong(dateKey: string): string {
  return parseDateKey(dateKey).toLocaleDateString('en-US', { weekday: 'long' });
}

export function getDayNumber(dateKey: string): number {
  return parseDateKey(dateKey).getDate();
}

export function formatDayHeading(dateKey: string, todayKey: string): string {
  if (dateKey === todayKey) return 'Today';
  if (dateKey === addDays(todayKey, 1)) return 'Tomorrow';
  if (dateKey === addDays(todayKey, -1)) return 'Yesterday';

  return parseDateKey(dateKey).toLocaleDateString('en-US', {
    weekday: 'long',
  });
}

export function formatHeaderSubDate(dateKey: string, todayKey: string): string {
  const target = parseDateKey(dateKey);
  const today = parseDateKey(todayKey);
  const includeYear = target.getFullYear() !== today.getFullYear();
  const isRelativeDay =
    dateKey === todayKey ||
    dateKey === addDays(todayKey, 1) ||
    dateKey === addDays(todayKey, -1);

  return target.toLocaleDateString('en-US', {
    ...(isRelativeDay ? { weekday: 'short' } : {}),
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}

export function formatShortDate(dateKey: string, referenceYear?: number): string {
  const target = parseDateKey(dateKey);
  const refYear = referenceYear ?? new Date().getFullYear();
  const includeYear = target.getFullYear() !== refYear;

  return target.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}

export function formatDailyNoteTitle(dateKey: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey;
  const target = parseDateKey(dateKey);
  if (Number.isNaN(target.getTime())) return dateKey;
  return target.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatNoteEditedAt(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';

  const timeLabel = date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const dateKey = toDateKey(date);
  const todayKey = getTodayKey();
  if (dateKey === todayKey) return `Today, ${timeLabel}`;
  if (dateKey === addDays(todayKey, -1)) return `Yesterday, ${timeLabel}`;

  const currentYear = new Date().getFullYear();
  const dateLabel = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() !== currentYear ? { year: 'numeric' } : {}),
  });
  return `${dateLabel}, ${timeLabel}`;
}

export function getNoteDisplayTitle(note: {
  id?: string;
  title: string;
  dailyDate?: string;
}): string {
  const dailyDate =
    note.dailyDate ?? (note.id?.startsWith('daily-') ? note.id.slice('daily-'.length) : undefined);
  const trimmed = note.title.trim();
  if (dailyDate && (trimmed === '' || trimmed === dailyDate)) {
    return formatDailyNoteTitle(dailyDate);
  }
  return trimmed || 'Untitled note';
}

export function formatMonthYear(year: number, monthIndex: number): string {
  return new Date(year, monthIndex, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

export interface CalendarDayCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

export function getMonthCalendarDays(
  year: number,
  monthIndex: number,
  weekStartsOnMonday: boolean,
): CalendarDayCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const lastOfMonth = new Date(year, monthIndex + 1, 0);

  const firstWeekday = firstOfMonth.getDay(); // 0 = Sun .. 6 = Sat
  const leadingDays = weekStartsOnMonday ? (firstWeekday + 6) % 7 : firstWeekday;
  const totalDaysInMonth = lastOfMonth.getDate();
  const totalCells = Math.ceil((leadingDays + totalDaysInMonth) / 7) * 7;

  const gridStart = new Date(year, monthIndex, 1 - leadingDays);
  const cells: CalendarDayCell[] = [];

  for (let i = 0; i < totalCells; i += 1) {
    const cellDate = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i,
    );
    cells.push({
      dateKey: toDateKey(cellDate),
      dayNumber: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex && cellDate.getFullYear() === year,
    });
  }

  return cells;
}

export function timeToMinutes(hhmm: string): number {
  const [hoursStr, minutesStr] = hhmm.split(':');
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return 0;
  return Math.max(0, Math.min(1439, hours * 60 + minutes));
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

export function formatTimeRange(startTime: string, durationMinutes = 60): string {
  const startMinutes = timeToMinutes(startTime);
  const endMinutes = Math.min(1440, startMinutes + Math.max(1, durationMinutes));
  const endTime = endMinutes >= 1440 ? '24:00' : minutesToTime(endMinutes);
  return `${startTime} – ${endTime}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return remaining === 0 ? `${hours}h` : `${hours}h ${remaining}m`;
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
