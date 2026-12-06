import type {
  Category,
  DailyNote,
  KeepNote,
  PlannerBackup,
  PlannerData,
  Preferences,
  Task,
  YearPlan,
} from '../types/planner';

export interface StorageProvider {
  loadAll(): Promise<PlannerData>;
  saveTasks(tasks: Task[]): Promise<void>;
  saveYearPlans(yearPlans: YearPlan[]): Promise<void>;
  saveDailyNote(note: DailyNote): Promise<void>;
  saveDailyNotes(dailyNotes: Record<string, DailyNote>): Promise<void>;
  saveKeepNotes(keepNotes: KeepNote[]): Promise<void>;
  saveCategories(categories: Category[]): Promise<void>;
  savePreferences(preferences: Preferences): Promise<void>;
  replaceAll(data: PlannerData): Promise<void>;
  exportBackup(): Promise<PlannerBackup>;
}
