export type NavTab = 'today' | 'week' | 'month' | 'year' | 'notes' | 'settings';

export type RecurrenceFrequency = 'daily' | 'weekdays' | 'weekly' | 'monthly';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  interval?: number;
  endDate?: string;
}

export interface Task {
  id: string;
  title: string;
  notes?: string;
  date: string | null;
  completed: boolean;
  completedDates?: string[];
  startTime?: string;
  durationMinutes?: number;
  categoryId?: string;
  recurrence?: RecurrenceRule;
  createdAt: string;
  updatedAt: string;
}

/** Annual intentions and focus themes — intentionally has no checkboxes. */
export interface YearPlan {
  id: string;
  year: number;
  title: string;
  description: string;
  categoryId?: string;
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
  createdAt: string;
  updatedAt: string;
}

export type CategoryColorToken =
  | 'sky'
  | 'sand'
  | 'sage'
  | 'lavender'
  | 'rose'
  | 'peach'
  | 'mint'
  | 'stone';

export interface Category {
  id: string;
  name: string;
  color: CategoryColorToken;
  order: number;
}

export type ThemeMode = 'light' | 'dark';

export interface Preferences {
  theme: ThemeMode;
  weekStartsOnMonday: boolean;
  yearFocusCollapsed: boolean;
}

export interface PlannerData {
  tasks: Task[];
  yearPlans: YearPlan[];
  dailyNotes: Record<string, DailyNote>;
  keepNotes: KeepNote[];
  categories: Category[];
  preferences: Preferences;
}

export interface PlannerBackup {
  schemaVersion: 1;
  exportedAt: string;
  data: PlannerData;
}
