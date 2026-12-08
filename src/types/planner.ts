export type NavTab = 'tasks' | 'calendar' | 'year' | 'notes' | 'settings';

export type RecurrenceFrequency = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  interval?: number;
  endDate?: string;
}

export interface Task {
  id: string;
  title: string;
  notes?: string;
  date: string;
  completed: boolean;
  completedDates?: string[];
  excludedDates?: string[];
  order?: number;
  allDay?: boolean;
  startTime?: string;
  durationMinutes?: number;
  recurrence?: RecurrenceRule;
  sourceNoteId?: string;
  createdAt: string;
  updatedAt: string;
}

/** Annual intentions and focus themes — intentionally has no checkboxes. */
export interface YearPlan {
  id: string;
  year: number;
  title: string;
  description: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface DailyNote {
  date: string;
  content: string;
  updatedAt: string;
}

export interface KeepNoteChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface KeepNote {
  id: string;
  title: string;
  mode: 'text' | 'checklist';
  content: string;
  checklistItems?: KeepNoteChecklistItem[];
  color: string;
  pinned: boolean;
  folder?: string;
  frontmatter?: string;
  dailyDate?: string;
  createdAt: string;
  updatedAt: string;
}

export type ThemeMode = 'light' | 'dark' | 'system';

export interface Preferences {
  theme: ThemeMode;
  weekStartsOnMonday: boolean;
  yearFocusCollapsed: boolean;
  showTimeline: boolean;
}

export interface PlannerData {
  tasks: Task[];
  yearPlans: YearPlan[];
  dailyNotes: Record<string, DailyNote>;
  keepNotes: KeepNote[];
  noteFolders: string[];
  preferences: Preferences;
}

export interface PlannerBackup {
  schemaVersion: 1;
  exportedAt: string;
  data: PlannerData;
}
