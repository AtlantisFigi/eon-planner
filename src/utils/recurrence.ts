import type { RecurrenceRule, Task } from '../types/planner';
import { getDaysInMonth, parseDateKey } from './date';

function diffCalendarDays(startKey: string, endKey: string): number {
  const [sy, sm, sd] = startKey.split('-').map(Number);
  const [ey, em, ed] = endKey.split('-').map(Number);
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  return Math.round((endUtc - startUtc) / 86_400_000);
}

export function occursOnDate(task: Task, targetDate: string): boolean {
  if (!task.recurrence) {
    return task.date === targetDate;
  }

  if (targetDate < task.date) {
    return false;
  }

  if (task.recurrence.endDate && targetDate > task.recurrence.endDate) {
    return false;
  }

  if (task.excludedDates?.includes(targetDate)) {
    return false;
  }

  const interval = Math.max(1, task.recurrence.interval ?? 1);

  switch (task.recurrence.frequency) {
    case 'daily': {
      return diffCalendarDays(task.date, targetDate) % interval === 0;
    }
    case 'weekdays': {
      const weekday = parseDateKey(targetDate).getDay();
      return weekday >= 1 && weekday <= 5;
    }
    case 'weekly': {
      const startWeekday = parseDateKey(task.date).getDay();
      const targetWeekday = parseDateKey(targetDate).getDay();
      if (startWeekday !== targetWeekday) return false;
      const daysDiff = diffCalendarDays(task.date, targetDate);
      return Math.floor(daysDiff / 7) % interval === 0;
    }
    case 'monthly': {
      const [sy, sm, sd] = task.date.split('-').map(Number);
      const [ty, tm, td] = targetDate.split('-').map(Number);
      const monthsDiff = (ty - sy) * 12 + (tm - sm);
      if (monthsDiff < 0 || monthsDiff % interval !== 0) return false;
      const clampedDay = Math.min(sd, getDaysInMonth(ty, tm - 1));
      return td === clampedDay;
    }
    case 'yearly': {
      const [sy, sm, sd] = task.date.split('-').map(Number);
      const [ty, tm, td] = targetDate.split('-').map(Number);
      const yearsDiff = ty - sy;
      if (yearsDiff < 0 || yearsDiff % interval !== 0) return false;
      if (tm !== sm) return false;
      const clampedDay = Math.min(sd, getDaysInMonth(ty, tm - 1));
      return td === clampedDay;
    }
  }
}

export function isCalendarEvent(task: Pick<Task, 'startTime' | 'allDay'>): boolean {
  return Boolean(task.allDay || task.startTime);
}

export function isTaskCompletedOnDate(task: Task, dateKey: string): boolean {
  if (task.recurrence) {
    return Boolean(task.completedDates?.includes(dateKey));
  }
  return task.completed;
}

export function sortPriorityTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const orderA = typeof a.order === 'number' ? a.order : Number.MAX_SAFE_INTEGER;
    const orderB = typeof b.order === 'number' ? b.order : Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export function getTodosForDate(tasks: Task[], dateKey: string): Task[] {
  return sortPriorityTasks(
    tasks.filter((task) => !isCalendarEvent(task) && occursOnDate(task, dateKey)),
  );
}

export function getEventsForDate(tasks: Task[], dateKey: string): Task[] {
  return tasks
    .filter((task) => isCalendarEvent(task) && occursOnDate(task, dateKey))
    .sort((a, b) => {
      const aAllDay = Boolean(a.allDay);
      const bAllDay = Boolean(b.allDay);
      if (aAllDay !== bAllDay) return aAllDay ? -1 : 1;
      if (aAllDay && bAllDay) return a.createdAt.localeCompare(b.createdAt);
      return (a.startTime ?? '').localeCompare(b.startTime ?? '');
    });
}

export function formatRecurrenceLabel(rule: RecurrenceRule): string {
  switch (rule.frequency) {
    case 'daily':
      return 'Daily';
    case 'weekdays':
      return 'Weekdays';
    case 'weekly':
      return 'Weekly';
    case 'monthly':
      return 'Monthly';
    case 'yearly':
      return 'Yearly';
  }
}
