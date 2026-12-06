import type { Task } from '../types/planner';
import { timeToMinutes } from './date';

export const DEFAULT_START_HOUR = 6;
export const DEFAULT_END_HOUR = 23;
export const HOUR_HEIGHT = 60;
export const DEFAULT_DURATION_MINUTES = 60;

export interface PositionedTask {
  task: Task;
  startMinutes: number;
  endMinutes: number;
  column: number;
  totalColumns: number;
}

function isValidTime(value: string | undefined): value is string {
  return Boolean(value && /^\d{2}:\d{2}$/.test(value));
}

export function getTimelineBounds(tasks: Task[]): { startHour: number; endHour: number } {
  let startHour = DEFAULT_START_HOUR;
  let endHour = DEFAULT_END_HOUR;

  for (const task of tasks) {
    if (!isValidTime(task.startTime)) continue;
    const startMinutes = timeToMinutes(task.startTime);
    const duration = Math.max(15, task.durationMinutes ?? DEFAULT_DURATION_MINUTES);
    const endMinutes = Math.min(1440, startMinutes + duration);

    startHour = Math.min(startHour, Math.floor(startMinutes / 60));
    endHour = Math.max(endHour, Math.ceil(endMinutes / 60));
  }

  return {
    startHour: Math.max(0, startHour),
    endHour: Math.min(24, Math.max(startHour + 1, endHour)),
  };
}

interface RawEvent {
  task: Task;
  startMinutes: number;
  endMinutes: number;
}

export function layoutTimelineTasks(tasks: Task[]): PositionedTask[] {
  const events: RawEvent[] = tasks
    .filter((task) => isValidTime(task.startTime))
    .map((task) => {
      const startMinutes = timeToMinutes(task.startTime as string);
      const duration = Math.max(15, task.durationMinutes ?? DEFAULT_DURATION_MINUTES);
      const endMinutes = Math.min(1440, startMinutes + duration);
      return { task, startMinutes, endMinutes };
    })
    .sort((a, b) => {
      if (a.startMinutes !== b.startMinutes) {
        return a.startMinutes - b.startMinutes;
      }
      return b.endMinutes - a.endMinutes;
    });

  if (events.length === 0) return [];

  // Group overlapping events into collision clusters
  const clusters: RawEvent[][] = [];
  let currentCluster: RawEvent[] = [];
  let clusterEnd = -1;

  for (const event of events) {
    if (currentCluster.length === 0 || event.startMinutes < clusterEnd) {
      currentCluster.push(event);
      clusterEnd = Math.max(clusterEnd, event.endMinutes);
    } else {
      clusters.push(currentCluster);
      currentCluster = [event];
      clusterEnd = event.endMinutes;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const positioned: PositionedTask[] = [];

  for (const cluster of clusters) {
    const columnEnds: number[] = [];
    const assigned: { event: RawEvent; column: number }[] = [];

    for (const event of cluster) {
      let col = columnEnds.findIndex((end) => end <= event.startMinutes);
      if (col === -1) {
        col = columnEnds.length;
        columnEnds.push(event.endMinutes);
      } else {
        columnEnds[col] = event.endMinutes;
      }
      assigned.push({ event, column: col });
    }

    const totalColumns = Math.max(1, columnEnds.length);
    for (const item of assigned) {
      positioned.push({
        task: item.event.task,
        startMinutes: item.event.startMinutes,
        endMinutes: item.event.endMinutes,
        column: item.column,
        totalColumns,
      });
    }
  }

  return positioned;
}
